import {
  applyPlayerCommand,
  createGame,
  ENGINE_VERSION,
  type GameState,
  getRecurringAcquisitionQuotes,
  type PurePlayerProjection,
  projectPlayerGameState,
  type WirePlayerCommand,
} from "@interests/engine";
import {
  isObjectiveId,
  type ObjectiveId,
  PROFILE_IDS,
  type ProfileId,
} from "@interests/rules";
import type { PlayerId, RecurringOpportunityView } from "@interests/shared";

import { STANDARD_SIMULATION_PLAYER_IDS } from "./baseline";
import { safeAdd } from "./metrics";
import {
  chooseOfferedObjective,
  emptyObjectiveCounts,
} from "./objectiveSelection";
import {
  type ActivePolicyGameResult,
  aggregateActivePolicyReport,
  type CareerTotals,
  type DrawTotals,
  emptyCareerTotals,
  emptyDrawTotals,
} from "./policyTelemetry";
import {
  type ActivePolicyReport,
  type ActivePolicySimulationConfig,
  isObjectiveAssignmentMode,
} from "./policyTypes";
import { createSimulationSeed } from "./seed";
import { chooseSpotlightCommand, desiredFocus } from "./spotlightPolicy";
import { SIMULATION_VERSION } from "./version";

const MAX_COMMANDS = 6_000;
const MAX_SPOTLIGHT_STEPS = 4;

export function validateActivePolicyConfig(
  config: unknown,
): asserts config is ActivePolicySimulationConfig {
  if (typeof config !== "object" || config === null) {
    throw new TypeError(
      "ActivePolicySimulationConfig must be a non-null object",
    );
  }
  const { gameCount, seedPrefix, objectiveMode, targetObjectiveId } =
    config as Partial<ActivePolicySimulationConfig>;
  if (
    typeof gameCount !== "number" ||
    !Number.isSafeInteger(gameCount) ||
    gameCount <= 0
  ) {
    throw new RangeError(
      `gameCount must be a positive safe integer, got ${String(gameCount)}`,
    );
  }
  if (typeof seedPrefix !== "string" || seedPrefix.trim() === "") {
    throw new TypeError(
      `seedPrefix must be a non-empty string, got ${JSON.stringify(seedPrefix)}`,
    );
  }
  if (
    typeof objectiveMode !== "string" ||
    !isObjectiveAssignmentMode(objectiveMode)
  ) {
    throw new TypeError(
      `objectiveMode must be "offered" or "target-objective", got ${JSON.stringify(objectiveMode)}`,
    );
  }
  if (targetObjectiveId !== undefined) {
    if (objectiveMode !== "target-objective") {
      throw new TypeError(
        "targetObjectiveId is only valid when objectiveMode is target-objective",
      );
    }
    if (!isObjectiveId(targetObjectiveId)) {
      throw new TypeError(
        `targetObjectiveId must be an objective id, got ${JSON.stringify(targetObjectiveId)}`,
      );
    }
  }
}

export function runActivePolicyBatch(
  config: ActivePolicySimulationConfig,
): ActivePolicyReport {
  validateActivePolicyConfig(config);
  const counts = emptyObjectiveCounts();
  const results: ActivePolicyGameResult[] = [];
  for (let index = 0; index < config.gameCount; index += 1) {
    const seed = createSimulationSeed(config.seedPrefix, index);
    const gameId = `${config.seedPrefix}-game-${String(index).padStart(6, "0")}`;
    results.push(
      runActivePolicyGame({
        seed,
        gameId,
        gameIndex: index,
        objectiveMode: config.objectiveMode,
        ...(config.targetObjectiveId
          ? { targetObjectiveId: config.targetObjectiveId }
          : {}),
        counts,
      }),
    );
  }
  return aggregateActivePolicyReport(
    config,
    results,
    SIMULATION_VERSION,
    ENGINE_VERSION,
  );
}

interface RunGameInput {
  readonly seed: string;
  readonly gameId: string;
  readonly gameIndex: number;
  readonly objectiveMode: ActivePolicySimulationConfig["objectiveMode"];
  readonly targetObjectiveId?: ObjectiveId;
  readonly counts: Record<ObjectiveId, number>;
  /** Optional read-only hooks for replay recording and diagnostics; they never affect play. */
  readonly observer?: PolicyGameObserver;
}

