export type EconomyState = "BOOM" | "STEADY" | "CRUNCH";

export type DeedKind = "RENTAL" | "BUSINESS";

export type Neighborhood = "DOWNTOWN" | "HARBOR" | "MIDTOWN";

export type EventCardId =
  | "evt-roof-repair"
  | "evt-street-fair"
  | "evt-tax-refund"
  | "evt-market-rally"
  | "evt-debt-free"
  | "evt-flash-dip"
  | "evt-district-grant"
  | "evt-buyout-offer";

export type LoanPrincipal = 15_000 | 25_000 | 40_000;

export type SecretGoalId =
  | "landlord"
  | "builder"
  | "index-investor"
  | "banker"
  | "cash-cushion"
  | "balanced-portfolio";

export interface EconomyConfig {
  readonly id: EconomyState;
  readonly label: string;
  readonly rentalDelta: number;
  readonly businessDelta: number;
  readonly indexPrice: number;
  readonly indexDividend: number;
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
  readonly cash: number;
  readonly unpaidDebt: number;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

export const STARTING_CASH = 50_000;
export const ROUND_SALARY = 15_000;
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
export const NEIGHBORHOOD_BONUS_PER_DEED = 3_000;

export const AUCTION_START_PCT = 60;
export const AUCTION_BID_INCREMENT = 5_000;
export const AUCTION_DURATION_MS = 15_000;
export const AUCTION_ANTI_SNIPE_WINDOW_MS = 3_000;
export const BUYOUT_DURATION_MS = 15_000;
export const ROUND_SLIP_DURATION_MS = 10_000;
export const TURN_AFK_TIMEOUT_MS = 45_000;

export const VOLUNTARY_DEED_SALE_PCT = 80;
export const FORCED_DEED_SALE_PCT = 70;

export const LOAN_PRESETS: readonly LoanPrincipal[] = [15_000, 25_000, 40_000];
export const LOAN_FEE_PCT = 20;
export const LOAN_TERM_ROUNDS = 3;
export const MAX_ACTIVE_BORROWED_LOANS = 2;
export const LOAN_DEFAULT_PENALTY = 10_000;

export const ROOF_REPAIR_PER_RENTAL = 4_000;
export const STREET_FAIR_PER_BUSINESS = 6_000;
export const TAX_REFUND_AMOUNT = 12_000;
export const MARKET_RALLY_PER_SHARE = 3_000;
export const DEBT_FREE_BONUS = 8_000;
export const FLASH_DIP_PRICE = 6_000;
export const FLASH_DIP_MAX_SHARES = 3;
export const DISTRICT_GRANT_PER_DEED = 5_000;
export const BUYOUT_PREMIUM = 10_000;
export const BUYOUT_DEFENSE_COST = 10_000;
export const BUYOUT_FINDERS_FEE = 10_000;
export const TABLE_LOG_MAX_ENTRIES = 25;

export const ECONOMY_STATES: readonly EconomyState[] = [
  "BOOM",
  "STEADY",
  "CRUNCH",
];

export const ECONOMY_MIN_DURATION_ROUNDS = 2;
export const ECONOMY_MAX_DURATION_ROUNDS = 3;

export const ECONOMY_CONFIG: Readonly<Record<EconomyState, EconomyConfig>> = {
  BOOM: {
    id: "BOOM",
    label: "Boom",
    rentalDelta: 2_000,
    businessDelta: 5_000,
    indexPrice: 13_000,
    indexDividend: 1_000,
  },
  STEADY: {
    id: "STEADY",
    label: "Steady",
    rentalDelta: 0,
    businessDelta: 0,
    indexPrice: 10_000,
    indexDividend: 1_000,
  },
  CRUNCH: {
    id: "CRUNCH",
    label: "Crunch",
    rentalDelta: -1_000,
    businessDelta: -6_000,
    indexPrice: 7_000,
    indexDividend: 0,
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

export function getDeedPercentagePrice(cost: number, percent: number): number {
  return Math.round((cost * percent) / 100);
}

export function getLoanTotalDue(principal: LoanPrincipal): number {
  return principal + Math.round((principal * LOAN_FEE_PCT) / 100);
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
  const rentalOrBizDelta = (economy: EconomyState): number =>
    kind === "RENTAL"
      ? ECONOMY_CONFIG[economy].rentalDelta
      : ECONOMY_CONFIG[economy].businessDelta;
  return {
    id,
    name,
    kind,
    neighborhood,
    cost,
    steadyPayout,
    payouts: {
      BOOM: steadyPayout + rentalOrBizDelta("BOOM"),
      STEADY: steadyPayout,
      CRUNCH: steadyPayout + rentalOrBizDelta("CRUNCH"),
    },
    auctionStartPrice: getDeedPercentagePrice(cost, AUCTION_START_PCT),
  };
}

export const STARTER_DEED_TEMPLATES: readonly DeedTemplate[] = [
  // Rental Deeds (8 cards — steady cash flow, Crunch resilient)
  makeDeedTemplate(
    "rent-studio",
    "Downtown Studio",
    "RENTAL",
    "DOWNTOWN",
    35_000,
    6_000,
  ),
  makeDeedTemplate(
    "rent-duplex",
    "Elm Street Duplex",
    "RENTAL",
    "MIDTOWN",
    40_000,
    7_000,
  ),
  makeDeedTemplate(
    "rent-cottage",
    "Parkside Cottage",
    "RENTAL",
    "HARBOR",
    40_000,
    7_000,
  ),
  makeDeedTemplate(
    "rent-townhome",
    "Brick Row Townhome",
    "RENTAL",
    "DOWNTOWN",
    45_000,
    7_000,
  ),
  makeDeedTemplate(
    "rent-garage",
    "Storage Bay Block",
    "RENTAL",
    "HARBOR",
    45_000,
    8_000,
  ),
  makeDeedTemplate(
    "rent-triplex",
    "Corner Triplex",
    "RENTAL",
    "MIDTOWN",
    50_000,
    8_000,
  ),
  makeDeedTemplate(
    "rent-loft",
    "Warehouse Loft",
    "RENTAL",
    "DOWNTOWN",
    50_000,
    9_000,
  ),
  makeDeedTemplate(
    "rent-quad",
    "Garden Quadplex",
    "RENTAL",
    "HARBOR",
    55_000,
    9_000,
  ),

  // Business Deeds (8 cards — high Boom upside, Crunch risk)
  makeDeedTemplate(
    "biz-coffee",
    "Corner Roastery",
    "BUSINESS",
    "DOWNTOWN",
    45_000,
    10_000,
  ),
  makeDeedTemplate(
    "biz-laundro",
    "Express Laundromat",
    "BUSINESS",
    "MIDTOWN",
    50_000,
    10_000,
  ),
  makeDeedTemplate(
    "biz-bakery",
    "Sourdough Bakery",
    "BUSINESS",
    "MIDTOWN",
    50_000,
    11_000,
  ),
  makeDeedTemplate(
    "biz-gym",
    "Neighborhood Gym",
    "BUSINESS",
    "MIDTOWN",
    55_000,
    11_000,
  ),
  makeDeedTemplate(
    "biz-bistro",
    "Courtyard Bistro",
    "BUSINESS",
    "DOWNTOWN",
    60_000,
    12_000,
  ),
  makeDeedTemplate(
    "biz-auto",
    "Tire & Brake Shop",
    "BUSINESS",
    "HARBOR",
    65_000,
    12_000,
  ),
  makeDeedTemplate(
    "biz-hotel",
    "Boutique Inn",
    "BUSINESS",
    "DOWNTOWN",
    70_000,
    13_000,
  ),
  makeDeedTemplate(
    "biz-logistics",
    "Regional Courier Co.",
    "BUSINESS",
    "HARBOR",
    75_000,
    14_000,
  ),
];

export const EVENT_CARD_TEMPLATES: readonly EventCardTemplate[] = [
  {
    id: "evt-roof-repair",
    headline: "Roof & Plumbing Bill",
    categoryLabel: "Table Shock",
    description:
      "Every player pays $4k per Rental Deed owned (uses cash, then auto-sells Index Shares if needed; never forces a deed sale).",
    interactive: false,
  },
  {
    id: "evt-street-fair",
    headline: "Street Festival",
    categoryLabel: "Table Windfall",
    description:
      "Every player collects +$6k per Business Deed owned right now.",
    interactive: false,
  },
  {
    id: "evt-tax-refund",
    headline: "Small-Business Rebate",
    categoryLabel: "Catch-Up",
    description:
      "The player(s) with the lowest liquid cash collect +$12k immediately.",
    interactive: false,
  },
  {
    id: "evt-market-rally",
    headline: "Index Dividend Surprise",
    categoryLabel: "Liquidity Reward",
    description:
      "Every player collects +$3k per Index Fund share they hold right now.",
    interactive: false,
  },
  {
    id: "evt-debt-free",
    headline: "Clean Balance Sheet",
    categoryLabel: "Discipline Bonus",
    description: "Every player with $0 unpaid loans collects +$8k immediately.",
    interactive: false,
  },
  {
    id: "evt-flash-dip",
    headline: "Flash Market Dip",
    categoryLabel: "Active Choice",
    description:
      "Buy 1–3 Index Fund shares at $6k each right now, or skip to keep your cash.",
    interactive: true,
  },
  {
    id: "evt-district-grant",
    headline: "Neighborhood Grant",
    categoryLabel: "Table Politics",
    description:
      "Pick Downtown, Harbor, or Midtown; every player collects +$5k per deed they own in that Neighborhood.",
    interactive: true,
  },
  {
    id: "evt-buyout-offer",
    headline: "Hostile Buyout",
    categoryLabel: "Rival Twist",
    description:
      "Pick a rival's Deed and offer face cost + $10k. They have 15s to Accept & Sell or Defend for $10k. Skip for +$10k Finder's Fee.",
    interactive: true,
  },
];

export const SECRET_GOALS: Readonly<
  Record<SecretGoalId, SecretGoalDefinition>
> = {
  landlord: {
    id: "landlord",
    title: "Landlord",
    description: "Own at least 3 Rental Deeds",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  builder: {
    id: "builder",
    title: "Builder",
    description: "Own at least 2 Business Deeds",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "index-investor": {
    id: "index-investor",
    title: "Index Investor",
    description: "Hold at least 6 Index Fund shares",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  banker: {
    id: "banker",
    title: "Banker",
    description: "Fund and collect on at least 2 player loans",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "cash-cushion": {
    id: "cash-cushion",
    title: "Cash Cushion",
    description: "Finish with at least $60k cash and $0 unpaid debt",
    bonusAmount: SECRET_GOAL_BONUS,
  },
  "balanced-portfolio": {
    id: "balanced-portfolio",
    title: "Balanced Portfolio",
    description: "Own at least 1 Rental, 1 Business, and 3 Index shares",
    bonusAmount: SECRET_GOAL_BONUS,
  },
};

export const SECRET_GOAL_IDS: readonly SecretGoalId[] = [
  "landlord",
  "builder",
  "index-investor",
  "banker",
  "cash-cushion",
  "balanced-portfolio",
];

export function evaluateSecretGoal(
  goalId: SecretGoalId,
  metrics: SecretGoalMetrics,
): boolean {
  switch (goalId) {
    case "landlord":
      return metrics.rentalCount >= 3;
    case "builder":
      return metrics.businessCount >= 2;
    case "index-investor":
      return metrics.indexShares >= 6;
    case "banker":
      return metrics.loansCollectedCount >= 2;
    case "cash-cushion":
      return metrics.cash >= 60_000 && metrics.unpaidDebt === 0;
    case "balanced-portfolio":
      return (
        metrics.rentalCount >= 1 &&
        metrics.businessCount >= 1 &&
        metrics.indexShares >= 3
      );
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
