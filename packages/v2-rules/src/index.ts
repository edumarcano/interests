export type EconomyState = "BOOM" | "STEADY" | "RECESSION";

export type DeedKind = "RENTAL" | "BUSINESS";

export type DeedCondition = "GEM" | "STANDARD" | "FLAWED";

export type CashTier = "LOW" | "MID" | "HIGH";

export type Neighborhood = "DOWNTOWN" | "HARBOR" | "MIDTOWN";

export type EventCardId =
  | "evt-tax-audit"
  | "evt-credit-squeeze"
  | "evt-street-fair"
  | "evt-district-grant"
  | "evt-surprise-bill"
  | "evt-renovation"
  | "evt-flash-dip"
  | "evt-buyout-offer";

export type LoanPrincipal = 15_000 | 25_000 | 40_000;

export type SecretGoalId =
  | "district-mogul"
  | "cash-king"
  | "auction-shark"
  | "loan-shark"
  | "contrarian"
  | "empire-builder";

export interface EconomyConfig {
  readonly id: EconomyState;
  readonly label: string;
  readonly rentalDelta: number;
  readonly businessDelta: number;
  readonly indexPrice: number;
  readonly indexDividend: number;
  readonly voluntarySalePct: number;
}

export interface DeedTemplate {
  readonly id: string;
  readonly name: string;
  readonly kind: DeedKind;
  readonly neighborhood: Neighborhood;
  readonly cost: number;
  readonly steadyPayout: number;
  readonly payouts: Readonly<Record<EconomyState, number>>;
  readonly auctionStartPrice: number;
}

export interface DeedInstance {
  readonly instanceId: string;
  readonly templateId: string;
  readonly name: string;
  readonly kind: DeedKind;
  readonly neighborhood: Neighborhood;
  readonly cost: number;
  readonly payouts: Readonly<Record<EconomyState, number>>;
  readonly auctionStartPrice: number;
}

export interface DeedTableCard extends DeedInstance {
  readonly cardKind: "DEED";
}

export interface EventCardTemplate {
  readonly id: EventCardId;
  readonly headline: string;
  readonly categoryLabel: string;
  readonly description: string;
  readonly interactive: boolean;
}

export interface EventCardInstance {
  readonly cardKind: "EVENT";
  readonly instanceId: string;
  readonly eventId: EventCardId;
  readonly headline: string;
  readonly categoryLabel: string;
  readonly description: string;
  readonly interactive: boolean;
}

export type TableCard = DeedTableCard | EventCardInstance;

export interface SecretGoalDefinition {
  readonly id: SecretGoalId;
  readonly title: string;
  readonly description: string;
  readonly bonusAmount: number;
}

