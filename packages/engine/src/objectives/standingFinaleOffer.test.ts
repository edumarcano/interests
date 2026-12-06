import { asPlayerId } from "@interests/shared";
import { expect, it } from "vitest";
import { cents } from "../finance/money";
import { draftFundNpcLoan } from "../finance/npcLending";
import { createGame } from "../game/createGame";
import {
  applyPlayerCommand,
  type WirePlayerCommand,
} from "../game/playerCommand";
import { projectPlayerGameState } from "../game/playerView";
import { getActiveSpotlightPlayerId } from "../game/round";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";

it("keeps the standing offer private and commits it only through an explicit, fully funded finale", () => {
  const players = ["player-1", "player-2", "player-3", "player-4"].map(
    asPlayerId,
  );
  const host = players[0]!;
  const financier = players[1]!;
  let state = createGame({
    gameId: "standing-finale-test",
    seed: "m7-acceptance-financier-7",
    playerIds: players,
  });
  function act(player: typeof host, command: WirePlayerCommand) {
    const result = applyPlayerCommand(state, player, command);
    if (!result.ok) throw new Error(result.code);
    state = result.state;
  }
  for (const player of players)
    act(player, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId:
        player === financier
          ? "financier"
          : state.players[player]!.offeredObjectiveIds[0],
    });
  expect(
    projectPlayerGameState(state, financier).self.financialDetails
      .standingFinaleOffer,
  ).toBeUndefined();
  // Synthetic capital boundary. Servicing and interest receipts still use actual production settlements.
  state = {
    ...state,
    finance: {
      ...state.finance,
      cashByPlayer: {
        ...state.finance.cashByPlayer,
        [financier]: cents(130_000_000),
      },
    },
  };
  for (const borrower of ["one", "two", "three"]) {
    const funded = draftFundNpcLoan(state, financier, {
      borrowerId: `test-${borrower}`,
      borrowerName: `Test ${borrower}`,
      principalCents: 30_000_000,
      annualRateBps: 1_350,
      termQuarters: 8,
      quarterlyRepaymentCapacityCents: 9_000_000,
    });
    if (!funded.ok) throw new Error(funded.code);
    state = funded.state;
  }
  while (
    state.currentQuarter < 5 ||
    getActiveSpotlightPlayerId(state) !== financier
  ) {
    if (state.round?.stage === "round-start")
      act(host, { type: "BEGIN_ROUND" });
    else act(getActiveSpotlightPlayerId(state)!, { type: "PASS_SPOTLIGHT" });
  }
  const own = projectPlayerGameState(state, financier);
  const offer = own.self.financialDetails.standingFinaleOffer;
  if (offer?.kind !== "financing")
    throw new Error("Expected qualified market offer");
  expect(offer.opportunityId).not.toBe(own.self.recurringOpportunity?.id);
  expect(Object.keys(offer.quote)).not.toContain(
    "quarterlyRepaymentCapacityCents",
  );
  const otherObjective = state.players[financier]!.offeredObjectiveIds.find(
    (id) => id !== "financier",
  )!;
  const paired: GameState = {
    ...state,
    players: {
      ...state.players,
      [financier]: {
        ...state.players[financier]!,
        selectedObjectiveId: otherObjective,
      },
    },
  };
  assertGameState(paired);
  expect(
    projectPlayerGameState(paired, financier).self.financialDetails
      .standingFinaleOffer,
  ).toBeUndefined();
  for (const rival of players.filter((id) => id !== financier))
    expect(projectPlayerGameState(state, rival)).toEqual(
      projectPlayerGameState(paired, rival),
    );
  const funding = {
    type: "FUND_RECURRING_LOAN",
    opportunityId: offer.opportunityId,
  } as const;
  expect(applyPlayerCommand(state, financier, funding)).toMatchObject({
    ok: false,
    state,
    journalEntries: [],
  });
  const before = state;
  act(financier, { type: "PURSUE_FINALE", action: funding });
  expect(state.result).toEqual({
    kind: "objective-victory",
    winnerPlayerId: financier,
    completedQuarter: 5,
  });
  expect(state.finance.cashByPlayer[financier]).toBe(
    before.finance.cashByPlayer[financier]! - offer.quote.principalCents,
  );
  expect(state.lastSettledQuarter).toBe(before.lastSettledQuarter);
  expect(state.content.random).toEqual(before.content.random);
  assertGameState(state);
});

