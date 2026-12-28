import type {
  ErrorCode,
  GamePhase,
  OpenLoanRequestView,
  RoundSlipSummary,
  TableLogEntry,
} from "@interests/v2-protocol";
import type {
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
  startingBid: number;
  currentBid: number | null;
  highBidderId: string | null;
  nextBid: number;
  endsAtMs: number;
  bidCount: number;
}

export interface BuyoutState {
  attackerId: string;
  targetPlayerId: string;
  deed: DeedInstance;
  offerPrice: number;
  defenseCost: number;
  endsAtMs: number;
}

export interface PlayerState {
  id: string;
  name: string;
  cash: number;
  deeds: DeedInstance[];
  indexShares: number;
  secretGoalId: SecretGoalId | null;
  loansCollectedCount: number;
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
  hasTradedIndexThisTurn: boolean;
  activeAuction: AuctionState | null;
  activeBuyout: BuyoutState | null;
  openLoanRequest: OpenLoanRequestView | null;
  loans: LoanRecord[];
  lastRoundSlip: RoundSlipSummary | null;
  recentLog: TableLogEntry[];
  turnEndsAtMs: number | null;
  roundSlipEndsAtMs: number | null;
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