export interface SecretGoalMetrics {
  readonly rentalCount: number;
  readonly businessCount: number;
  readonly indexShares: number;
  readonly loansCollectedCount: number;
  readonly auctionsWonCount: number;
  readonly cash: number;
  readonly maxRivalCash: number;
  readonly unpaidDebt: number;
  readonly neighborhoodCounts: Readonly<Record<Neighborhood, number>>;
  readonly maxRivalNeighborhoodCounts: Readonly<Record<Neighborhood, number>>;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

export const STARTING_CASH = 40_000;
export const ROUND_SALARY = 10_000;
export const ROUND_LIVING_COST = 10_000;
export const SECRET_GOAL_BONUS = 40_000;

export const DECK_COPIES = 2;

export const NEIGHBORHOODS: readonly Neighborhood[] = [
  "DOWNTOWN",
  "HARBOR",
  "MIDTOWN",
];

export const NEIGHBORHOOD_LABELS: Readonly<Record<Neighborhood, string>> = {
  DOWNTOWN: "Downtown",
  HARBOR: "Harbor",
  MIDTOWN: "Midtown",
};

export const NEIGHBORHOOD_SET_MIN_DEEDS = 2;
export const NEIGHBORHOOD_BONUS_PER_DEED = 2_000;

export const INSPECT_COST = 5_000;

export const DEED_CONDITIONS: readonly DeedCondition[] = [
  "GEM",
  "STANDARD",
  "FLAWED",
];

export const DEED_CONDITION_LABELS: Readonly<Record<DeedCondition, string>> = {
  GEM: "Hidden Gem",
  STANDARD: "Standard",
  FLAWED: "Flawed",
};

export const DEED_CONDITION_MODIFIERS: Readonly<Record<DeedCondition, number>> =
  {
    GEM: 3_000,
    STANDARD: 0,
    FLAWED: -3_000,
  };

export const CASH_TIER_LOW_LIMIT = 20_000;
export const CASH_TIER_HIGH_THRESHOLD = 60_000;

export const CASH_TIER_LABELS: Readonly<Record<CashTier, string>> = {
  LOW: "Low",
  MID: "Mid",
  HIGH: "High",
};

export const AUCTION_START_PCT = 50;
export const BROKER_CUT_PCT = 20;
export const AUCTION_DURATION_MS = 20_000;
export const BUYOUT_DURATION_MS = 20_000;
export const REVEAL_DURATION_MS = 4_000;

export const FORCED_DEED_SALE_PCT = 70;

export const LOAN_PRESETS: readonly LoanPrincipal[] = [15_000, 25_000, 40_000];
export const LOAN_FEE_PCT = 20;
export const LOAN_TERM_ROUNDS = 3;
export const MAX_ACTIVE_BORROWED_LOANS = 2;
export const LOAN_DEFAULT_PENALTY = 10_000;

export const PROPERTY_TAX_PER_ASSET = 3_000;
export const CREDIT_TIGHTENING_FEE = 5_000;
export const CREDIT_TIGHTENING_DEBT_FREE_BONUS = 4_000;
export const STREET_FAIR_PER_BUSINESS = 5_000;
export const DISTRICT_GRANT_PER_DEED = 4_000;
export const SURPRISE_BILL_COST = 8_000;
export const RENOVATION_COST = 10_000;
export const RENOVATION_SKIP_BONUS = 4_000;
export const FLASH_DIP_PRICE = 6_000;
export const FLASH_DIP_MAX_SHARES = 3;
export const BUYOUT_PREMIUM = 10_000;
export const BUYOUT_DEFENSE_COST = 10_000;
export const BUYOUT_FINDERS_FEE = 8_000;
export const TABLE_LOG_MAX_ENTRIES = 25;

export const ECONOMY_STATES: readonly EconomyState[] = [
  "BOOM",
  "STEADY",
  "RECESSION",
];

export const ECONOMY_MIN_DURATION_ROUNDS = 2;
export const ECONOMY_MAX_DURATION_ROUNDS = 3;

export const ECONOMY_CONFIG: Readonly<Record<EconomyState, EconomyConfig>> = {
  BOOM: {
    id: "BOOM",
    label: "Boom",
    rentalDelta: 2_000,
    businessDelta: 4_000,
    indexPrice: 13_000,
    indexDividend: 1_000,
    voluntarySalePct: 100,
  },
  STEADY: {
    id: "STEADY",
    label: "Steady",
    rentalDelta: 0,
    businessDelta: 0,
    indexPrice: 10_000,
    indexDividend: 1_000,
    voluntarySalePct: 80,
  },
  RECESSION: {
    id: "RECESSION",
    label: "Recession",
    rentalDelta: -2_000,
    businessDelta: -4_000,
    indexPrice: 7_000,
    indexDividend: 0,
    voluntarySalePct: 70,
  },
};

export function getMaxRoundsForPlayerCount(playerCount: number): number {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(
      `Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}, got ${playerCount}`,
    );
  }
  return playerCount <= 4 ? 12 : 10;
}

export function getCashTier(cash: number): CashTier {
  if (cash < CASH_TIER_LOW_LIMIT) return "LOW";
  if (cash < CASH_TIER_HIGH_THRESHOLD) return "MID";
  return "HIGH";
}

export function getDeedPercentagePrice(cost: number, percent: number): number {
  return Math.round((cost * percent) / 100);
}

export function getMinSealedBid(cost: number): number {
  return Math.ceil((cost * AUCTION_START_PCT) / 100 / 1_000) * 1_000;
}

export function getBrokerCut(winningBid: number): number {
  return Math.round((winningBid * BROKER_CUT_PCT) / 100 / 1_000) * 1_000;
}

export function getVoluntaryDeedSalePct(economy: EconomyState): number {
  return ECONOMY_CONFIG[economy].voluntarySalePct;
}

export function getVoluntaryDeedSalePrice(
  cost: number,
  economy: EconomyState,
): number {
  return getDeedPercentagePrice(cost, getVoluntaryDeedSalePct(economy));
}

export function getLoanTotalDue(principal: LoanPrincipal): number {
  return principal + Math.round((principal * LOAN_FEE_PCT) / 100);
}

