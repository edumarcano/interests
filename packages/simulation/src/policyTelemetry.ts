import { WORKSPACE_COMPATIBILITY } from "@interests/engine";
import {
  OBJECTIVE_IDS,
  type ObjectiveId,
  PROFILE_IDS,
  type ProfileId,
} from "@interests/rules";

import { safeAdd } from "./metrics";
import {
  ACTIVE_POLICY_SCENARIO_NAME,
  type ActivePolicyReport,
  type ActivePolicySimulationConfig,
  type CareerChoiceTelemetry,
  type ObjectiveTelemetry,
  type ProfileTelemetry,
  type QuarterStats,
  type RecurringDrawBucket,
} from "./policyTypes";

export interface DrawTotals {
  totalDraws: number;
  passiveReviewCount: number;
  acquisitionCount: number;
  lendingCount: number;
  exitCount: number;
}

export interface CareerTotals {
  steady: number;
  major: number;
  executive: number;
  leave: number;
  reenter: number;
}

export interface ActivePolicyGameResult {
  readonly outcome: "ordinary-win" | "safety-draw" | "unfinished";
  readonly winQuarter: number | null;
  readonly winnerObjectiveId: ObjectiveId | null;
  readonly winnerProfileId: ProfileId | null;
  readonly winnerFinaleKind: string | null;
  readonly seats: readonly {
    readonly objectiveId: ObjectiveId;
    readonly profileId: ProfileId;
    readonly nearMiss: boolean;
  }[];
  readonly rejections: Readonly<Record<string, number>>;
  readonly career: CareerTotals;
  readonly businessExpansions: {
    readonly count: number;
    readonly totalInvestedCents: number;
  };
  readonly recurring: {
    readonly q1ToQ8: DrawTotals;
    readonly q9Plus: DrawTotals;
  };
  readonly npcLending: {
    readonly fundedCount: number;
    readonly defaultedCount: number;
    readonly defaultsByBorrower: Readonly<Record<string, number>>;
    readonly defaultsByTemplate: Readonly<Record<string, number>>;
    readonly totalInterestCollectedCents: number;
  };
  readonly finaleActionCounts: Readonly<Record<string, number>>;
}

export function emptyDrawTotals(): DrawTotals {
  return {
    totalDraws: 0,
    passiveReviewCount: 0,
    acquisitionCount: 0,
    lendingCount: 0,
    exitCount: 0,
  };
}

export function emptyCareerTotals(): CareerTotals {
  return { steady: 0, major: 0, executive: 0, leave: 0, reenter: 0 };
}

export function emptyQuarterStats(): QuarterStats {
  return { min: 0, p25: 0, median: 0, p75: 0, max: 0, mean: 0 };
}

export function quarterStats(values: readonly number[]): QuarterStats {
  if (values.length === 0) return emptyQuarterStats();
  const sorted = values.slice().sort((left, right) => left - right);
  return {
    min: sorted[0] ?? 0,
    p25: percentile(sorted, 1, 4),
    median: percentile(sorted, 1, 2),
    p75: percentile(sorted, 3, 4),
    max: sorted[sorted.length - 1] ?? 0,
    mean: roundedTenths(sum(sorted), sorted.length),
  };
}

