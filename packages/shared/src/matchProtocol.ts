import type {
  AssetId,
  CommandId,
  MatchId,
  PlayerId,
  RoomMemberId,
  TransactionId,
} from "./primitives/ids.js";

export interface MarketLoanQuoteView {
  readonly borrowerName: string;
  readonly principalCents: number;
  readonly annualRateBps: number;
  readonly termQuarters: number;
  readonly firstDueQuarter: number;
  readonly scheduledQuarterlyPaymentCents: number;
  readonly onTimeTotalInterestCents: number;
  readonly repaymentRisk: "full-budget" | "tight-budget";
  readonly canFund: boolean;
  readonly unavailableReason:
    | "borrower-funded"
    | "insufficient-cash"
    | "transaction-active"
    | null;
}

export type StandingFinaleOfferView =
  | {
      readonly kind: "financing";
      readonly opportunityId: string;
      readonly quote: MarketLoanQuoteView;
    }
  | {
      readonly kind: "landmark";
      readonly name: string;
      readonly opportunityId: string;
      readonly quotes: readonly RecurringAcquisitionQuote[];
    };

export interface ChooseObjectiveCommandPayload {
  readonly type: "CHOOSE_OBJECTIVE";
  readonly objectiveId: string;
}

export interface BeginRoundCommandPayload {
  readonly type: "BEGIN_ROUND";
}

export interface PassSpotlightCommandPayload {
  readonly type: "PASS_SPOTLIGHT";
}

export interface InvestigateOpportunityCommandPayload {
  readonly type: "INVESTIGATE_OPPORTUNITY";
  readonly opportunityId: string;
}

export interface ConfirmTransactionCommand {
  readonly type: "CONFIRM_TRANSACTION";
  readonly transactionId: string;
  readonly expectedTermsRevision: number;
}
export interface WithdrawTransactionCommand {
  readonly type: "WITHDRAW_TRANSACTION";
  readonly transactionId: string;
  readonly expectedTermsRevision: number;
}
export interface CloseTransactionCommand {
  readonly type: "CLOSE_TRANSACTION";
  readonly transactionId: string;
  readonly expectedTermsRevision: number;
}
/** Revision is required for consent deals and ignored for a sealed business auction. */
export interface CancelTransactionCommand {
  readonly type: "CANCEL_TRANSACTION";
  readonly transactionId: string;
  readonly expectedTermsRevision?: number;
}
export type ConsentTransactionCommand =
  | ConfirmTransactionCommand
  | WithdrawTransactionCommand
  | CloseTransactionCommand
  | CancelTransactionCommand;

export interface PublicMarketTradeLeg {
  readonly instrumentId: string;
  readonly buyCents: number;
  readonly sellCents: number;
}
export interface TradePublicMarketsCommandPayload {
  readonly type: "TRADE_PUBLIC_MARKETS";
  readonly trades: readonly PublicMarketTradeLeg[];
}
export interface PublicMarketTradePreview {
  readonly revision: number;
  readonly feeRateBps: number;
  readonly trades: readonly {
    readonly instrumentId: string;
    readonly buyCents: number;
    readonly sellCents: number;
    readonly feeCents: number;
    readonly removedBasisCents: number;
    readonly realizedGainCents: number;
    readonly resultingValueCents: number;
    readonly resultingBasisCents: number;
  }[];
  readonly totalFeesCents: number;
  readonly cashImpactCents: number;
  readonly resultingCashCents: number;
}

