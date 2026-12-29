import type {
  CashTier,
  DeedCondition,
  DeedInstance,
  EconomyState,
  EventCardInstance,
  LoanPrincipal,
  SecretGoalDefinition,
  SecretGoalId,
} from "@interests/v2-rules";
import { FLASH_DIP_MAX_SHARES } from "@interests/v2-rules";
import { z } from "zod";

export const PROTOCOL_VERSION = 4;

export const GAME_PHASES = [
  "LOBBY",
  "GOAL_SELECT",
  "TURN",
  "AUCTION",
  "BUYOUT",
  "REVEAL",
  "ROUND_SLIP",
  "FINISHED",
] as const;
export type GamePhase = (typeof GAME_PHASES)[number];

export const TABLE_LOG_CATEGORIES = [
  "ASSET",
  "AUCTION",
  "LOAN",
  "EVENT",
  "INSPECT",
  "ROUND",
] as const;
export type TableLogCategory = (typeof TABLE_LOG_CATEGORIES)[number];

export const ECONOMY_STATE_SCHEMA = z.enum(["BOOM", "STEADY", "RECESSION"]);
export const DEED_KIND_SCHEMA = z.enum(["RENTAL", "BUSINESS"]);
export const DEED_CONDITION_SCHEMA = z.enum(["GEM", "STANDARD", "FLAWED"]);
export const CASH_TIER_SCHEMA = z.enum(["LOW", "MID", "HIGH"]);
export const NEIGHBORHOOD_SCHEMA = z.enum(["DOWNTOWN", "HARBOR", "MIDTOWN"]);
export const EVENT_CARD_ID_SCHEMA = z.enum([
  "evt-tax-audit",
  "evt-credit-squeeze",
  "evt-street-fair",
  "evt-district-grant",
  "evt-surprise-bill",
  "evt-renovation",
  "evt-flash-dip",
  "evt-buyout-offer",
]);
export const LOAN_PRINCIPAL_SCHEMA = z.union([
  z.literal(15_000),
  z.literal(25_000),
  z.literal(40_000),
]);
export const SECRET_GOAL_ID_SCHEMA = z.enum([
  "district-mogul",
  "cash-king",
  "auction-shark",
  "loan-shark",
  "contrarian",
  "empire-builder",
]);