export function getUpgradeCondition(
  condition: DeedCondition,
): DeedCondition | null {
  switch (condition) {
    case "FLAWED":
      return "STANDARD";
    case "STANDARD":
      return "GEM";
    case "GEM":
      return null;
  }
}

export function getEffectiveDeedPayout(
  deed: Pick<DeedInstance, "payouts">,
  economy: EconomyState,
  condition: DeedCondition = "STANDARD",
): number {
  return deed.payouts[economy] + DEED_CONDITION_MODIFIERS[condition];
}

export function pickFreezeDeed<
  T extends Pick<DeedInstance, "instanceId" | "cost" | "payouts">,
>(
  deeds: readonly T[],
  frozenDeedIds: readonly string[],
  economy: EconomyState,
  conditions: Readonly<Record<string, DeedCondition>>,
): T | null {
  const eligible = deeds.filter((d) => !frozenDeedIds.includes(d.instanceId));
  if (eligible.length === 0) {
    return null;
  }
  eligible.sort((a, b) => {
    const payA = getEffectiveDeedPayout(
      a,
      economy,
      conditions[a.instanceId] ?? "STANDARD",
    );
    const payB = getEffectiveDeedPayout(
      b,
      economy,
      conditions[b.instanceId] ?? "STANDARD",
    );
    if (payB !== payA) return payB - payA;
    if (b.cost !== a.cost) return b.cost - a.cost;
    return a.instanceId.localeCompare(b.instanceId);
  });
  return eligible[0] ?? null;
}

export function getSharesToCoverShortfall(
  shortfall: number,
  ownedShares: number,
  indexPrice: number,
): number {
  if (shortfall <= 0 || ownedShares <= 0 || indexPrice <= 0) {
    return 0;
  }
  return Math.min(ownedShares, Math.ceil(shortfall / indexPrice));
}

export function getNeighborhoodCounts(
  deeds: readonly Pick<DeedInstance, "neighborhood">[],
): Record<Neighborhood, number> {
  const counts: Record<Neighborhood, number> = {
    DOWNTOWN: 0,
    HARBOR: 0,
    MIDTOWN: 0,
  };
  for (const deed of deeds) {
    counts[deed.neighborhood] += 1;
  }
  return counts;
}

export function getNeighborhoodBonus(
  deeds: readonly Pick<DeedInstance, "neighborhood">[],
): number {
  const counts = getNeighborhoodCounts(deeds);
  let bonus = 0;
  for (const neighborhood of NEIGHBORHOODS) {
    const count = counts[neighborhood];
    if (count >= NEIGHBORHOOD_SET_MIN_DEEDS) {
      bonus += count * NEIGHBORHOOD_BONUS_PER_DEED;
    }
  }
  return bonus;
}

function makeDeedTemplate(
  id: string,
  name: string,
  kind: DeedKind,
  neighborhood: Neighborhood,
  cost: number,
  steadyPayout: number,
): DeedTemplate {
  const payouts: Record<EconomyState, number> =
    kind === "RENTAL"
      ? {
          BOOM: steadyPayout + ECONOMY_CONFIG.BOOM.rentalDelta,
          STEADY: steadyPayout,
          RECESSION: steadyPayout + ECONOMY_CONFIG.RECESSION.rentalDelta,
        }
      : {
          BOOM: steadyPayout + ECONOMY_CONFIG.BOOM.businessDelta,
          STEADY: steadyPayout,
          RECESSION: ECONOMY_CONFIG.RECESSION.businessDelta,
        };
  return {
    id,
    name,
    kind,
    neighborhood,
    cost,
    steadyPayout,
    payouts,
    auctionStartPrice: getMinSealedBid(cost),
  };
}