export function aggregateActivePolicyReport(
  config: ActivePolicySimulationConfig,
  results: readonly ActivePolicyGameResult[],
  simulationVersion: string,
  engineVersion: string,
): ActivePolicyReport {
  const winQuarters: number[] = [];
  const quartersByObjective = emptyObjectiveLists();
  const quartersByProfile = emptyProfileLists();
  const finaleKinds = emptyObjectiveRecords();
  const seats = emptyObjectiveCounts();
  const wins = emptyObjectiveCounts();
  const nearMisses = emptyObjectiveCounts();
  const profileSeats = emptyProfileCounts();
  const profileWins = emptyProfileCounts();
  const rejections: Record<string, number> = {};
  const career = emptyCareerTotals();
  const early = emptyDrawTotals();
  const late = emptyDrawTotals();
  const finaleActionCounts: Record<string, number> = {};
  const defaultsByBorrower: Record<string, number> = {};
  const defaultsByTemplate: Record<string, number> = {};
  let ordinaryWins = 0;
  let safetyDraws = 0;
  let unfinished = 0;
  let expansionCount = 0;
  let expansionCents = 0;
  let fundedCount = 0;
  let defaultedCount = 0;
  let interestCents = 0;

  for (const game of results) {
    if (game.outcome === "ordinary-win")
      ordinaryWins = safeAdd(ordinaryWins, 1);
    else if (game.outcome === "safety-draw")
      safetyDraws = safeAdd(safetyDraws, 1);
    else unfinished = safeAdd(unfinished, 1);
    if (game.winQuarter !== null) winQuarters.push(game.winQuarter);
    for (const [code, count] of Object.entries(game.rejections)) {
      rejections[code] = safeAdd(rejections[code] ?? 0, count);
    }
    addCareer(career, game.career);
    addDraws(early, game.recurring.q1ToQ8);
    addDraws(late, game.recurring.q9Plus);
    expansionCount = safeAdd(expansionCount, game.businessExpansions.count);
    expansionCents = safeAdd(
      expansionCents,
      game.businessExpansions.totalInvestedCents,
    );
    fundedCount = safeAdd(fundedCount, game.npcLending.fundedCount);
    defaultedCount = safeAdd(defaultedCount, game.npcLending.defaultedCount);
    interestCents = safeAdd(
      interestCents,
      game.npcLending.totalInterestCollectedCents,
    );
    addNamedCounts(defaultsByBorrower, game.npcLending.defaultsByBorrower);
    addNamedCounts(defaultsByTemplate, game.npcLending.defaultsByTemplate);
    addNamedCounts(finaleActionCounts, game.finaleActionCounts);
    for (const seat of game.seats) {
      seats[seat.objectiveId] = safeAdd(seats[seat.objectiveId], 1);
      profileSeats[seat.profileId] = safeAdd(profileSeats[seat.profileId], 1);
      if (seat.nearMiss) {
        nearMisses[seat.objectiveId] = safeAdd(nearMisses[seat.objectiveId], 1);
      }
    }
    if (
      game.outcome === "ordinary-win" &&
      game.winnerObjectiveId &&
      game.winnerProfileId &&
      game.winQuarter !== null
    ) {
      wins[game.winnerObjectiveId] = safeAdd(wins[game.winnerObjectiveId], 1);
      profileWins[game.winnerProfileId] = safeAdd(
        profileWins[game.winnerProfileId],
        1,
      );
      quartersByObjective[game.winnerObjectiveId].push(game.winQuarter);
      quartersByProfile[game.winnerProfileId].push(game.winQuarter);
      if (game.winnerFinaleKind) {
        const kinds = finaleKinds[game.winnerObjectiveId];
        kinds[game.winnerFinaleKind] = safeAdd(
          kinds[game.winnerFinaleKind] ?? 0,
          1,
        );
      }
    }
  }

  const byObjective = {} as Record<ObjectiveId, ObjectiveTelemetry>;
  for (const objectiveId of OBJECTIVE_IDS) {
    byObjective[objectiveId] = {
      seatCount: seats[objectiveId],
      wins: wins[objectiveId],
      winRateBps: rateBps(wins[objectiveId], seats[objectiveId]),
      winQuarterStats: quarterStats(quartersByObjective[objectiveId]),
      nearMissCount: nearMisses[objectiveId],
      finaleKinds: sortedCounts(finaleKinds[objectiveId]),
    };
  }
  const byProfile = {} as Record<ProfileId, ProfileTelemetry>;
  for (const profileId of PROFILE_IDS) {
    byProfile[profileId] = {
      seatCount: profileSeats[profileId],
      wins: profileWins[profileId],
      winRateBps: rateBps(profileWins[profileId], profileSeats[profileId]),
      winQuarterStats: quarterStats(quartersByProfile[profileId]),
    };
  }

  return {
    scenario: ACTIVE_POLICY_SCENARIO_NAME,
    config,
    simulationVersion,
    engineVersion,
    workspaceCompatibility: WORKSPACE_COMPATIBILITY,
    totals: {
      gamesRequested: config.gameCount,
      ordinaryWins,
      safetyDraws,
      unfinished,
      commandRejectionsByCode: sortedCounts(rejections),
      winQuarterStats: quarterStats(winQuarters),
    },
    byObjective,
    byProfile,
    gameplayTelemetry: {
      careerActionsByChoice: {
        steady: careerTelemetry(career.steady, config.gameCount),
        major: careerTelemetry(career.major, config.gameCount),
        executive: careerTelemetry(career.executive, config.gameCount),
        leave: careerTelemetry(career.leave, config.gameCount),
        reenter: careerTelemetry(career.reenter, config.gameCount),
      },
      businessExpansions: {
        count: expansionCount,
        totalInvestedCents: expansionCents,
      },
      recurringDraws: {
        q1ToQ8: drawBucket(early),
        q9Plus: drawBucket(late),
      },
      npcLending: {
        fundedCount,
        defaultedCount,
        defaultsByBorrower: sortedCounts(defaultsByBorrower),
        defaultsByTemplate: sortedCounts(defaultsByTemplate),
        totalInterestCollectedCents: interestCents,
      },
      finaleActionCounts: sortedCounts(finaleActionCounts),
    },
  };
}