export interface AcceptCareerOfferCommandPayload {
  readonly type: "ACCEPT_CAREER_OFFER";
  readonly offerId: string;
}
export interface ResignLaborCommandPayload {
  readonly type: "RESIGN_LABOR";
}
/** Explicit owner-only request. Eligibility, target objective and effects remain engine-owned. */
export interface PursueFinaleCommandPayload {
  readonly type: "PURSUE_FINALE";
  readonly action:
    | ResignLaborCommandPayload
    | AcceptCareerOfferCommandPayload
    | TradePublicMarketsCommandPayload
    | ExpandBusinessCommandPayload
    | AcquireRecurringCommand
    | SellRecurringBusinessCommand
    | FundRecurringLoanCommand
    | CloseTransactionCommand
    | BuyPropertyCommand
    | SellPropertyCommand
    | { readonly type: "CONFIRM_INDEPENDENCE" };
}
export interface BuyPropertyCommand {
  readonly type: "BUY_PROPERTY";
  readonly catalogueId: string;
  readonly principalCents: number;
  readonly rateKind: "fixed" | "variable";
}
export interface SellPropertyCommand {
  readonly type: "SELL_PROPERTY";
  readonly assetId: string;
}
export interface CareerOfferView {
  readonly id: string;
  readonly name: string;
  readonly role: "professional" | "executive";
  readonly annualCompensationCents: number;
  readonly raiseBps: number;
  readonly transitionCostCents: number;
  readonly ownershipCostCents: number;
  readonly ownershipPurchaseFeeCents: number;
  readonly totalCashRequiredCents: number;
  readonly ownershipPosition: null | {
    readonly annualRevenueCents: number;
    readonly annualOperatingProfitCents: number;
    readonly enterpriseValueCents: number;
    readonly companyCashCents: number;
    readonly debtPrincipalCents: number;
    readonly ownershipPpm: number;
  };
  readonly affordable: boolean;
  /** One-time ownership grant already used; offer is valid only as the Executive Owner finale. */
  readonly finaleOnly?: boolean;
  readonly tradeoff: string;
}

export type PropertyCommand =
  | BuyPropertyCommand
  | SellPropertyCommand
  | {
      readonly type: "RENOVATE_PROPERTY";
      readonly assetId: string;
    }
  | {
      readonly type: "REFINANCE_PROPERTY";
      readonly assetId: string;
      readonly rateKind: "fixed" | "variable";
    }
  | {
      readonly type: "FUND_PROPERTY_RESERVE";
      readonly assetId: string;
      readonly amountCents: number;
    };
export interface PropertyBankQuoteView {
  readonly termQuarters: number;
  readonly creditGrade: string;
  readonly creditEnvironment: string;
  readonly maximumLtvBps: number;
  readonly minimumDscrBps: number;
  readonly principalCents: number;
  readonly rateKind: "fixed" | "variable";
  readonly annualRateBps: number;
  readonly quarterlyPaymentCents: number;
  readonly feeCents: number;
  readonly assetReserveCents: number;
  readonly personalReserveCents: number;
  readonly cashRequiredCents: number;
  readonly canClose: boolean;
}
export interface PropertyOfferView {
  readonly catalogueId: string;
  readonly name: string;
  readonly askingPriceCents: number;
  readonly scheduledQuarterlyRentCents: number;
  readonly occupancyBps: number;
  readonly operatingExpenseRatioBps: number;
  readonly quotes: readonly PropertyBankQuoteView[];
}
export interface PropertyManagementView {
  readonly assetId: string;
  readonly displayName: string;
  readonly cashCents: number;
  readonly reserveTargetCents: number;
  readonly payoffCents: number;
  readonly saleFeeCents: number;
  readonly netSaleProceedsCents: number;
  readonly canSell: boolean;
  readonly renovationCostCents: number;
  readonly canRenovate: boolean;
  readonly renovated: boolean;
  readonly refinancingQuotes: readonly PropertyBankQuoteView[];
}

export interface ExpandBusinessCommandPayload {
  readonly type: "EXPAND_BUSINESS";
  readonly assetId: string;
  readonly investmentCents: number;
  readonly ownerContributionCents?: number;
}

export type BusinessCapitalTerms =
  | { readonly kind: "company-expansion"; readonly investmentCents: number }
  | {
      readonly kind: "request-equity";
      readonly requests: readonly BusinessEquityRequest[];
    }
  | {
      readonly kind: "secondary-stake-sale";
      readonly sellerPlayerId: string;
      readonly buyerPlayerId: string;
      readonly ownershipPpm: number;
      readonly priceCents: number;
      readonly loanRequests?: readonly BusinessLoanRequest[];
    }
  | {
      readonly kind: "primary-issuance";
      readonly contributions: readonly {
        readonly playerId: string;
        readonly amountCents: number;
        readonly postMoneyOwnershipPpm: number;
      }[];
    };

export type BusinessCapitalCommand =
  | {
      readonly type: "OPEN_BUSINESS_CAPITAL";
      readonly assetId: string;
      readonly terms: BusinessCapitalTerms;
    }
  | {
      readonly type: "REVISE_BUSINESS_CAPITAL";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly terms: BusinessCapitalTerms;
    }
  | {
      readonly type: "OFFER_BUSINESS_LOAN";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly slot: number;
      readonly annualRateBps: number;
      readonly termQuarters: number;
    }
  | {
      readonly type: "WITHDRAW_BUSINESS_LOAN" | "SELECT_BUSINESS_LOAN";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly slot: number;
      readonly lenderPlayerId: string;
    }
  | {
      readonly type: "OFFER_BUSINESS_EQUITY";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly slot: number;
      readonly postMoneyOwnershipPpm: number;
    }
  | {
      readonly type: "SELECT_BUSINESS_EQUITY" | "WITHDRAW_BUSINESS_EQUITY";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly slot: number;
      readonly investorPlayerId: string;
    };