export interface PolicyGameObserver {
  readonly onAccepted?: (
    actor: PlayerId,
    command: WirePlayerCommand,
    quarter: number,
  ) => void;
  readonly onFinish?: (
    state: GameState,
    seats: readonly { playerId: PlayerId; objectiveId: ObjectiveId }[],
  ) => void;
}

export function runActivePolicyGame(
  input: RunGameInput,
): ActivePolicyGameResult {
  let state = createGame({
    gameId: input.gameId,
    seed: input.seed,
    playerIds: STANDARD_SIMULATION_PLAYER_IDS,
  });
  const ledger = createLedger(input.observer);
  const seats: {
    playerId: PlayerId;
    objectiveId: ObjectiveId;
    profileId: ProfileId;
  }[] = [];

  for (const playerId of state.playerOrder) {
    const view = projectPlayerGameState(state, playerId);
    const objectiveId = chooseOfferedObjective(
      view.self.offeredObjectiveIds,
      input.counts,
      input.objectiveMode,
      input.gameIndex,
      input.targetObjectiveId,
    );
    const chosen = send(state, playerId, ledger, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId,
    });
    if (!chosen.ok) continue;
    state = chosen.state;
    const confirmed = projectPlayerGameState(state, playerId);
    const selected = confirmed.self.selectedObjectiveId;
    const profileId = asProfile(confirmed.self.profileId);
    if (selected === null || !isObjectiveId(selected) || profileId === null) {
      continue;
    }
    input.counts[selected] = safeAdd(input.counts[selected], 1);
    seats.push({ playerId, objectiveId: selected, profileId });
  }

  let commands = 0;
  while (state.phase !== "finished" && commands < MAX_COMMANDS) {
    const anchorId = state.playerOrder[0];
    if (anchorId === undefined) break;
    const anchor = projectPlayerGameState(state, anchorId);
    if (anchor.phase === "finished") break;
    if (anchor.round?.stage === "round-start") {
      const focused = selectRoundFocus(state, ledger);
      state = focused.state;
      commands = safeAdd(commands, focused.commands);
      const starter = state.playerOrder[0];
      if (starter === undefined) break;
      const began = send(state, starter, ledger, { type: "BEGIN_ROUND" });
      commands = safeAdd(commands, 1);
      if (!began.ok) break;
      state = began.state;
      continue;
    }
    const actor = anchor.round?.activeSpotlightPlayerId;
    if (
      anchor.round?.stage !== "spotlight" ||
      actor === undefined ||
      actor === null
    ) {
      break;
    }
    const played = playSpotlight(state, actor, ledger);
    state = played.state;
    commands = safeAdd(commands, played.commands);
    if (played.stalled) break;
  }

  for (const playerId of state.playerOrder) {
    observeSettlement(
      projectPlayerGameState(state, playerId),
      playerId,
      ledger,
    );
  }
  input.observer?.onFinish?.(state, seats);
  return finishGame(state, seats, ledger);
}

function selectRoundFocus(
  state: GameState,
  ledger: Ledger,
): { state: GameState; commands: number } {
  let commands = 0;
  let current = state;
  const anchorId = current.playerOrder[0];
  if (anchorId === undefined) return { state: current, commands };
  const order = projectPlayerGameState(current, anchorId).players.map(
    (player) => player.playerId,
  );
  for (const playerId of order) {
    const view = projectPlayerGameState(current, playerId);
    const focus = desiredFocus(view);
    if (view.self.financialDetails.focus === focus) continue;
    const result = send(current, playerId, ledger, {
      type: "SET_FOCUS",
      focus,
    });
    commands = safeAdd(commands, 1);
    if (result.ok) current = result.state;
  }
  return { state: current, commands };
}

