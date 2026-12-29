import type {
  ErrorCode,
  GamePhase,
  OpenLoanRequestView,
  RevealSummary,
  RoundSlipPlayerEntry,
  RoundSlipSummary,
  TableLogEntry,
} from "@interests/v2-protocol";
import type {
  DeedCondition,
  DeedInstance,
  EconomyState,
  LoanPrincipal,
  SecretGoalId,
  TableCard,
} from "@interests/v2-rules";

export interface LoanRecord {
  id: string;
  borrowerId: string;
  lenderId: string;
  principal: LoanPrincipal;
  totalDue: number;
  createdRound: number;
  dueRound: number;
  status: "ACTIVE" | "REPAID" | "DEFAULTED";
  repaidAmount: number;
}

export interface AuctionState {
  deed: DeedInstance;
  sellerPlayerId: string;
  minBid: number;
  endsAtMs: number;
  /** Map of rival playerId -> sealed bid amount (whole $1k) or null (Pass). */
  submissions: Record<string, number | null>;
}

export interface BuyoutState {
  attackerId: string;
  targetPlayerId: string;
  deed: DeedInstance;
  offerPrice: number;
  defenseCost: number;
  endsAtMs: number;
}

export interface StoredRoundSlip extends RoundSlipSummary {
  entries: RoundSlipPlayerEntry[];
}

export interface PlayerState {
  id: string;
  name: string;
  cash: number;
  deeds: DeedInstance[];
  frozenDeedIds: string[];
  indexShares: number;
  offeredGoals: SecretGoalId[] | null;
  secretGoalId: SecretGoalId | null;
  loansCollectedCount: number;
  auctionsWonCount: number;
  defaultPenalties: number;
  connected: boolean;
  ready: boolean;
}

export interface GameState {
  code: string;
  phase: GamePhase;
  round: number;
  maxRounds: number;
  economySchedule: EconomyState[];
  hostPlayerId: string;
  players: PlayerState[];
  turnIndex: number;
  activePlayerId: string | null;
  drawPile: TableCard[];
  discardPile: TableCard[];
  focalCard: TableCard | null;
  focalDeedCondition: DeedCondition | null;
  focalDeedInspected: boolean;
  /** Hidden conditions for assets currently owned by players (keyed by instanceId). */
  deedConditions: Record<string, DeedCondition>;
  hasTradedIndexThisTurn: boolean;
  activeAuction: AuctionState | null;
  activeBuyout: BuyoutState | null;
  lastReveal: RevealSummary | null;
  /** Internal only: tracks the winner and deed of an Auction Sold reveal so projection reveals condition privately. */
  lastRevealWinnerDeed: {
    winnerPlayerId: string;
    deedId: string;
    deedName: string;
  } | null;
  openLoanRequest: OpenLoanRequestView | null;
  loans: LoanRecord[];
  lastRoundSlip: StoredRoundSlip | null;
  recentLog: TableLogEntry[];
  rngState: number;
  nextEntityId: number;
  revision: number;
}

export interface EngineError {
  readonly code: ErrorCode;
  readonly message: string;
}

export type EngineResult =
  | { readonly ok: true; readonly state: GameState }
  | {
      readonly ok: false;
      readonly state: GameState;
      readonly error: EngineError;
    };