export interface BusinessEquityRequest {
  readonly amountCents: number;
  readonly invitedInvestorId?: string;
}

export interface BusinessEquityOfferView {
  readonly investorPlayerId: string;
  readonly slot: number;
  readonly postMoneyOwnershipPpm: number;
  readonly selected: boolean;
}

export type BusinessAuctionCommand =
  | {
      readonly type: "OPEN_BUSINESS_AUCTION";
      readonly assetId: string;
      readonly ownershipPpm: number;
      readonly minimumBidCents: number;
    }
  | {
      readonly type: "RESPOND_BUSINESS_AUCTION";
      readonly transactionId: string;
      readonly bidCents: number | null;
    };

export interface BusinessLoanRequest {
  readonly principalCents: number;
  readonly invitedLenderId?: string;
}

export interface BusinessLoanOfferView {
  readonly lenderPlayerId: string;
  readonly slot: number;
  readonly annualRateBps: number;
  readonly termQuarters: number;
  readonly selected: boolean;
}

export type JointPropertyTerms =
  | { readonly kind: "sale" }
  | { readonly kind: "refinance"; readonly rateKind: "fixed" | "variable" }
  | { readonly kind: "renovation" };
export type JointPropertyQuote =
  | {
      readonly kind: "sale";
      readonly salePriceCents: number;
      readonly feeCents: number;
      readonly payoffCents: number;
      readonly netProceedsCents: number;
      readonly proceedsByPlayer: Readonly<Record<string, number>>;
    }
  | {
      readonly kind: "refinance";
      readonly payerPlayerId: string;
      readonly cashRequiredCents: number;
      readonly feeCents: number;
      readonly principalCents: number;
      readonly rateKind: "fixed" | "variable";
      readonly annualRateBps: number;
      readonly quarterlyPaymentCents: number;
      readonly assetReserveCents: number;
      readonly firstDueQuarter: number;
      readonly termQuarters: number;
    }
  | {
      readonly kind: "renovation";
      readonly payerPlayerId: string;
      readonly cashRequiredCents: number;
      readonly effectiveQuarter: number;
      readonly rentIncreaseBps: number;
      readonly occupancyIncreaseBps: number;
      readonly valueIncreaseCents: number;
    };
export type JointPropertyCommand =
  | {
      readonly type: "OPEN_JOINT_PROPERTY";
      readonly assetId: string;
      readonly terms: JointPropertyTerms;
    }
  | {
      readonly type: "REVISE_JOINT_PROPERTY";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly terms: JointPropertyTerms;
    };
export interface JointPropertyView {
  readonly id: string;
  readonly assetId: string;
  readonly initiatorPlayerId: string;
  readonly termsRevision: number;
  readonly terms: JointPropertyTerms;
  readonly quote: JointPropertyQuote;
  readonly ownershipByPlayerPpm: Readonly<Record<string, number>>;
  readonly participantIds: readonly string[];
  readonly confirmedPlayerIds: readonly string[];
  readonly yourCashRequiredCents: number;
}

export interface PropertyAcquisitionTerms {
  readonly catalogueId: string;
  readonly principalCents: number;
  readonly rateKind: "fixed" | "variable";
  readonly buyers: readonly {
    readonly playerId: string;
    readonly cashContributionCents: number;
    readonly ownershipPpm: number;
  }[];
}
export interface PropertyAcquisitionQuote {
  readonly askingPriceCents: number;
  readonly feeCents: number;
  readonly cashRequiredCents: number;
  readonly principalCents: number;
  readonly rateKind: "fixed" | "variable";
  readonly annualRateBps: number;
  readonly quarterlyPaymentCents: number;
  readonly assetReserveCents: number;
  readonly firstDueQuarter: number;
  readonly termQuarters: number;
}
export type PropertyAcquisitionCommand =
  | {
      readonly type: "OPEN_PROPERTY_ACQUISITION";
      readonly terms: PropertyAcquisitionTerms;
    }
  | {
      readonly type: "REVISE_PROPERTY_ACQUISITION";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly terms: PropertyAcquisitionTerms;
    };