function playSpotlight(
  state: GameState,
  actor: PlayerId,
  ledger: Ledger,
): { state: GameState; commands: number; stalled: boolean } {
  let current = state;
  let commands = 0;
  let allowFinale = true;
  let allowInvestigate = true;
  for (let step = 0; step < MAX_SPOTLIGHT_STEPS; step += 1) {
    if (current.phase === "finished") {
      return { state: current, commands, stalled: false };
    }
    const view = projectPlayerGameState(current, actor);
    if (view.round?.activeSpotlightPlayerId !== actor) {
      return { state: current, commands, stalled: false };
    }
    observeDraw(view, actor, ledger);
    observeSettlement(view, actor, ledger);
    const command = chooseSpotlightCommand(
      view,
      quotesFor(current, actor, view),
      { allowFinale, allowInvestigate },
    );
    if (!command) break;
    const beforeLoans = view.self.loans.map((loan) => loan.id);
    const result = send(current, actor, ledger, command);
    commands = safeAdd(commands, 1);
    if (!result.ok) {
      if (command.type === "PURSUE_FINALE" && allowFinale) {
        allowFinale = false;
        continue;
      }
      if (command.type === "INVESTIGATE_OPPORTUNITY" && allowInvestigate) {
        allowInvestigate = false;
        continue;
      }
      break;
    }
    current = result.state;
    noteSuccess(command, view, beforeLoans, current, actor, ledger);
    if (current.phase === "finished") {
      return { state: current, commands, stalled: false };
    }
    if (
      command.type !== "INVESTIGATE_OPPORTUNITY" &&
      command.type !== "SET_FOCUS"
    ) {
      return { state: current, commands, stalled: false };
    }
  }
  if (current.phase === "finished") {
    return { state: current, commands, stalled: false };
  }
  const still = projectPlayerGameState(current, actor).round
    ?.activeSpotlightPlayerId;
  if (still !== actor) return { state: current, commands, stalled: false };
  const passed = send(current, actor, ledger, { type: "PASS_SPOTLIGHT" });
  commands = safeAdd(commands, 1);
  if (!passed.ok) return { state: current, commands, stalled: true };
  return { state: passed.state, commands, stalled: false };
}

function quotesFor(
  state: GameState,
  playerId: PlayerId,
  view: PurePlayerProjection,
) {
  const card = view.self.recurringOpportunity;
  if (
    !card?.investigated ||
    (card.action !== "npc-business-purchase" &&
      card.action !== "npc-property-purchase")
  ) {
    return [];
  }
  return getRecurringAcquisitionQuotes(state, playerId, card.id);
}

function send(
  state: GameState,
  actor: PlayerId,
  ledger: Ledger,
  command: WirePlayerCommand,
): { ok: true; state: GameState } | { ok: false; state: GameState } {
  const result = applyPlayerCommand(state, actor, command);
  if (!result.ok) {
    ledger.rejections[result.code] = safeAdd(
      ledger.rejections[result.code] ?? 0,
      1,
    );
    return { ok: false, state };
  }
  ledger.observer?.onAccepted?.(actor, command, state.currentQuarter);
  return { ok: true, state: result.state };
}

function noteSuccess(
  command: WirePlayerCommand,
  before: PurePlayerProjection,
  beforeLoanIds: readonly string[],
  state: GameState,
  actor: PlayerId,
  ledger: Ledger,
): void {
  const career = careerChoice(command);
  if (career) ledger.career[career] = safeAdd(ledger.career[career], 1);
  const expansion = expansionInvestment(command);
  if (expansion !== null) {
    ledger.expansions.count = safeAdd(ledger.expansions.count, 1);
    ledger.expansions.totalInvestedCents = safeAdd(
      ledger.expansions.totalInvestedCents,
      expansion,
    );
  }
  if (command.type === "PURSUE_FINALE") {
    const kind = command.action.type;
    ledger.finaleActionCounts[kind] = safeAdd(
      ledger.finaleActionCounts[kind] ?? 0,
      1,
    );
    ledger.pendingFinaleKind = kind;
  }
  if (isFundingCommand(command)) {
    const after = projectPlayerGameState(state, actor);
    const known = new Set(beforeLoanIds);
    for (const loan of after.self.loans) {
      if (
        loan.kind !== "npc-loan" ||
        loan.role !== "lender" ||
        known.has(loan.id)
      ) {
        continue;
      }
      ledger.fundedCount = safeAdd(ledger.fundedCount, 1);
      const card = before.self.recurringOpportunity;
      if (
        card &&
        command.type === "FUND_RECURRING_LOAN" &&
        card.id === command.opportunityId
      ) {
        ledger.templateByLoan[loan.id] = card.templateId;
      }
      if (
        command.type === "PURSUE_FINALE" &&
        command.action.type === "FUND_RECURRING_LOAN" &&
        card?.templateId &&
        card.id === command.action.opportunityId
      ) {
        ledger.templateByLoan[loan.id] = card.templateId;
      }
    }
  }
}