function percentile(
  sorted: readonly number[],
  numerator: number,
  denominator: number,
): number {
  const count = sorted.length;
  const only = sorted[0];
  if (count === 0 || only === undefined) return 0;
  if (count === 1) return only;
  const scaled = (count - 1) * numerator;
  const lower = Math.floor(scaled / denominator);
  const remainder = scaled % denominator;
  const low = sorted[lower] ?? only;
  if (remainder === 0) return low;
  const high = sorted[lower + 1] ?? low;
  const tenths = Math.round(
    (low * (denominator - remainder) * 10 + high * remainder * 10) /
      denominator,
  );
  return tenths / 10;
}

function roundedTenths(total: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((total * 10) / count) / 10;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => safeAdd(total, value), 0);
}

function rateBps(wins: number, seats: number): number {
  if (seats <= 0) return 0;
  return Math.round((wins * 10_000) / seats);
}

function careerTelemetry(total: number, games: number): CareerChoiceTelemetry {
  return { total, perGameAverage: roundedTenths(total, games) };
}

function drawBucket(draws: DrawTotals): RecurringDrawBucket {
  return {
    totalDraws: draws.totalDraws,
    passiveReviewCount: draws.passiveReviewCount,
    passiveReviewShareBps: rateBps(draws.passiveReviewCount, draws.totalDraws),
    acquisitionCount: draws.acquisitionCount,
    lendingCount: draws.lendingCount,
    exitCount: draws.exitCount,
  };
}

function addCareer(target: CareerTotals, source: CareerTotals): void {
  target.steady = safeAdd(target.steady, source.steady);
  target.major = safeAdd(target.major, source.major);
  target.executive = safeAdd(target.executive, source.executive);
  target.leave = safeAdd(target.leave, source.leave);
  target.reenter = safeAdd(target.reenter, source.reenter);
}

function addDraws(target: DrawTotals, source: DrawTotals): void {
  target.totalDraws = safeAdd(target.totalDraws, source.totalDraws);
  target.passiveReviewCount = safeAdd(
    target.passiveReviewCount,
    source.passiveReviewCount,
  );
  target.acquisitionCount = safeAdd(
    target.acquisitionCount,
    source.acquisitionCount,
  );
  target.lendingCount = safeAdd(target.lendingCount, source.lendingCount);
  target.exitCount = safeAdd(target.exitCount, source.exitCount);
}

function addNamedCounts(
  target: Record<string, number>,
  source: Readonly<Record<string, number>>,
): void {
  for (const [key, count] of Object.entries(source)) {
    target[key] = safeAdd(target[key] ?? 0, count);
  }
}

function sortedCounts(
  counts: Readonly<Record<string, number>>,
): Record<string, number> {
  const sorted: Record<string, number> = {};
  for (const key of Object.keys(counts).sort()) sorted[key] = counts[key] ?? 0;
  return sorted;
}

function emptyObjectiveCounts(): Record<ObjectiveId, number> {
  const counts = {} as Record<ObjectiveId, number>;
  for (const objectiveId of OBJECTIVE_IDS) counts[objectiveId] = 0;
  return counts;
}

function emptyProfileCounts(): Record<ProfileId, number> {
  const counts = {} as Record<ProfileId, number>;
  for (const profileId of PROFILE_IDS) counts[profileId] = 0;
  return counts;
}

function emptyObjectiveLists(): Record<ObjectiveId, number[]> {
  const lists = {} as Record<ObjectiveId, number[]>;
  for (const objectiveId of OBJECTIVE_IDS) lists[objectiveId] = [];
  return lists;
}

function emptyProfileLists(): Record<ProfileId, number[]> {
  const lists = {} as Record<ProfileId, number[]>;
  for (const profileId of PROFILE_IDS) lists[profileId] = [];
  return lists;
}

function emptyObjectiveRecords(): Record<ObjectiveId, Record<string, number>> {
  const records = {} as Record<ObjectiveId, Record<string, number>>;
  for (const objectiveId of OBJECTIVE_IDS) records[objectiveId] = {};
  return records;
}