export interface PropertyAcquisitionView {
  readonly id: string;
  readonly leadPlayerId: string;
  readonly termsRevision: number;
  readonly terms: PropertyAcquisitionTerms;
  readonly quote: PropertyAcquisitionQuote;
  readonly confirmedPlayerIds: readonly string[];
}

export type RecurringAcquisitionRoute = "cash" | "bank-fixed" | "bank-variable";
export interface RecurringAcquisitionQuote {
  readonly propertyMarketKind?: "residential" | "commercial";
  readonly id: string;
  readonly opportunityId: string;
  readonly kind: "business" | "property";
  readonly route: RecurringAcquisitionRoute;
  readonly askingPriceCents: number;
  readonly purchaseFeeCents: number;
  readonly principalCents: number;
  readonly annualRateBps: number;
  readonly termQuarters: number;
  readonly quarterlyPaymentCents: number;
  readonly assetReserveCents: number;
  readonly personalReserveCents: number;
  readonly cashRequiredCents: number;
  readonly canClose: boolean;
}
export interface AcquireRecurringCommand {
  readonly type: "ACQUIRE_RECURRING_OPPORTUNITY";
  readonly opportunityId: string;
  readonly quoteId: string;
}
interface SharedRecurringAcquisitionCommon {
  readonly opportunityId: string;
  readonly leadCashCents: number;
  readonly partnerPlayerId: string;
}
export interface RecurringPlayerLoanTerms {
  readonly annualRateBps: number;
  readonly termQuarters: number;
}
export type SharedRecurringAcquisitionTerms = SharedRecurringAcquisitionCommon &
  (
    | {
        readonly route: RecurringAcquisitionRoute;
        readonly partnerOwnershipPpm: number;
        readonly playerLoan?: never;
      }
    | {
        readonly route: RecurringAcquisitionRoute;
        readonly playerLoan: RecurringPlayerLoanTerms;
        readonly partnerOwnershipPpm?: never;
      }
  );
export type SharedRecurringAcquisitionCommand =
  | {
      readonly type: "OPEN_SHARED_RECURRING_ACQUISITION";
      readonly terms: SharedRecurringAcquisitionTerms;
    }
  | {
      readonly type: "REVISE_SHARED_RECURRING_ACQUISITION";
      readonly transactionId: string;
      readonly expectedTermsRevision: number;
      readonly terms: SharedRecurringAcquisitionTerms;
    };
export interface SharedRecurringAcquisitionView {
  readonly id: string;
  readonly leadPlayerId: PlayerId;
  readonly name: string;
  readonly termsRevision: number;
  readonly terms: SharedRecurringAcquisitionTerms;
  readonly quote: Omit<
    RecurringAcquisitionQuote,
    "id" | "personalReserveCents" | "canClose"
  >;
  readonly confirmedPlayerIds: readonly PlayerId[];
  readonly playerLoanPayments?: readonly number[];
}
export interface FundRecurringLoanCommand {
  readonly type: "FUND_RECURRING_LOAN";
  readonly opportunityId: string;
}
export interface SetFocusCommandPayload {
  readonly type: "SET_FOCUS";
  readonly focus:
    | "general"
    | "business"
    | "property"
    | "career"
    | "markets"
    | "financing";
}
export type RecurringOpportunityFacts =
  | {
      readonly kind: "business";
      readonly annualRevenueCents: number;
      readonly annualOperatingProfitCents: number;
      readonly enterpriseValueCents: number;
      readonly debtPrincipalCents: number;
    }
  | {
      readonly kind: "property";
      readonly marketValueCents: number;
      readonly scheduledQuarterlyRentCents: number;
      readonly occupancyBps: number;
      readonly operatingExpenseRatioBps: number;
    };

