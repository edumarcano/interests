import type {
  MatchPlayerView,
  MatchSelfView,
  PlayerId,
  RoomMemberId,
  SelfSettlementView,
} from "@interests/shared";

export const P1 = "p1" as PlayerId;
export const P2 = "p2" as PlayerId;
export const P3 = "p3" as PlayerId;
export const P4 = "p4" as PlayerId;

export function makeSelf(
  overrides: Partial<MatchSelfView> = {},
): MatchSelfView {
  return {
    playerId: P1,
    profileId: "high-income-professional",
    profile: {
      id: "high-income-professional",
      name: "High-Income Professional",
      startingCashCents: 5_000_000,
    },
    offeredObjectiveIds: ["founder", "property-magnate"],
    offeredObjectives: [
      {
        id: "founder",
        name: "Founder",
        family: "builders",
        summary: "Own a company worth at least $1,000,000.",
        finaleSummary: "Expand your company to close the finale.",
      },
      {
        id: "property-magnate",
        name: "Property Magnate",
        family: "builders",
        summary: "Hold $2,000,000 of property value.",
        finaleSummary: "Buy a property to close the finale.",
      },
    ],
    selectedObjectiveId: "founder",
    selectedObjective: {
      id: "founder",
      name: "Founder",
      family: "builders",
      summary: "Own a company worth at least $1,000,000.",
      finaleSummary: "Expand your company to close the finale.",
    },
    cashCents: 5_000_000,
    reservedCashCents: 0,
    availableCashCents: 5_000_000,
    lastSettlement: null,
    financialDetails: {
      objectiveEvaluation: null,
      careerOffers: [],
      annualLaborCompensationCents: null,
      quarterlyIncomeCents: 0,
      quarterlyLivingExpenseCents: 0,
      entitledQuarterlyIncomeCents: 0,
      entitledQuarterlyLivingExpenseCents: 0,
      labor: { kind: "not-working" },
      focus: "general",
      completedObservationQuarters: 0,
      publicMarkets: [],
      properties: [],
      objectiveRequirements: [],
    },
    ...overrides,
  };
}

const PLAYERS: MatchPlayerView["players"] = [
  ["p1", "Alice", true],
  ["p2", "Bob", false],
  ["p3", "Charlie", false],
  ["p4", "Dana", false],
].map(([id, nickname, isHost], joinOrder) => ({
  playerId: id as PlayerId,
  roomMemberId: `m${joinOrder + 1}` as RoomMemberId,
  nickname: nickname as string,
  joinOrder,
  isHost: isHost as boolean,
  hasSelectedObjective: true,
}));

/** A phone-sized match: Quarter 1, Alice's spotlight, nothing else open. */
export function makeMatch(
  overrides: Partial<MatchPlayerView> = {},
): MatchPlayerView {
  return {
    matchId: "match-1" as MatchPlayerView["matchId"],
    modeId: "standard",
    revision: 5,
    phase: "ready-for-first-round",
    currentQuarter: 1,
    result: null,
    round: {
      stage: "spotlight",
      spotlightOrder: [P1, P2, P3, P4],
      activeSpotlightPlayerId: P1,
      spotlightsCompleted: 0,
    },
    players: PLAYERS,
    self: makeSelf(),
    activeTransaction: null,
    ...overrides,
  };
}

export function makeSettlement(
  overrides: Partial<SelfSettlementView> = {},
): SelfSettlementView {
  return {
    quarter: 2,
    livingDueCents: 40_000,
    livingPaidCents: 40_000,
    livingArrearsCents: 0,
    livingPayment: {
      currentDueCents: 40_000,
      arrearsDueCents: 0,
      currentPaidCents: 40_000,
      arrearsPaidCents: 0,
      closingArrearsCents: 0,
    },
    cashSummary: {
      openingCashCents: 1_000_000,
      closingCashCents: 1_234_500,
      netCashChangeCents: 234_500,
      workCompensationCents: 300_000,
      cashYieldCents: 0,
      publicMarketDividendsCents: 12_500,
      propertyDistributionsCents: 0,
      businessDistributionsCents: 0,
      loanInterestReceivedCents: 0,
      loanPrincipalReceivedCents: 0,
      livingExpensesPaidCents: 40_000,
      debtServicePaidCents: 38_000,
      newArrearsCents: 0,
      curedArrearsCents: 0,
      endingLivingArrearsCents: 0,
    },
    marketRevaluation: [],
    businessSettlements: [],
    propertySettlements: [],
    loanPayments: [],
    ...overrides,
  };
}