function finishGame(
  state: GameState,
  seats: readonly {
    playerId: PlayerId;
    objectiveId: ObjectiveId;
    profileId: ProfileId;
  }[],
  ledger: Ledger,
): ActivePolicyGameResult {
  const safetyDraw = state.result?.kind === "safety-draw";
  const seatResults = seats.map((seat) => {
    const view = projectPlayerGameState(state, seat.playerId);
    const checks = view.self.financialDetails.objectiveEvaluation?.checks ?? [];
    const met = checks.filter((check) => check.met).length;
    return {
      objectiveId: seat.objectiveId,
      profileId: seat.profileId,
      nearMiss: safetyDraw && checks.length > 0 && met * 2 >= checks.length,
    };
  });
  const result = state.result;
  if (result?.kind === "objective-victory") {
    const winner = seats.find(
      (seat) => seat.playerId === result.winnerPlayerId,
    );
    return {
      outcome: "ordinary-win",
      winQuarter: result.completedQuarter,
      winnerObjectiveId: winner?.objectiveId ?? null,
      winnerProfileId: winner?.profileId ?? null,
      winnerFinaleKind: ledger.pendingFinaleKind,
      seats: seatResults,
      ...ledgerFields(ledger),
    };
  }
  if (result?.kind === "safety-draw") {
    return {
      outcome: "safety-draw",
      winQuarter: null,
      winnerObjectiveId: null,
      winnerProfileId: null,
      winnerFinaleKind: null,
      seats: seatResults,
      ...ledgerFields(ledger),
    };
  }
  return {
    outcome: "unfinished",
    winQuarter: null,
    winnerObjectiveId: null,
    winnerProfileId: null,
    winnerFinaleKind: null,
    seats: seatResults,
    ...ledgerFields(ledger),
  };
}

function ledgerFields(ledger: Ledger) {
  return {
    rejections: sorted(ledger.rejections),
    career: { ...ledger.career },
    businessExpansions: { ...ledger.expansions },
    recurring: {
      q1ToQ8: { ...ledger.early },
      q9Plus: { ...ledger.late },
    },
    npcLending: {
      fundedCount: ledger.fundedCount,
      defaultedCount: ledger.defaultedLoans.length,
      defaultsByBorrower: sorted(ledger.defaultsByBorrower),
      defaultsByTemplate: sorted(ledger.defaultsByTemplate),
      totalInterestCollectedCents: ledger.interestCents,
    },
    finaleActionCounts: sorted(ledger.finaleActionCounts),
  };
}

interface Ledger {
  observer?: PolicyGameObserver;
  rejections: Record<string, number>;
  career: CareerTotals;
  expansions: { count: number; totalInvestedCents: number };
  early: DrawTotals;
  late: DrawTotals;
  seenDraws: string[];
  seenSettlements: string[];
  defaultedLoans: string[];
  templateByLoan: Record<string, string>;
  defaultsByBorrower: Record<string, number>;
  defaultsByTemplate: Record<string, number>;
  fundedCount: number;
  interestCents: number;
  finaleActionCounts: Record<string, number>;
  pendingFinaleKind: string | null;
}

function createLedger(observer?: PolicyGameObserver): Ledger {
  return {
    ...(observer ? { observer } : {}),
    rejections: {},
    career: emptyCareerTotals(),
    expansions: { count: 0, totalInvestedCents: 0 },
    early: emptyDrawTotals(),
    late: emptyDrawTotals(),
    seenDraws: [],
    seenSettlements: [],
    defaultedLoans: [],
    templateByLoan: {},
    defaultsByBorrower: {},
    defaultsByTemplate: {},
    fundedCount: 0,
    interestCents: 0,
    finaleActionCounts: {},
    pendingFinaleKind: null,
  };
}