export interface RecurringBusinessExitQuote {
  readonly id: string;
  readonly assetId: string;
  readonly operatingEnterpriseBidCents: number;
  readonly referenceEnterpriseValueCents: number;
  readonly companyCashIncludedCents: number;
  readonly grossConsiderationCents: number;
  readonly saleFeeCents: number;
  readonly bankPayoffCents: number;
  readonly bankInterestPaidCents: number;
  readonly operatingArrearsPaidCents: number;
  readonly workArrearsPaidCents: number;
  readonly sellerNetCents: number;
}
export interface SellRecurringBusinessCommand {
  readonly type: "SELL_RECURRING_BUSINESS";
  readonly opportunityId: string;
  readonly quoteId: string;
}
export interface RecurringOpportunityView {
  readonly businessExitQuote?: RecurringBusinessExitQuote | null;
  readonly id: string;
  readonly templateId: string;
  readonly name: string;
  readonly category:
    | "business"
    | "property"
    | "career"
    | "markets"
    | "financing";
  readonly intensity: "quick" | "standard" | "major";
  readonly summary: string;
  readonly action:
    | "career"
    | "markets"
    | "business-management"
    | "property-management"
    | "npc-business-purchase"
    | "npc-property-purchase"
    | "npc-financing"
    | "npc-business-exit";
  readonly createdQuarter: number;
  readonly status:
    | "available"
    | "expired"
    | "acquired"
    | "funded"
    | "completed";
  readonly acquiredAssetId?: string;
  readonly marketLoanQuote?: MarketLoanQuoteView;
  readonly askingPriceCents: number;
  readonly investigationFeeCents: number;
  readonly investigated: boolean;
  readonly facts?: RecurringOpportunityFacts;
}

export type PlayerCommand =
  | SellRecurringBusinessCommand
  | PropertyAcquisitionCommand
  | PursueFinaleCommandPayload
  | SharedRecurringAcquisitionCommand
  | BusinessAuctionCommand
  | JointPropertyCommand
  | BusinessCapitalCommand
  | PropertyCommand
  | ExpandBusinessCommandPayload
  | SetFocusCommandPayload
  | AcquireRecurringCommand
  | FundRecurringLoanCommand
  | TradePublicMarketsCommandPayload
  | AcceptCareerOfferCommandPayload
  | ResignLaborCommandPayload
  | ChooseObjectiveCommandPayload
  | BeginRoundCommandPayload
  | PassSpotlightCommandPayload
  | InvestigateOpportunityCommandPayload
  | ConsentTransactionCommand;

export interface PlayerCommandEnvelope {
  readonly commandId: CommandId | string;
  readonly expectedRevision: number;
  readonly command: PlayerCommand;
}

export interface MatchPlayerSummaryView {
  readonly playerId: PlayerId;
  readonly roomMemberId: RoomMemberId;
  readonly nickname: string;
  readonly joinOrder: number;
  readonly isHost: boolean;
  readonly hasSelectedObjective: boolean;
  readonly publicPosition?: PublicPlayerPositionView;
}

export const PUBLIC_ECONOMIC_ACTIONS = [
  "property-purchase",
  "property-sale",
  "property-improvement",
  "property-refinancing",
  "business-purchase",
  "business-sale",
  "business-stake-transfer",
  "business-capital-raise",
  "business-expansion",
  "executive-ownership",
  "public-fund-trade",
  "market-loan",
  "work-status",
] as const;

export type PublicEconomicAction = (typeof PUBLIC_ECONOMIC_ACTIONS)[number];

export interface PublicPlayerPositionView {
  readonly liquidity: "tight" | "adequate" | "strong";
  readonly leverage: "low" | "moderate" | "high";
  readonly cashFlow: "surplus" | "break-even" | "deficit" | "unseasoned";
  readonly assets: readonly {
    readonly assetId: AssetId;
    readonly kind: "business" | "property";
    readonly ownershipPpm: number;
    readonly partnerIds: readonly PlayerId[];
  }[];
  readonly latestAction?: {
    readonly kind: PublicEconomicAction;
    readonly quarter: number;
  };
}

export interface MatchProfileView {
  readonly id: string;
  readonly name: string;
  readonly startingCashCents?: number;
}

export interface MatchObjectiveOptionView {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  /** What must be built or held. */
  readonly summary: string;
  /** How the winning finale action is triggered. */
  readonly finaleSummary: string;
}

export interface MatchSelfBusinessAssetView {
  readonly displayName: string;
  /** Capital already committed to an expansion that takes effect at next quarter's settlement; zero when none. */
  readonly pendingExpansionCents: number;
  readonly pendingExpansionEffectiveQuarter: number | null;
  readonly pendingExpansionAnnualProfitCents: number;
  readonly companyCashCents?: number;
  readonly operatingArrearsCents?: number;
  readonly equityValueCents?: number;
  readonly expectedPayoutCents?: number | null;
  readonly payoutQuarter?: number | null;
  readonly incomeTreatment?: "work-and-ownership" | "business-distribution";
  readonly expectedWorkPayCents?: number | null;
  readonly workCompensationArrearsCents?: number;
  readonly annualManagementCostCents?: number;
  readonly id: string;
  readonly kind: "business";
  readonly annualRevenueCents: number;
  readonly annualOperatingProfitCents: number;
  readonly enterpriseValueCents: number;
  readonly debtPrincipalCents: number;
  readonly ownershipPpm: number;
}