export const STARTER_DEED_TEMPLATES: readonly DeedTemplate[] = [
  // Rentals (8 cards — steady cash flow, Recession shelter)
  makeDeedTemplate(
    "rent-studio",
    "Downtown Studio",
    "RENTAL",
    "DOWNTOWN",
    35_000,
    4_000,
  ),
  makeDeedTemplate(
    "rent-duplex",
    "Elm Street Duplex",
    "RENTAL",
    "MIDTOWN",
    40_000,
    4_000,
  ),
  makeDeedTemplate(
    "rent-cottage",
    "Parkside Cottage",
    "RENTAL",
    "HARBOR",
    40_000,
    4_000,
  ),
  makeDeedTemplate(
    "rent-townhome",
    "Brick Row Townhome",
    "RENTAL",
    "DOWNTOWN",
    45_000,
    5_000,
  ),
  makeDeedTemplate(
    "rent-garage",
    "Storage Bay Block",
    "RENTAL",
    "HARBOR",
    45_000,
    5_000,
  ),
  makeDeedTemplate(
    "rent-triplex",
    "Corner Triplex",
    "RENTAL",
    "MIDTOWN",
    50_000,
    5_000,
  ),
  makeDeedTemplate(
    "rent-loft",
    "Warehouse Loft",
    "RENTAL",
    "DOWNTOWN",
    50_000,
    6_000,
  ),
  makeDeedTemplate(
    "rent-quad",
    "Garden Quadplex",
    "RENTAL",
    "HARBOR",
    55_000,
    6_000,
  ),

  // Businesses (8 cards — high Boom upside, flat -$4k Recession loss)
  makeDeedTemplate(
    "biz-coffee",
    "Corner Roastery",
    "BUSINESS",
    "DOWNTOWN",
    45_000,
    7_000,
  ),
  makeDeedTemplate(
    "biz-laundro",
    "Express Laundromat",
    "BUSINESS",
    "MIDTOWN",
    50_000,
    7_000,
  ),
  makeDeedTemplate(
    "biz-bakery",
    "Sourdough Bakery",
    "BUSINESS",
    "MIDTOWN",
    50_000,
    8_000,
  ),
  makeDeedTemplate(
    "biz-gym",
    "Neighborhood Gym",
    "BUSINESS",
    "MIDTOWN",
    55_000,
    8_000,
  ),
  makeDeedTemplate(
    "biz-bistro",
    "Courtyard Bistro",
    "BUSINESS",
    "DOWNTOWN",
    60_000,
    9_000,
  ),
  makeDeedTemplate(
    "biz-auto",
    "Tire & Brake Shop",
    "BUSINESS",
    "HARBOR",
    65_000,
    9_000,
  ),
  makeDeedTemplate(
    "biz-hotel",
    "Boutique Inn",
    "BUSINESS",
    "DOWNTOWN",
    70_000,
    10_000,
  ),
  makeDeedTemplate(
    "biz-logistics",
    "Regional Courier Co.",
    "BUSINESS",
    "HARBOR",
    75_000,
    10_000,
  ),
];

export const EVENT_CARD_TEMPLATES: readonly EventCardTemplate[] = [
  {
    id: "evt-tax-audit",
    headline: "Property Tax Bill",
    categoryLabel: "Table Pressure",
    description:
      "Every player pays $3k per Asset owned (Rentals and Businesses; cash, then Index auto-sell).",
    interactive: false,
  },
  {
    id: "evt-credit-squeeze",
    headline: "Credit Tightening",
    categoryLabel: "Table Pressure",
    description:
      "Every player with an unpaid borrowed loan pays $5k now; debt-free players collect +$4k.",
    interactive: false,
  },
  {
    id: "evt-street-fair",
    headline: "Street Festival",
    categoryLabel: "Table Windfall",
    description: "Every player collects +$5k per Business owned right now.",
    interactive: false,
  },
  {
    id: "evt-district-grant",
    headline: "Neighborhood Grant",
    categoryLabel: "Table Politics",
    description:
      "Pick Downtown, Harbor, or Midtown; every player collects +$4k per Asset in that Neighborhood.",
    interactive: true,
  },
  {
    id: "evt-surprise-bill",
    headline: "Surprise Bill",
    categoryLabel: "Active Dilemma",
    description:
      "Pay $8k now, or freeze your highest-paying Asset on this round's Round Slip.",
    interactive: true,
  },
  {
    id: "evt-renovation",
    headline: "Renovation Offer",
    categoryLabel: "Active Choice",
    description:
      "Pay $10k to upgrade one owned Asset a condition tier (Flawed to Standard, or Standard to Hidden Gem), or skip for +$4k.",
    interactive: true,
  },
  {
    id: "evt-flash-dip",
    headline: "Flash Market Dip",
    categoryLabel: "Active Choice",
    description:
      "Buy 1 to 3 Index Fund shares at $6k each right now, or skip to keep your cash.",
    interactive: true,
  },
  {
    id: "evt-buyout-offer",
    headline: "Hostile Buyout",
    categoryLabel: "Rival Twist",
    description:
      "Offer face cost + $10k for a rival's Asset. They have 20s to Accept & Sell or Defend for $10k. Skip for +$8k Finder's Fee.",
    interactive: true,
  },
];