export const CLIENT_EVENT_SCHEMA = z.discriminatedUnion("type", [
  z.object({ type: z.literal("START_MATCH") }).strict(),
  z
    .object({
      type: z.literal("SELECT_GOAL"),
      goalId: SECRET_GOAL_ID_SCHEMA,
    })
    .strict(),
  z.object({ type: z.literal("INSPECT_DEED") }).strict(),
  z.object({ type: z.literal("BUY_DEED") }).strict(),
  z.object({ type: z.literal("SEND_TO_AUCTION") }).strict(),
  z.object({ type: z.literal("PASS_TURN") }).strict(),
  z.object({ type: z.literal("RESOLVE_EVENT") }).strict(),
  z
    .object({
      type: z.literal("RESOLVE_FLASH_DIP"),
      shares: z.number().int().min(0).max(FLASH_DIP_MAX_SHARES),
    })
    .strict(),
  z
    .object({
      type: z.literal("RESOLVE_DISTRICT_GRANT"),
      neighborhood: NEIGHBORHOOD_SCHEMA,
    })
    .strict(),
  z
    .object({
      type: z.literal("RESOLVE_SURPRISE_BILL"),
      decision: z.enum(["PAY", "FREEZE"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("RESOLVE_RENOVATION"),
      deedId: z.string().min(1).nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("INITIATE_BUYOUT"),
      targetPlayerId: z.string().min(1),
      deedId: z.string().min(1),
    })
    .strict(),
  z.object({ type: z.literal("SKIP_BUYOUT") }).strict(),
  z
    .object({
      type: z.literal("RESPOND_BUYOUT"),
      decision: z.enum(["ACCEPT", "DEFEND"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("TRADE_INDEX"),
      deltaShares: z
        .number()
        .int()
        .refine((n) => n !== 0 && Number.isSafeInteger(n), {
          message: "deltaShares must be a non-zero safe integer",
        }),
    })
    .strict(),
  z
    .object({
      type: z.literal("SELL_DEED"),
      deedId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("SUBMIT_SEALED_BID"),
      amount: z
        .number()
        .int()
        .refine((n) => n > 0 && Number.isSafeInteger(n), {
          message: "amount must be a positive safe integer or null",
        })
        .nullable(),
    })
    .strict(),
  z.object({ type: z.literal("DISMISS_REVEAL") }).strict(),
  z
    .object({
      type: z.literal("REQUEST_LOAN"),
      principal: LOAN_PRINCIPAL_SCHEMA,
    })
    .strict(),
  z
    .object({
      type: z.literal("FUND_LOAN"),
      loanRequestId: z.string().min(1),
    })
    .strict(),
  z.object({ type: z.literal("READY_NEXT_ROUND") }).strict(),
  z.object({ type: z.literal("HOST_FORCE_ADVANCE") }).strict(),
]);

export type ClientEvent = z.infer<typeof CLIENT_EVENT_SCHEMA>;

export const ERROR_CODES = [
  "INVALID_EVENT",
  "INVALID_PHASE",
  "NOT_HOST",
  "NOT_ACTIVE_PLAYER",
  "NOT_ENOUGH_PLAYERS",
  "TOO_MANY_PLAYERS",
  "ROOM_NOT_OPEN",
  "PLAYER_NOT_FOUND",
  "INVALID_NAME",
  "DUPLICATE_PLAYER",
  "NO_FOCAL_CARD",
  "NOT_DEED_CARD",
  "NOT_EVENT_CARD",
  "INVALID_EVENT_CHOICE",
  "INVALID_GOAL_CHOICE",
  "ALREADY_INSPECTED",
  "DEED_ALREADY_GEM",
  "INSUFFICIENT_FUNDS",
  "INSUFFICIENT_SHARES",
  "ALREADY_TRADED_INDEX",
  "DEED_NOT_OWNED",
  "SELLER_CANNOT_BID",
  "ALREADY_SUBMITTED_BID",
  "INVALID_BID_AMOUNT",
  "AUCTION_EXPIRED",
  "BUYOUT_EXPIRED",
  "NOT_BUYOUT_TARGET",
  "INVALID_BUYOUT_TARGET",
  "LOAN_CAP_REACHED",
  "LOAN_EXCEEDS_FINAL_ROUND",
  "LOAN_REQUEST_OPEN",
  "LOAN_REQUEST_NOT_FOUND",
  "CANNOT_FUND_OWN_LOAN",
  "INVALID_TRADE_AMOUNT",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface TableLogEntry {
  readonly id: number;
  readonly round: number;
  readonly category: TableLogCategory;
  readonly text: string;
}

export interface ActiveLoanView {
  readonly id: string;
  readonly borrowerId: string;
  readonly lenderId: string;
  readonly principal: LoanPrincipal;
  readonly totalDue: number;
  readonly createdRound: number;
  readonly dueRound: number;
  readonly status: "ACTIVE" | "REPAID" | "DEFAULTED";
  readonly repaidAmount: number;
}

export interface OpenLoanRequestView {
  readonly id: string;
  readonly borrowerId: string;
  readonly principal: LoanPrincipal;
  readonly totalDue: number;
  readonly requestedRound: number;
  readonly dueRound: number;
}

export interface ActiveAuctionView {
  readonly deed: DeedInstance;
  readonly sellerPlayerId: string;
  readonly minBid: number;
  readonly endsAtMs: number;
  /** IDs of eligible rivals who have locked in a bid or pass. Never exposes amounts until REVEAL. */
  readonly lockedPlayerIds: readonly string[];
}

export interface ActiveBuyoutView {
  readonly attackerId: string;
  readonly targetPlayerId: string;
  readonly deed: DeedInstance;
  readonly offerPrice: number;
  readonly defenseCost: number;
  readonly endsAtMs: number;
}

export interface RevealEntry {
  readonly label: string;
  readonly value: string;
  readonly tone?: "positive" | "negative" | "neutral";
}

export interface RevealSummary {
  readonly kind: "AUCTION" | "EVENT" | "BUYOUT";
  readonly headline: string;
  readonly summary: string;
  readonly entries: readonly RevealEntry[];
  readonly endsAtMs: number;
}

export interface RevealConditionView {
  readonly deedName: string;
  readonly condition: DeedCondition;
}

export interface ForcedDeedSaleEntry {
  readonly instanceId: string;
  readonly name: string;
  readonly proceeds: number;
}

export interface RoundSlipPlayerEntry {
  readonly playerId: string;
  readonly salary: number;
  readonly rentalPayout: number;
  readonly businessPayout: number;
  readonly conditionAdjustment: number;
  readonly neighborhoodBonus: number;
  readonly indexDividend: number;
  readonly frozenDeedNames: readonly string[];
  readonly livingCost: number;
  readonly loansPaid: number;
  readonly loansReceived: number;
  readonly sharesLiquidated: number;
  readonly shareLiquidationProceeds: number;
  readonly deedsForceSold: readonly ForcedDeedSaleEntry[];
  readonly defaultPenaltyApplied: number;
  readonly netCashDelta: number;
  readonly endingCash: number;
}

export interface RoundSlipSummary {
  readonly round: number;
  readonly economy: EconomyState;
  readonly indexPrice: number;
  readonly indexDividend: number;
}

export interface PublicPlayerView {
  readonly id: string;
  readonly name: string;
  /** Public liquidity bracket; exact cash is never exposed to rivals prior to FINISHED. */
  readonly cashTier: CashTier;
  readonly deeds: readonly DeedInstance[];
  readonly frozenDeedIds: readonly string[];
  readonly indexShares: number;
  readonly activeLoans: readonly ActiveLoanView[];
  readonly loansCollectedCount: number;
  readonly auctionsWonCount: number;
  readonly defaultPenalties: number;
  readonly connected: boolean;
  readonly ready: boolean;
  /** Revealed only when phase === "FINISHED", otherwise null. */
  readonly secretGoalId: SecretGoalId | null;
}

export interface PlayerStanding {
  readonly playerId: string;
  readonly name: string;
  readonly rank: number;
  readonly isWinner: boolean;
  readonly baseNetWorth: number;
  readonly secretGoalId: SecretGoalId;
  readonly secretGoalAchieved: boolean;
  readonly secretGoalBonus: number;
  readonly finalNetWorth: number;
  readonly cash: number;
  readonly deedsOwned: number;
  readonly indexShares: number;
  readonly defaultPenalties: number;
}

export interface RoomSnapshot {
  readonly protocolVersion: number;
  readonly code: string;
  readonly phase: GamePhase;
  readonly round: number;
  readonly maxRounds: number;
  readonly economy: EconomyState;
  readonly nextEconomyForecast: EconomyState | null;
  readonly indexPrice: number;
  readonly indexDividend: number;
  readonly hostPlayerId: string;
  readonly activePlayerId: string | null;
  readonly publicFocalSummary: string | null;
  readonly publicEventCard: EventCardInstance | null;
  readonly activeAuction: ActiveAuctionView | null;
  readonly activeBuyout: ActiveBuyoutView | null;
  readonly lastReveal: RevealSummary | null;
  readonly openLoanRequest: OpenLoanRequestView | null;
  readonly lastRoundSlip: RoundSlipSummary | null;
  readonly recentLog: readonly TableLogEntry[];
  readonly deckRemaining: number;
  readonly discardCount: number;
  readonly hasTradedIndexThisTurn: boolean;
  readonly players: readonly PublicPlayerView[];
  readonly standings: readonly PlayerStanding[] | null;
  readonly winnerIds: readonly string[] | null;
  readonly myPlayerId: string | null;
  readonly myCash: number;
  readonly myNetWorth: number;
  readonly myOfferedGoals: readonly SecretGoalDefinition[] | null;
  readonly mySecretGoal: SecretGoalDefinition | null;
  readonly myPrivateDeed: DeedInstance | null;
  readonly myInspectedCondition: DeedCondition | null;
  readonly myDeedConditions: Readonly<Record<string, DeedCondition>>;
  readonly myRoundSlip: RoundSlipPlayerEntry | null;
  readonly myRevealCondition: RevealConditionView | null;
  readonly myAuctionSubmission: {
    readonly submitted: true;
    readonly amount: number | null;
  } | null;
}

export const CREATE_ROOM_REQUEST_SCHEMA = z
  .object({
    displayName: z.string().trim().min(1).max(24),
  })
  .strict();

export const JOIN_ROOM_REQUEST_SCHEMA = z
  .object({
    displayName: z.string().trim().min(1).max(24),
  })
  .strict();

export type CreateRoomRequest = z.infer<typeof CREATE_ROOM_REQUEST_SCHEMA>;
export type JoinRoomRequest = z.infer<typeof JOIN_ROOM_REQUEST_SCHEMA>;

export interface RoomJoinResponse {
  readonly code: string;
  readonly playerId: string;
  readonly seatToken: string;
}

export type ServerMessage =
  | { readonly type: "SNAPSHOT"; readonly snapshot: RoomSnapshot }
  | {
      readonly type: "ERROR";
      readonly code: ErrorCode;
      readonly message: string;
    }
  | { readonly type: "PONG"; readonly serverNowMs: number };

export function parseClientEvent(
  input: unknown,
): { ok: true; event: ClientEvent } | { ok: false; message: string } {
  const result = CLIENT_EVENT_SCHEMA.safeParse(input);
  if (!result.success) {
    return {
      ok: false,
      message:
        result.error.issues.map((issue) => issue.message).join("; ") ||
        "Invalid client event",
    };
  }
  return { ok: true, event: result.data };
}