export interface MatchSelfLoanView {
  readonly id: string;
  readonly displayName: string;
  readonly kind: string;
  readonly role: "borrower" | "lender" | "company-borrower" | "asset-borrower";
  readonly counterpartyNickname: string;
  readonly originalPrincipalCents: number;
  readonly outstandingPrincipalCents: number;
  readonly annualRateBps: number;
  readonly termQuarters?: number;
  readonly scheduledQuarterlyPaymentCents?: number;
  readonly amountDueCents?: number;
  readonly pastDuePrincipalCents?: number;
  readonly unpaidInterestCents?: number;
  readonly status?: "current" | "in-arrears" | "repaid";
}

export interface SelfCashSummaryView {
  readonly openingCashCents: number;
  readonly closingCashCents: number;
  readonly netCashChangeCents: number;
  readonly workCompensationCents: number;
  readonly cashYieldCents: number;
  readonly publicMarketDividendsCents: number;
  readonly propertyDistributionsCents: number;
  readonly businessDistributionsCents: number;
  readonly loanInterestReceivedCents: number;
  readonly loanPrincipalReceivedCents: number;
  readonly livingExpensesPaidCents: number;
  readonly debtServicePaidCents: number;
  readonly newArrearsCents: number;
  readonly curedArrearsCents: number;
  readonly endingLivingArrearsCents: number;
}

export interface SelfMarketRevaluationLineView {
  readonly instrumentId: string;
  readonly name: string;
  readonly openingValueCents: number;
  readonly returnBps: number;
  readonly revaluationChangeCents: number;
  readonly dividendCents: number;
  readonly closingValueCents: number;
}

/** Only the recipient's own share or pay; rival shares are never projected. */
export interface SelfBusinessSettlementView {
  readonly assetId: string;
  readonly displayName: string;
  readonly yourDistributionCents: number;
  readonly yourWorkPayCents: number;
  readonly yourWorkUnpaidCents: number;
  /** Present only for current or former owners of the company's books. */
  readonly company: {
    readonly operatingDueCents: number;
    readonly operatingPaidCents: number;
    readonly closingOperatingArrearsCents: number;
    readonly retainedFromSurplusCents: number;
    readonly closingCashCents: number;
  } | null;
}

export interface SelfPropertySettlementView {
  readonly assetId: string;
  readonly displayName: string;
  readonly scheduledRentCents: number;
  readonly collectedRentCents: number;
  readonly occupancyBps: number;
  readonly operatingExpensesCents: number;
  readonly debtServicePaidCents: number;
  readonly netCashFlowCents: number;
  readonly valueChangeCents: number;
  readonly endingValueCents: number;
  readonly yourDistributionCents: number;
}

export interface SelfSettlementView {
  readonly cashSummary: SelfCashSummaryView;
  readonly marketRevaluation: readonly SelfMarketRevaluationLineView[];
  readonly businessSettlements: readonly SelfBusinessSettlementView[];
  readonly propertySettlements: readonly SelfPropertySettlementView[];
  readonly livingPayment: {
    readonly currentDueCents: number;
    readonly arrearsDueCents: number;
    readonly currentPaidCents: number;
    readonly arrearsPaidCents: number;
    readonly closingArrearsCents: number;
  };
  readonly workCompensation?: readonly {
    readonly assetId: string;
    readonly dueCents: number;
    readonly paidCents: number;
    readonly unpaidCents: number;
  }[];
  readonly businessDistributions?: readonly {
    readonly assetId: string;
    readonly amountCents: number;
  }[];
  readonly quarter: number;
  readonly livingDueCents: number;
  readonly livingPaidCents: number;
  readonly livingArrearsCents: number;
  readonly loanPayments: readonly {
    readonly loanId: string;
    readonly displayName: string;
    readonly role:
      | "borrower"
      | "lender"
      | "company-borrower"
      | "asset-borrower";
    readonly dueCents: number;
    readonly paidCents: number;
    readonly principalPaidCents: number;
    readonly interestPaidCents: number;
    readonly unpaidCents: number;
  }[];
}

