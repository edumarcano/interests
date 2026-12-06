import type {
  AssetId,
  BusinessCapitalTerms,
  JointPropertyQuote,
  JointPropertyTerms,
  PlayerId,
  PropertyAcquisitionQuote,
  PropertyAcquisitionTerms,
  RecurringAcquisitionQuote,
  SharedRecurringAcquisitionTerms,
  TransactionId,
} from "@interests/shared";

import type { JournalEntry } from "../finance/journal";
import type { OwnershipPpm } from "../finance/ownership";
import type { GameState } from "../model/gameState";
import type { SealedAuction } from "./sealedAuction";

export interface BusinessCapitalTransaction {
  readonly id: TransactionId;
  readonly kind: "business-capital";
  readonly assetId: AssetId;
  readonly initiatorPlayerId: PlayerId;
  readonly createdQuarter: number;
  readonly terms: BusinessCapitalTerms;
  readonly termsRevision: number;
  readonly confirmedPlayerIds: readonly PlayerId[];
  readonly loanOffers?: readonly BusinessLoanOffer[];
  readonly selectedLoans?: readonly {
    readonly slot: number;
    readonly lenderPlayerId: PlayerId;
  }[];
  readonly equityOffers?: readonly BusinessEquityOffer[];
  readonly selectedEquity?: readonly {
    readonly slot: number;
    readonly investorPlayerId: PlayerId;
  }[];
}

export interface BusinessEquityOffer {
  readonly investorPlayerId: PlayerId;
  readonly slot: number;
  readonly postMoneyOwnershipPpm: number;
}

export interface BusinessLoanOffer {
  readonly lenderPlayerId: PlayerId;
  readonly slot: number;
  readonly annualRateBps: number;
  readonly termQuarters: number;
}

export interface JointPropertyTransaction {
  readonly id: TransactionId;
  readonly kind: "joint-property";
  readonly assetId: AssetId;
  readonly initiatorPlayerId: PlayerId;
  readonly createdQuarter: number;
  readonly termsRevision: number;
  readonly terms: JointPropertyTerms;
  readonly quote: JointPropertyQuote;
  readonly ownershipByPlayerPpm: Readonly<Record<PlayerId, OwnershipPpm>>;
  readonly confirmedPlayerIds: readonly PlayerId[];
}

export interface PropertyAcquisitionTransaction {
  readonly id: TransactionId;
  readonly kind: "property-acquisition";
  readonly leadPlayerId: PlayerId;
  readonly createdQuarter: number;
  readonly termsRevision: number;
  readonly terms: PropertyAcquisitionTerms;
  readonly quote: PropertyAcquisitionQuote;
  readonly confirmedPlayerIds: readonly PlayerId[];
}

export interface SharedRecurringAcquisitionTransaction {
  readonly id: TransactionId;
  readonly kind: "shared-recurring-acquisition";
  readonly leadPlayerId: PlayerId;
  readonly createdQuarter: number;
  readonly termsRevision: number;
  readonly terms: SharedRecurringAcquisitionTerms;
  readonly quote: RecurringAcquisitionQuote;
  readonly confirmedPlayerIds: readonly PlayerId[];
}

export type ActiveTransaction =
  | SharedRecurringAcquisitionTransaction
  | PropertyAcquisitionTransaction
  | JointPropertyTransaction
  | BusinessCapitalTransaction
  | BusinessAuctionTransaction;

export interface BusinessAuctionTransaction extends SealedAuction {
  readonly id: TransactionId;
  readonly kind: "business-auction";
  readonly assetId: AssetId;
  readonly sellerPlayerId: PlayerId;
  readonly createdQuarter: number;
  readonly ownershipPpm: number;
}

export type TransactionErrorCode =
  | "AUCTION_SEAT_INELIGIBLE"
  | "AUCTION_ALREADY_RESPONDED"
  | "AUCTION_BID_TOO_LOW"
  | "INVALID_PROPERTY_TERMS"
  | "PROPERTY_QUOTE_CHANGED"
  | "PROPERTY_OWNER_REQUIRED"
  | "PROPERTY_CONFIRMATIONS_REQUIRED"
  | "PROPERTY_ALREADY_CONFIRMED"
  | "PROPERTY_NOT_CONFIRMED"
  | "INVALID_CAPITAL_CONSIDERATION"
  | "CAPITAL_PARTICIPANT_REQUIRED"
  | "TRANSACTION_PARTICIPANT_REQUIRED"
  | "CAPITAL_CONFIRMATIONS_REQUIRED"
  | "CAPITAL_ALREADY_CONFIRMED"
  | "CAPITAL_NOT_CONFIRMED"
  | "INVALID_TRANSACTION_KIND"
  | "INVALID_EXPANSION"
  | "EXPANSION_CAP_EXCEEDED"
  | "COUNTER_EXHAUSTED"
  | "JOURNAL_ID_EXHAUSTED"
  | "INVALID_QUARTER"
  | "WRONG_PHASE"
  | "WRONG_ROUND_STAGE"
  | "NOT_ACTIVE_SPOTLIGHT"
  | "ACTIVE_TRANSACTION_EXISTS"
  | "NO_ACTIVE_TRANSACTION"
  | "TRANSACTION_ID_MISMATCH"
  | "UNKNOWN_PLAYER"
  | "SAME_PARTY"
  | "UNKNOWN_ASSET"
  | "UNSUPPORTED_ASSET"
  | "ENCUMBERED_ASSET"
  | "SELLER_NOT_SOLE_OWNER"
  | "INVALID_PRICE"
  | "INSUFFICIENT_AVAILABLE_CASH"
  | "INSUFFICIENT_FUNDS"
  | "DESTINATION_OVERFLOW"
  | "INVALID_RESERVATION"
  | "TRANSACTION_ID_EXHAUSTED"
  | "INVALID_FINANCING_REQUEST"
  | "NO_FINANCING_REQUEST"
  | "OFFER_ALREADY_EXISTS"
  | "INVALID_RATE"
  | "INVALID_TERM"
  | "UNSUPPORTED_TERMS"
  | "NO_OFFER"
  | "UNAUTHORIZED_BUYER"
  | "OFFER_ALREADY_ACCEPTED"
  | "STALE_TERMS_REVISION"
  | "FINANCING_NOT_READY"
  | "LOAN_ID_EXHAUSTED"
  | "JOURNAL_ID_EXHAUSTED";

export type TransactionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly journalEntries: readonly JournalEntry[];
      readonly transactionId?: TransactionId;
    }
  | {
      readonly ok: false;
      readonly state: GameState;
      readonly code: TransactionErrorCode;
      readonly journalEntries: readonly [];
    };