export const SECRET_GOALS: Readonly<
  Record<SecretGoalId, SecretGoalDefinition>
> = {
  "district-mogul": {
    id: "district-mogul",
    title: "District Mogul",
    description:
      "Own strictly more Assets in any single Neighborhood than every other player",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "cash-king": {
    id: "cash-king",
    title: "Cash King",
    description:
      "Finish with strictly more liquid Cash than every other player and $0 unpaid debt",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "auction-shark": {
    id: "auction-shark",
    title: "Auction Shark",
    description: "Win at least 3 Sealed-Bid Auctions during the match",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "loan-shark": {
    id: "loan-shark",
    title: "Loan Shark",
    description: "Fund and collect repayment on at least 2 player loans",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  contrarian: {
    id: "contrarian",
    title: "Contrarian",
    description: "Hold at least 6 Index Fund shares and at least 1 Rental",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "empire-builder": {
    id: "empire-builder",
    title: "Empire Builder",
    description:
      "Own at least 4 Assets with at least 1 in Downtown, Harbor, and Midtown",
    bonusAmount: SECRET_GOAL_BONUS,
  },
};

export const SECRET_GOAL_IDS: readonly SecretGoalId[] = [
  "district-mogul",
  "cash-king",
  "auction-shark",
  "loan-shark",
  "contrarian",
  "empire-builder",
];

export function evaluateSecretGoal(
  goalId: SecretGoalId,
  metrics: SecretGoalMetrics,
): boolean {
  switch (goalId) {
    case "district-mogul":
      return NEIGHBORHOODS.some(
        (n) =>
          metrics.neighborhoodCounts[n] > metrics.maxRivalNeighborhoodCounts[n],
      );
    case "cash-king":
      return metrics.unpaidDebt === 0 && metrics.cash > metrics.maxRivalCash;
    case "auction-shark":
      return metrics.auctionsWonCount >= 3;
    case "loan-shark":
      return metrics.loansCollectedCount >= 2;
    case "contrarian":
      return metrics.indexShares >= 6 && metrics.rentalCount >= 1;
    case "empire-builder": {
      const totalAssets = metrics.rentalCount + metrics.businessCount;
      return (
        totalAssets >= 4 &&
        NEIGHBORHOODS.every((n) => metrics.neighborhoodCounts[n] >= 1)
      );
    }
  }
}

export function createStarterDeck(
  copies: number = DECK_COPIES,
): DeedInstance[] {
  const deck: DeedInstance[] = [];
  for (let copy = 1; copy <= copies; copy += 1) {
    for (const template of STARTER_DEED_TEMPLATES) {
      deck.push({
        instanceId: `${template.id}-${copy}`,
        templateId: template.id,
        name: template.name,
        kind: template.kind,
        neighborhood: template.neighborhood,
        cost: template.cost,
        payouts: { ...template.payouts },
        auctionStartPrice: template.auctionStartPrice,
      });
    }
  }
  return deck;
}

export function createStarterTableDeck(
  copies: number = DECK_COPIES,
): TableCard[] {
  const deeds: DeedTableCard[] = createStarterDeck(copies).map((deed) => ({
    cardKind: "DEED",
    ...deed,
  }));
  const events: EventCardInstance[] = [];
  for (let copy = 1; copy <= copies; copy += 1) {
    for (const template of EVENT_CARD_TEMPLATES) {
      events.push({
        cardKind: "EVENT",
        instanceId: `${template.id}-${copy}`,
        eventId: template.id,
        headline: template.headline,
        categoryLabel: template.categoryLabel,
        description: template.description,
        interactive: template.interactive,
      });
    }
  }
  return [...deeds, ...events];
}

export function toDeedInstance(card: DeedTableCard): DeedInstance {
  return {
    instanceId: card.instanceId,
    templateId: card.templateId,
    name: card.name,
    kind: card.kind,
    neighborhood: card.neighborhood,
    cost: card.cost,
    payouts: { ...card.payouts },
    auctionStartPrice: card.auctionStartPrice,
  };
}

export function toDeedTableCard(deed: DeedInstance): DeedTableCard {
  return {
    cardKind: "DEED",
    ...deed,
    payouts: { ...deed.payouts },
  };
}