export type MatchResultView =
  | {
      readonly kind: "objective-victory";
      readonly winnerPlayerId: PlayerId;
      readonly completedQuarter: number;
    }
  | { readonly kind: "safety-draw"; readonly completedQuarter: number };
export interface ObjectiveEvaluationView {
  readonly objectiveId: string;
  readonly status: "eligible" | "ineligible";
  readonly checks: readonly {
    readonly id: string;
    readonly label: string;
    readonly unit: "cents" | "bps" | "count" | "boolean";
    readonly met: boolean;
    readonly actual: number;
    readonly target: number;
    readonly comparison: "minimum" | "maximum" | "required";
  }[];
}

export interface MatchSelfFinancialDetailsView {
  readonly standingFinaleOffer?: StandingFinaleOfferView;
  readonly formerWorkClaims?: readonly {
    readonly assetId: string;
    readonly amountCents: number;
  }[];
  readonly objectiveEvaluation: ObjectiveEvaluationView | null;
  readonly careerOffers: readonly CareerOfferView[];
  readonly annualLaborCompensationCents: number | null;
  readonly quarterlyIncomeCents: number;
  readonly quarterlyLivingExpenseCents: number;
  readonly entitledQuarterlyIncomeCents: number;
  readonly entitledQuarterlyLivingExpenseCents: number;
  readonly labor:
    | {
        readonly kind: "employment";
        readonly role: "professional" | "executive";
        readonly ownershipPositionAssetId?: string;
      }
    | { readonly kind: "owner-work"; readonly assetId: string }
    | { readonly kind: "not-working" };
  readonly focus: string;
  readonly completedObservationQuarters: number;
  readonly publicMarkets: readonly {
    readonly id: string;
    readonly name: string;
    readonly annualDividendYieldBps: number;
    readonly tradeFeeBps: number;
    readonly valueCents: number;
    readonly basisCents: number;
  }[];
  readonly properties: readonly {
    readonly id: string;
    readonly displayName: string;
    readonly ownershipPpm: number;
    readonly marketValueCents: number;
    readonly scheduledQuarterlyRentCents: number;
    readonly occupancyBps: number;
    readonly quarterlyNoiCents: number;
  }[];
  readonly objectiveRequirements: readonly {
    readonly objectiveId: string;
    readonly instructionsVersion: string;
    readonly instructions: readonly string[];
    readonly summary: string;
    readonly finaleSummary: string;
    readonly targets: Readonly<Record<string, number>>;
  }[];
}

export interface MatchSelfView {
  readonly propertyOffers?: readonly PropertyOfferView[];
  readonly propertyManagement?: readonly PropertyManagementView[];
  readonly recurringOpportunity?: RecurringOpportunityView | null;
  readonly financialDetails: MatchSelfFinancialDetailsView;
  readonly playerId: PlayerId;
  readonly profileId: string;
  readonly profile?: MatchProfileView;
  readonly offeredObjectiveIds: readonly [string, string];
  readonly offeredObjectives?: readonly [
    MatchObjectiveOptionView,
    MatchObjectiveOptionView,
  ];
  readonly selectedObjectiveId: string | null;
  readonly selectedObjective?: MatchObjectiveOptionView | null;
  readonly cashCents: number;
  readonly reservedCashCents: number;
  readonly availableCashCents: number;
  readonly ownedAssets?: readonly MatchSelfBusinessAssetView[];
  readonly loans?: readonly MatchSelfLoanView[];
  readonly livingExpenseArrearsCents?: number;
  readonly lastSettlement?: SelfSettlementView | null;
}

export interface ActiveTransactionOfferView {
  readonly lenderPlayerId: PlayerId;
  readonly lenderNickname: string;
  readonly principalCents: number;
  readonly annualRateBps: number;
  readonly termQuarters: number;
  readonly termsRevision: number;
  readonly status: "offered" | "accepted";
}

export interface ActiveTransactionSummaryView {
  readonly transactionId: TransactionId;
  readonly kind: string;
  readonly role:
    | "buyer"
    | "seller"
    | "lender-candidate"
    | "lender"
    | "uninvolved";
  readonly buyerPlayerId: PlayerId;
  readonly buyerNickname: string;
  readonly sellerPlayerId: PlayerId;
  readonly sellerNickname: string;
  readonly purchasePriceCents: number;
  readonly isFinanced: boolean;
  readonly requestedPrincipalCents?: number;
  readonly buyerContributionCents?: number;
  readonly financingStatus?:
    | "waiting-for-offer"
    | "offer-submitted"
    | "offer-accepted";
  readonly offer?: ActiveTransactionOfferView | null;
  readonly hasExistingOffer?: boolean;
}