it("wins and rolls back cleanly on a standing financing finale in the actual Q32 fourth spotlight", () => {
  const players = ["player-1", "player-2", "player-3", "player-4"].map(
    asPlayerId,
  );
  const host = players[0]!;
  // In Q32, rotating-seat-v1 starts at index (32-1)%4 = 3, so index 2 (player-3) holds the 4th spotlight.
  let state: GameState | undefined;
  const financier = players[2]!;
  for (let seed = 0; seed < 500; seed++) {
    const candidate = createGame({
      gameId: "standing-finale-q32",
      seed: `standing-finale-q32-${seed}`,
      playerIds: players,
    });
    if (
      candidate.players[financier]!.offeredObjectiveIds.includes("financier")
    ) {
      state = candidate;
      break;
    }
  }
  if (!state) throw new Error("No Q32 4th-spotlight financier fixture");
  let current = state;
  function act(player: typeof host, command: WirePlayerCommand) {
    const result = applyPlayerCommand(current, player, command);
    if (!result.ok) throw new Error(`${command.type}: ${result.code}`);
    current = result.state;
  }
  for (const player of players)
    act(player, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId:
        player === financier
          ? "financier"
          : current.players[player]!.offeredObjectiveIds[0],
    });
  while (current.currentQuarter < 27) {
    if (current.round?.stage === "round-start")
      act(host, { type: "BEGIN_ROUND" });
    else act(getActiveSpotlightPlayerId(current)!, { type: "PASS_SPOTLIGHT" });
  }
  // Synthetic capital boundary in Q27 so all three 8-quarter loans remain active and performing in Q32.
  current = {
    ...current,
    finance: {
      ...current.finance,
      cashByPlayer: {
        ...current.finance.cashByPlayer,
        [financier]: cents(130_000_000),
      },
    },
  };
  for (const borrower of ["q32-one", "q32-two", "q32-three"]) {
    const funded = draftFundNpcLoan(current, financier, {
      borrowerId: borrower,
      borrowerName: `Borrower ${borrower}`,
      principalCents: 30_000_000,
      annualRateBps: 1_350,
      termQuarters: 8,
      quarterlyRepaymentCapacityCents: 9_000_000,
    });
    if (!funded.ok) throw new Error(funded.code);
    current = funded.state;
  }
  while (
    current.currentQuarter < 32 ||
    getActiveSpotlightPlayerId(current) !== financier
  ) {
    if (current.round?.stage === "round-start")
      act(host, { type: "BEGIN_ROUND" });
    else act(getActiveSpotlightPlayerId(current)!, { type: "PASS_SPOTLIGHT" });
  }
  expect(current.currentQuarter).toBe(32);
  expect(current.round!.spotlightsCompleted).toBe(3);
  expect(current.lastSettledQuarter).toBe(31);
  const offer = projectPlayerGameState(current, financier).self.financialDetails
    .standingFinaleOffer;
  if (offer?.kind !== "financing")
    throw new Error("Expected Q32 standing financing offer");
  const action = {
    type: "FUND_RECURRING_LOAN" as const,
    opportunityId: offer.opportunityId,
  };

  // Insufficient post-finale liquidity must reject atomically without settling Q32 or triggering a draw.
  const tightCash: GameState = {
    ...current,
    finance: {
      ...current.finance,
      cashByPlayer: {
        ...current.finance.cashByPlayer,
        [financier]: cents(offer.quote.principalCents + 1_000_000),
      },
      publicMarketsByPlayer: {
        ...current.finance.publicMarketsByPlayer,
        [financier]: {
          "broad-market-fund": cents(0),
          "growth-fund": cents(0),
          "income-defensive-fund": cents(0),
        },
      },
    },
  };
  const failed = applyPlayerCommand(tightCash, financier, {
    type: "PURSUE_FINALE",
    action,
  });
  expect(failed).toMatchObject({
    ok: false,
    state: tightCash,
    code: "FINALE_INELIGIBLE",
    journalEntries: [],
  });
  expect(failed.state.phase).toBe("ready-for-first-round");
  expect(failed.state.lastSettledQuarter).toBe(31);

  // Funded standing finale in Q32 4th spotlight wins immediately before Q32 safety-draw settlement.
  const before = current;
  act(financier, { type: "PURSUE_FINALE", action });
  expect(current).toMatchObject({
    phase: "finished",
    currentQuarter: 32,
    lastSettledQuarter: 31,
    revision: before.revision + 1,
    result: {
      kind: "objective-victory",
      winnerPlayerId: financier,
      completedQuarter: 32,
    },
    round: null,
  });
  expect(current.random).toEqual(before.random);
  expect(current.content.random).toEqual(before.content.random);
  assertGameState(current);
});