function observeDraw(
  view: PurePlayerProjection,
  playerId: PlayerId,
  ledger: Ledger,
): void {
  const card = view.self.recurringOpportunity;
  if (!card) return;
  const key = `${view.currentQuarter}:${playerId}`;
  if (ledger.seenDraws.includes(key)) return;
  ledger.seenDraws.push(key);
  const bucket = view.currentQuarter <= 8 ? ledger.early : ledger.late;
  bucket.totalDraws = safeAdd(bucket.totalDraws, 1);
  const kind = drawKind(card);
  if (kind === "passive") {
    bucket.passiveReviewCount = safeAdd(bucket.passiveReviewCount, 1);
  } else if (kind === "acquisition") {
    bucket.acquisitionCount = safeAdd(bucket.acquisitionCount, 1);
  } else if (kind === "lending") {
    bucket.lendingCount = safeAdd(bucket.lendingCount, 1);
  } else if (kind === "exit") {
    bucket.exitCount = safeAdd(bucket.exitCount, 1);
  }
}

function drawKind(
  card: RecurringOpportunityView,
): "passive" | "acquisition" | "lending" | "exit" | "other" {
  switch (card.action) {
    case "career":
    case "markets":
    case "business-management":
    case "property-management":
      return "passive";
    case "npc-business-purchase":
    case "npc-property-purchase":
      return "acquisition";
    case "npc-financing":
      return "lending";
    case "npc-business-exit":
      return "exit";
    default:
      return "other";
  }
}

function observeSettlement(
  view: PurePlayerProjection,
  playerId: PlayerId,
  ledger: Ledger,
): void {
  const settlement = view.self.lastSettlement;
  if (!settlement) return;
  const key = `${playerId}:${settlement.quarter}`;
  if (ledger.seenSettlements.includes(key)) return;
  ledger.seenSettlements.push(key);
  for (const payment of settlement.loanPayments) {
    if (payment.role !== "lender") continue;
    const loan = view.self.loans.find((item) => item.id === payment.loanId);
    if (loan?.kind !== "npc-loan") continue;
    ledger.interestCents = safeAdd(
      ledger.interestCents,
      payment.interestPaidCents,
    );
    if (payment.unpaidCents <= 0 || ledger.defaultedLoans.includes(loan.id)) {
      continue;
    }
    ledger.defaultedLoans.push(loan.id);
    const borrower = loan.npcBorrowerName ?? "unknown";
    ledger.defaultsByBorrower[borrower] = safeAdd(
      ledger.defaultsByBorrower[borrower] ?? 0,
      1,
    );
    const template = ledger.templateByLoan[loan.id];
    if (template) {
      ledger.defaultsByTemplate[template] = safeAdd(
        ledger.defaultsByTemplate[template] ?? 0,
        1,
      );
    }
  }
}

function careerChoice(command: WirePlayerCommand): keyof CareerTotals | null {
  if (command.type === "RESIGN_LABOR") return "leave";
  if (command.type === "ACCEPT_CAREER_OFFER")
    return choiceFromOffer(command.offerId);
  if (command.type !== "PURSUE_FINALE") return null;
  if (command.action.type === "RESIGN_LABOR") return "leave";
  if (command.action.type === "ACCEPT_CAREER_OFFER") {
    return choiceFromOffer(command.action.offerId);
  }
  return null;
}

function choiceFromOffer(offerId: string): keyof CareerTotals | null {
  const parts = offerId.split(":");
  if (parts[4] === "not-working") return "reenter";
  if (
    parts[2] === "steady" ||
    parts[2] === "major" ||
    parts[2] === "executive"
  ) {
    return parts[2];
  }
  return null;
}

function expansionInvestment(command: WirePlayerCommand): number | null {
  if (command.type === "EXPAND_BUSINESS") return command.investmentCents;
  if (
    command.type === "PURSUE_FINALE" &&
    command.action.type === "EXPAND_BUSINESS"
  ) {
    return command.action.investmentCents;
  }
  return null;
}

function isFundingCommand(command: WirePlayerCommand): boolean {
  return (
    command.type === "FUND_RECURRING_LOAN" ||
    (command.type === "PURSUE_FINALE" &&
      command.action.type === "FUND_RECURRING_LOAN")
  );
}

function asProfile(value: string): ProfileId | null {
  return PROFILE_IDS.includes(value as ProfileId) ? (value as ProfileId) : null;
}

function sorted(
  counts: Readonly<Record<string, number>>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const key of Object.keys(counts).sort()) result[key] = counts[key] ?? 0;
  return result;
}