export interface MatchRoundView {
  readonly stage: "round-start" | "spotlight";
  readonly spotlightOrder: readonly PlayerId[];
  readonly activeSpotlightPlayerId: PlayerId | null;
  readonly spotlightsCompleted: number;
}

export interface MatchEconomicConditionsView {
  readonly baseRateBps: number;
  readonly annualInflationBps: number;
  readonly creditEnvironment: "easy" | "normal" | "tight" | "severe";
  /** Exact change in the base rate applied by the latest settlement; 0 in Q1. */
  readonly baseRateChangeBps: number;
  /** Public activity bucket; never reveals the hidden regime one-to-one. */
  readonly economicActivity: "strong" | "steady" | "soft" | "weak";
  /** Latest public market returns by instrument; null before any settlement. */
  readonly lastMarketReturnsBps: Readonly<Record<string, number>> | null;
}

export interface MatchPlayerView {
  readonly hasActiveTransaction?: boolean;
  readonly jointProperty?: JointPropertyView | null;
  readonly propertyAcquisition?: PropertyAcquisitionView | null;
  readonly sharedRecurringAcquisition?: SharedRecurringAcquisitionView | null;
  readonly economicConditions?: MatchEconomicConditionsView;
  readonly result: MatchResultView | null;
  readonly matchId: MatchId;
  readonly modeId: string;
  readonly revision: number;
  readonly phase: string;
  readonly currentQuarter: number;
  readonly round: MatchRoundView | null;
  readonly players: readonly MatchPlayerSummaryView[];
  readonly self: MatchSelfView;
  readonly activeTransaction: ActiveTransactionSummaryView | null;
  readonly businessCapital?: BusinessCapitalView | null;
  readonly businessLoanInvitation?: BusinessLoanInvitationView | null;
  readonly businessEquityInvitation?: BusinessEquityInvitationView | null;
  readonly businessAuction?: BusinessAuctionView | null;
}

export interface BusinessEquityInvitationView {
  readonly transactionId: string;
  readonly assetId: string;
  readonly issuerPlayerId: string;
  readonly termsRevision: number;
  readonly slots: readonly {
    readonly slot: number;
    readonly amountCents: number;
  }[];
  readonly ownOffers: readonly BusinessEquityOfferView[];
  readonly confirmed: boolean;
  readonly readyToConfirm: boolean;
  readonly mustConfirmThroughOwnerView: boolean;
}

export interface BusinessAuctionView {
  readonly id: string;
  readonly assetId: string;
  readonly sellerPlayerId: string;
  readonly ownershipPpm: number;
  readonly minimumBidCents: number;
  readonly responsesReceived: number;
  readonly responsesRequired: number;
  readonly ownResponse:
    | { readonly kind: "pass" }
    | { readonly kind: "bid"; readonly amountCents: number }
    | null;
}

export interface BusinessLoanInvitationView {
  readonly transactionId: string;
  readonly borrowerPlayerId: string;
  readonly termsRevision: number;
  readonly slots: readonly {
    readonly slot: number;
    readonly principalCents: number;
  }[];
  readonly ownOffers: readonly BusinessLoanOfferView[];
  readonly confirmed: boolean;
  readonly selected: boolean;
  readonly readyToConfirm: boolean;
}

export interface BusinessCapitalView {
  readonly id: string;
  readonly assetId: string;
  readonly initiatorPlayerId: string;
  readonly terms: BusinessCapitalTerms;
  readonly termsRevision: number;
  readonly participantIds: readonly string[];
  readonly confirmedPlayerIds: readonly string[];
  readonly yourContributionCents: number;
  readonly loanOffers?: readonly BusinessLoanOfferView[];
  readonly equityOffers?: readonly BusinessEquityOfferView[];
  readonly readyToConfirm?: boolean;
}

export interface CommandAckAccepted {
  readonly ok: true;
  readonly commandId: string;
  readonly outcome: "ACCEPTED";
  readonly revision: number;
}

export interface CommandAckRejected {
  readonly ok: false;
  readonly commandId: string;
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
  readonly revision: number;
}

export type CommandAckResult = CommandAckAccepted | CommandAckRejected;
