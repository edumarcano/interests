import type {
  DeedInstance,
  EconomyState,
  LoanPrincipal,
  SecretGoalDefinition,
  SecretGoalId,
  TableCard,
} from "@interests/v2-rules";
import { FLASH_DIP_MAX_SHARES } from "@interests/v2-rules";
import { z } from "zod";

export const PROTOCOL_VERSION = 2;

export const GAME_PHASES = [
  "LOBBY",
  "TURN",
  "AUCTION",
  "BUYOUT",
  "ROUND_SLIP",
  "FINISHED",
] as const;
export type GamePhase = (typeof GAME_PHASES)[number];

export const ECONOMY_STATE_SCHEMA = z.enum(["BOOM", "STEADY", "CRUNCH"]);
export const DEED_KIND_SCHEMA = z.enum(["RENTAL", "BUSINESS"]);
export const NEIGHBORHOOD_SCHEMA = z.enum(["DOWNTOWN", "HARBOR", "MIDTOWN"]);
export const EVENT_CARD_ID_SCHEMA = z.enum([
  "evt-roof-repair",
  "evt-street-fair",
  "evt-tax-refund",
  "evt-market-rally",
  "evt-debt-free",
  "evt-flash-dip",
  "evt-district-grant",
  "evt-buyout-offer",
]);
export const LOAN_PRINCIPAL_SCHEMA = z.union([
  z.literal(15_000),
  z.literal(25_000),
  z.literal(40_000),
]);
export const SECRET_GOAL_ID_SCHEMA = z.enum([
  "landlord",
  "builder",
  "index-investor",
  "banker",
  "cash-cushion",
  "balanced-portfolio",
]);

export const CLIENT_EVENT_SCHEMA = z.discriminatedUnion("type", [
  z.object({ type: z.literal("START_MATCH") }).strict(),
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
  z.object({ type: z.literal("PLACE_BID") }).strict(),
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
  "INSUFFICIENT_FUNDS",
  "INSUFFICIENT_SHARES",
  "ALREADY_TRADED_INDEX",
  "DEED_NOT_OWNED",
  "SELLER_CANNOT_BID",
  "ALREADY_HIGH_BIDDER",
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
  readonly startingBid: number;
  readonly currentBid: number | null;
  readonly highBidderId: string | null;
  readonly nextBid: number;
  readonly endsAtMs: number;
  readonly bidCount: number;
}

export interface ActiveBuyoutView {
  readonly attackerId: string;
  readonly targetPlayerId: string;
  readonly deed: DeedInstance;
  readonly offerPrice: number;
  readonly defenseCost: number;
  readonly endsAtMs: number;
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
  readonly neighborhoodBonus: number;
  readonly indexDividend: number;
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
  readonly entries: readonly RoundSlipPlayerEntry[];
}

export interface PublicPlayerView {
  readonly id: string;
  readonly name: string;
  readonly cash: number;
  readonly deeds: readonly DeedInstance[];
  readonly indexShares: number;
  readonly activeLoans: readonly ActiveLoanView[];
  readonly loansCollectedCount: number;
  readonly defaultPenalties: number;
  readonly connected: boolean;
  readonly ready: boolean;
  readonly netWorth: number;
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
  readonly focalCard: TableCard | null;
  readonly activeAuction: ActiveAuctionView | null;
  readonly activeBuyout: ActiveBuyoutView | null;
  readonly openLoanRequest: OpenLoanRequestView | null;
  readonly lastRoundSlip: RoundSlipSummary | null;
  readonly recentLog: readonly TableLogEntry[];
  readonly turnEndsAtMs: number | null;
  readonly roundSlipEndsAtMs: number | null;
  readonly deckRemaining: number;
  readonly discardCount: number;
  readonly hasTradedIndexThisTurn: boolean;
  readonly players: readonly PublicPlayerView[];
  readonly standings: readonly PlayerStanding[] | null;
  readonly winnerIds: readonly string[] | null;
  readonly myPlayerId: string | null;
  readonly mySecretGoal: SecretGoalDefinition | null;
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
