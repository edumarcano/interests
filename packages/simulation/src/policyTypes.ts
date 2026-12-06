import type { WORKSPACE_COMPATIBILITY } from "@interests/engine";
import type { ObjectiveId, ProfileId } from "@interests/rules";

export const ACTIVE_POLICY_SCENARIO_NAME = "active-policy-v1" as const;

export const DEFAULT_ACTIVE_POLICY_GAMES = 40;

export const OBJECTIVE_ASSIGNMENT_MODES = [
  "offered",
  "target-objective",
] as const;

export type ObjectiveAssignmentMode =
  (typeof OBJECTIVE_ASSIGNMENT_MODES)[number];

export interface ActivePolicySimulationConfig {
  readonly gameCount: number;
  readonly seedPrefix: string;
  readonly objectiveMode: ObjectiveAssignmentMode;
  readonly targetObjectiveId?: ObjectiveId;
}

export interface QuarterStats {
  readonly min: number;
  readonly p25: number;
  readonly median: number;
  readonly p75: number;
  readonly max: number;
  readonly mean: number;
}

export interface ObjectiveTelemetry {
  readonly seatCount: number;
  readonly wins: number;
  readonly winRateBps: number;
  readonly winQuarterStats: QuarterStats;
  readonly nearMissCount: number;
  readonly finaleKinds: Readonly<Record<string, number>>;
}

export interface ProfileTelemetry {
  readonly seatCount: number;
  readonly wins: number;
  readonly winRateBps: number;
  readonly winQuarterStats: QuarterStats;
}

export interface CareerChoiceTelemetry {
  readonly total: number;
  readonly perGameAverage: number;
}

export interface RecurringDrawBucket {
  readonly totalDraws: number;
  readonly passiveReviewCount: number;
  readonly passiveReviewShareBps: number;
  readonly acquisitionCount: number;
  readonly lendingCount: number;
  readonly exitCount: number;
}

export interface ActivePolicyReport {
  readonly scenario: typeof ACTIVE_POLICY_SCENARIO_NAME;
  readonly config: ActivePolicySimulationConfig;
  readonly simulationVersion: string;
  readonly engineVersion: string;
  readonly workspaceCompatibility: typeof WORKSPACE_COMPATIBILITY;
  readonly totals: {
    readonly gamesRequested: number;
    readonly ordinaryWins: number;
    readonly safetyDraws: number;
    readonly unfinished: number;
    readonly commandRejectionsByCode: Readonly<Record<string, number>>;
    readonly winQuarterStats: QuarterStats;
  };
  readonly byObjective: Readonly<Record<ObjectiveId, ObjectiveTelemetry>>;
  readonly byProfile: Readonly<Record<ProfileId, ProfileTelemetry>>;
  readonly gameplayTelemetry: {
    readonly careerActionsByChoice: {
      readonly steady: CareerChoiceTelemetry;
      readonly major: CareerChoiceTelemetry;
      readonly executive: CareerChoiceTelemetry;
      readonly leave: CareerChoiceTelemetry;
      readonly reenter: CareerChoiceTelemetry;
    };
    readonly businessExpansions: {
      readonly count: number;
      readonly totalInvestedCents: number;
    };
    readonly recurringDraws: {
      readonly q1ToQ8: RecurringDrawBucket;
      readonly q9Plus: RecurringDrawBucket;
    };
    readonly npcLending: {
      readonly fundedCount: number;
      readonly defaultedCount: number;
      readonly defaultsByBorrower: Readonly<Record<string, number>>;
      readonly defaultsByTemplate: Readonly<Record<string, number>>;
      readonly totalInterestCollectedCents: number;
    };
    readonly finaleActionCounts: Readonly<Record<string, number>>;
  };
}

export function isObjectiveAssignmentMode(
  value: string,
): value is ObjectiveAssignmentMode {
  return OBJECTIVE_ASSIGNMENT_MODES.includes(value as ObjectiveAssignmentMode);
}
