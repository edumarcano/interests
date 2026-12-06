import type {
  PurePlayerProjection,
  WirePlayerCommand,
} from "@interests/engine";
import {
  isObjectiveId,
  OBJECTIVE_TARGETS,
  type ObjectiveId,
  OPERATING_RULES,
  PUBLIC_MARKET_INSTRUMENT_IDS,
} from "@interests/rules";
import type {
  CareerOfferView,
  RecurringAcquisitionQuote,
  RecurringOpportunityView,
  SetFocusCommandPayload,
} from "@interests/shared";

export interface SpotlightPolicyOptions {
  readonly allowFinale: boolean;
  readonly allowInvestigate: boolean;
}

const TRADE_UNIT_CENTS = 400;
const ORDINARY_TRADE_MINIMUM_CENTS = 40_000;
const FULL_OWNERSHIP_PPM = 1_000_000;
const MINIMUM_EXPANSION_CENTS = 100_000;

type Focus = SetFocusCommandPayload["focus"];

export function desiredFocus(view: PurePlayerProjection): Focus {
  const objective = selectedObjective(view);
  const quarter = view.currentQuarter;
  switch (objective) {
    case "founder":
      return "business";
    case "property-magnate":
      return "property";
    case "financier":
      return "financing";
    case "capital-allocator":
      return "markets";
    case "executive-owner":
      return "career";
    case "independent":
      return quarter % 2 === 0 ? "property" : "markets";
    case "deal-maker":
      return quarter % 2 === 0 ? "business" : "markets";
    case "wealth-architect":
      return (
        (["business", "property", "markets"] as const)[quarter % 3] ?? "markets"
      );
    default:
      return "general";
  }
}

export function chooseSpotlightCommand(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
  options: SpotlightPolicyOptions,
): WirePlayerCommand | null {
  const objective = selectedObjective(view);
  if (objective === null) return null;
  if (options.allowFinale && isEligible(view)) {
    const finale = finaleCommand(view, quotes, objective);
    if (finale) return finale;
  }
  const cardAction = cardCommand(view, quotes, objective, options);
  if (cardAction) return cardAction;
  return progressCommand(view, objective);
}

function selectedObjective(view: PurePlayerProjection): ObjectiveId | null {
  const objectiveId = view.self.selectedObjectiveId;
  return objectiveId !== null && isObjectiveId(objectiveId)
    ? objectiveId
    : null;
}

function isEligible(view: PurePlayerProjection): boolean {
  return view.self.financialDetails.objectiveEvaluation?.status === "eligible";
}

function canSpend(view: PurePlayerProjection): boolean {
  return view.self.livingExpenseArrearsCents === 0;
}

function availableCard(
  view: PurePlayerProjection,
): RecurringOpportunityView | null {
  const card = view.self.recurringOpportunity;
  if (card?.status !== "available") return null;
  if (card.createdQuarter !== view.currentQuarter) return null;
  return card;
}

function finaleCommand(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
  objective: ObjectiveId,
): WirePlayerCommand | null {
  const standing = standingFinale(view, objective);
  if (standing) return standing;
  switch (objective) {
    case "executive-owner":
      return executiveFinale(view);
    case "independent":
      return independentFinale(view);
    case "financier":
      return financierFinale(view);
    case "founder":
      return founderFinale(view, quotes);
    case "property-magnate":
      return (
        acquisitionFinale(
          view,
          quotes,
          "property",
          OBJECTIVE_TARGETS["property-magnate"].finaleAcquisitionCents,
          "bank",
        ) ??
        propertyPurchaseFinale(
          view,
          OBJECTIVE_TARGETS["property-magnate"].finaleAcquisitionCents,
        )
      );
    case "capital-allocator":
      return (
        marketFinale(
          view,
          OBJECTIVE_TARGETS["capital-allocator"].finaleInvestmentCents,
        ) ??
        equityAcquisitionFinale(
          view,
          quotes,
          OBJECTIVE_TARGETS["capital-allocator"].finaleInvestmentCents,
        )
      );
    case "wealth-architect":
      return (
        marketFinale(
          view,
          OBJECTIVE_TARGETS["wealth-architect"].finaleDeploymentCents,
          OBJECTIVE_TARGETS["wealth-architect"].liquidCapitalCents,
        ) ??
        equityAcquisitionFinale(
          view,
          quotes,
          OBJECTIVE_TARGETS["wealth-architect"].finaleDeploymentCents,
        )
      );
    case "deal-maker":
      return (
        dealMakerSaleFinale(view) ??
        propertySaleFinale(view) ??
        acquisitionFinale(
          view,
          quotes,
          null,
          OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents,
          "cash",
        ) ??
        propertyPurchaseFinale(
          view,
          OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents,
        )
      );
    default:
      return null;
  }
}

function standingFinale(
  view: PurePlayerProjection,
  objective: ObjectiveId,
): WirePlayerCommand | null {
  const offer = view.self.financialDetails.standingFinaleOffer;
  if (!offer) return null;
  if (
    offer.kind === "financing" &&
    objective === "financier" &&
    offer.quote.canFund
  ) {
    return {
      type: "PURSUE_FINALE",
      action: {
        type: "FUND_RECURRING_LOAN",
        opportunityId: offer.opportunityId,
      },
    };
  }
  if (offer.kind === "landmark" && objective === "property-magnate") {
    const quote = pickQuote(offer.quotes, view.self.availableCashCents, "bank");
    if (!quote) return null;
    return {
      type: "PURSUE_FINALE",
      action: {
        type: "ACQUIRE_RECURRING_OPPORTUNITY",
        opportunityId: offer.opportunityId,
        quoteId: quote.id,
      },
    };
  }
  return null;
}

function executiveFinale(view: PurePlayerProjection): WirePlayerCommand | null {
  const offer = executiveOffer(view);
  if (!offer) return null;
  return {
    type: "PURSUE_FINALE",
    action: { type: "ACCEPT_CAREER_OFFER", offerId: offer.id },
  };
}

function independentFinale(
  view: PurePlayerProjection,
): WirePlayerCommand | null {
  const labor = view.self.financialDetails.labor.kind;
  return {
    type: "PURSUE_FINALE",
    action:
      labor === "not-working"
        ? { type: "CONFIRM_INDEPENDENCE" }
        : { type: "RESIGN_LABOR" },
  };
}

function financierFinale(view: PurePlayerProjection): WirePlayerCommand | null {
  const card = availableCard(view);
  const quote = card?.marketLoanQuote;
  if (
    card?.action !== "npc-financing" ||
    !quote?.canFund ||
    quote.principalCents < OBJECTIVE_TARGETS.financier.finalePrincipalCents
  ) {
    return null;
  }
  return {
    type: "PURSUE_FINALE",
    action: { type: "FUND_RECURRING_LOAN", opportunityId: card.id },
  };
}

function founderFinale(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
): WirePlayerCommand | null {
  const exit = saleCommand(
    view,
    true,
    OBJECTIVE_TARGETS.founder.exitNetProceedsCents,
  );
  if (exit) return exit;
  const expansion = expansionCommand(
    view,
    OBJECTIVE_TARGETS.founder.finaleInvestmentCents,
  );
  if (expansion) {
    return { type: "PURSUE_FINALE", action: expansion };
  }
  return acquisitionFinale(
    view,
    quotes,
    "business",
    OBJECTIVE_TARGETS.founder.finaleInvestmentCents,
    "bank",
  );
}

function propertyPurchaseFinale(
  view: PurePlayerProjection,
  minimumPriceCents: number,
): WirePlayerCommand | null {
  if (!canSpend(view)) return null;
  for (const offer of (view.self.propertyOffers ?? [])
    .slice()
    .sort((left, right) => left.askingPriceCents - right.askingPriceCents)) {
    if (offer.askingPriceCents < minimumPriceCents) continue;
    const quote = offer.quotes
      .filter(
        (item) =>
          item.canClose &&
          item.cashRequiredCents <= view.self.availableCashCents,
      )
      .sort((left, right) => right.principalCents - left.principalCents)[0];
    if (!quote) continue;
    return {
      type: "PURSUE_FINALE",
      action: {
        type: "BUY_PROPERTY",
        catalogueId: offer.catalogueId,
        principalCents: quote.principalCents,
        rateKind: quote.rateKind,
      },
    };
  }
  return null;
}

function propertySaleFinale(
  view: PurePlayerProjection,
): WirePlayerCommand | null {
  const minimum = OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents;
  for (const item of view.self.propertyManagement ?? []) {
    if (!item.canSell) continue;
    const property = view.self.financialDetails.properties.find(
      (row) => row.id === item.assetId,
    );
    if (
      property &&
      property.ownershipPpm === FULL_OWNERSHIP_PPM &&
      property.marketValueCents >= minimum
    )
      return {
        type: "PURSUE_FINALE",
        action: { type: "SELL_PROPERTY", assetId: item.assetId },
      };
  }
  return null;
}

function dealMakerSaleFinale(
  view: PurePlayerProjection,
): WirePlayerCommand | null {
  const card = availableCard(view);
  const quote = card?.businessExitQuote;
  if (
    !card ||
    !quote ||
    quote.grossConsiderationCents <
      OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents
  ) {
    return null;
  }
  return saleCommand(view, true, 0);
}

function marketFinale(
  view: PurePlayerProjection,
  amountCents: number,
  retainedCashCents = 0,
): WirePlayerCommand | null {
  // The finale keeps its own eligibility, so cash retained for liquidity checks stays unspent.
  if (view.self.availableCashCents - amountCents * 1.01 < retainedCashCents)
    return null;
  const trade = marketTrade(view, amountCents, true, "income-defensive-fund");
  if (!trade) return null;
  return { type: "PURSUE_FINALE", action: trade };
}

function equityAcquisitionFinale(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
  equityCents: number,
): WirePlayerCommand | null {
  const card = availableCard(view);
  if (!card || !wantsPurchase(selectedObjective(view), card)) return null;
  const quote = quotes.find(
    (item) =>
      item.canClose &&
      item.cashRequiredCents <= view.self.availableCashCents &&
      item.askingPriceCents - item.principalCents >= equityCents,
  );
  if (!quote || !factsAcceptable(card)) return null;
  return {
    type: "PURSUE_FINALE",
    action: {
      type: "ACQUIRE_RECURRING_OPPORTUNITY",
      opportunityId: card.id,
      quoteId: quote.id,
    },
  };
}

function acquisitionFinale(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
  kind: "business" | "property" | null,
  minimumPriceCents: number,
  prefer: "bank" | "cash",
): WirePlayerCommand | null {
  const card = availableCard(view);
  if (!card || !factsAcceptable(card)) return null;
  if (kind === "business" && card.action !== "npc-business-purchase")
    return null;
  if (kind === "property" && card.action !== "npc-property-purchase")
    return null;
  if (
    kind === null &&
    card.action !== "npc-business-purchase" &&
    card.action !== "npc-property-purchase"
  ) {
    return null;
  }
  const quote = quotes.find(
    (item) =>
      item.canClose &&
      item.askingPriceCents >= minimumPriceCents &&
      item.cashRequiredCents <= view.self.availableCashCents &&
      (prefer === "cash" ? item.route === "cash" : item.route !== "cash"),
  );
  const selected =
    quote ??
    quotes.find(
      (item) =>
        item.canClose &&
        item.askingPriceCents >= minimumPriceCents &&
        item.cashRequiredCents <= view.self.availableCashCents,
    );
  if (!selected) return null;
  return {
    type: "PURSUE_FINALE",
    action: {
      type: "ACQUIRE_RECURRING_OPPORTUNITY",
      opportunityId: card.id,
      quoteId: selected.id,
    },
  };
}

function cardCommand(
  view: PurePlayerProjection,
  quotes: readonly RecurringAcquisitionQuote[],
  objective: ObjectiveId,
  options: SpotlightPolicyOptions,
): WirePlayerCommand | null {
  const card = availableCard(view);
  if (!card) return null;
  if (
    (card.action === "npc-business-purchase" ||
      card.action === "npc-property-purchase") &&
    wantsPurchase(objective, card)
  ) {
    if (!card.investigated && options.allowInvestigate) {
      if (view.self.availableCashCents >= card.investigationFeeCents) {
        return {
          type: "INVESTIGATE_OPPORTUNITY",
          opportunityId: card.id,
        };
      }
      return null;
    }
    if (card.investigated && factsAcceptable(card) && canSpend(view)) {
      const quote = pickQuote(
        quotes,
        view.self.availableCashCents,
        preferRoute(objective, card.action),
      );
      if (quote) {
        return {
          type: "ACQUIRE_RECURRING_OPPORTUNITY",
          opportunityId: card.id,
          quoteId: quote.id,
        };
      }
    }
    return null;
  }
  if (
    card.action === "npc-financing" &&
    (objective === "financier" ||
      (objective === "independent" && view.currentQuarter >= 6)) &&
    card.marketLoanQuote?.canFund &&
    canSpend(view)
  ) {
    return { type: "FUND_RECURRING_LOAN", opportunityId: card.id };
  }
  if (
    card.action === "npc-business-exit" &&
    objective === "deal-maker" &&
    view.currentQuarter >= 8
  ) {
    return saleCommand(view, false, 1);
  }
  if (card.action === "career") return careerCommand(view, objective);
  if (card.action === "markets" && canSpend(view)) {
    return marketTrade(view, spendable(view), false, null);
  }
  if (card.action === "business-management")
    return expansionCommand(view, null);
  if (card.action === "property-management") {
    return renovateCommand(view) ?? cataloguePurchase(view, objective);
  }
  return null;
}

function progressCommand(
  view: PurePlayerProjection,
  objective: ObjectiveId,
): WirePlayerCommand | null {
  if (wantsCareer(view, objective)) {
    const career = careerCommand(view, objective);
    if (career) return career;
  }
  if (!canSpend(view)) return null;
  if (objective === "wealth-architect") {
    const seed = materialMarketPosition(view);
    if (seed) return seed;
  }
  if (
    objective === "founder" ||
    objective === "executive-owner" ||
    objective === "deal-maker"
  ) {
    const expansion = expansionCommand(view, null);
    if (expansion) return expansion;
  }
  if (objective === "deal-maker") {
    const sale = propertyDisposal(view);
    if (sale) return sale;
  }
  if (
    objective === "property-magnate" ||
    objective === "independent" ||
    objective === "deal-maker" ||
    objective === "wealth-architect"
  ) {
    const property =
      renovateCommand(view) ?? cataloguePurchase(view, objective);
    if (property) return property;
  }
  if (
    objective === "capital-allocator" ||
    objective === "wealth-architect" ||
    objective === "independent" ||
    objective === "executive-owner"
  ) {
    const reserve = liquidityReserve(objective);
    return marketTrade(
      view,
      Math.floor((spendable(view) - reserve) / 2),
      false,
      null,
      reserve,
    );
  }
  return null;
}

/** Wealth Architect needs a material public-market position as one of its three categories. */
function materialMarketPosition(
  view: PurePlayerProjection,
): WirePlayerCommand | null {
  const materialCents = 5_500_000;
  const held = view.self.financialDetails.publicMarkets.reduce(
    (sum, market) => sum + market.valueCents,
    0,
  );
  if (held >= materialCents) return null;
  const reserve = liquidityReserve("wealth-architect");
  if (spendable(view) - reserve < materialCents * 1.01) return null;
  return marketTrade(
    view,
    materialCents - held,
    false,
    "broad-market-fund",
    reserve,
  );
}

/** Cash a seat keeps unspent so its own liquidity check survives ordinary investing. */
function liquidityReserve(objective: ObjectiveId): number {
  if (objective === "wealth-architect")
    return OBJECTIVE_TARGETS["wealth-architect"].liquidCapitalCents;
  if (objective === "executive-owner")
    return OBJECTIVE_TARGETS["executive-owner"].liquidityCents;
  return 0;
}

function wantsPurchase(
  objective: ObjectiveId | null,
  card: RecurringOpportunityView,
): boolean {
  if (objective === null) return false;
  if (card.action === "npc-business-purchase") {
    return (
      objective === "founder" ||
      objective === "deal-maker" ||
      objective === "wealth-architect" ||
      objective === "capital-allocator" ||
      objective === "independent" ||
      objective === "executive-owner"
    );
  }
  if (card.action === "npc-property-purchase") {
    return (
      objective === "property-magnate" ||
      objective === "deal-maker" ||
      objective === "wealth-architect" ||
      objective === "capital-allocator" ||
      objective === "independent"
    );
  }
  return false;
}

function preferRoute(
  objective: ObjectiveId,
  action: RecurringOpportunityView["action"],
): "bank" | "cash" {
  if (objective === "wealth-architect") return "cash";
  if (objective === "founder" || objective === "property-magnate")
    return "bank";
  if (action === "npc-property-purchase") return "bank";
  return "cash";
}

function factsAcceptable(card: RecurringOpportunityView): boolean {
  const facts = card.facts;
  if (!facts) return false;
  if (facts.kind === "business") {
    return (
      facts.annualOperatingProfitCents > 0 &&
      (facts.enterpriseValueCents <= 0 ||
        facts.debtPrincipalCents * 2 <= facts.enterpriseValueCents)
    );
  }
  return facts.scheduledQuarterlyRentCents > 0 && facts.occupancyBps > 0;
}

function pickQuote(
  quotes: readonly RecurringAcquisitionQuote[],
  availableCents: number,
  prefer: "bank" | "cash",
): RecurringAcquisitionQuote | null {
  const closable = quotes.filter(
    (quote) => quote.canClose && quote.cashRequiredCents <= availableCents,
  );
  const rank = (quote: RecurringAcquisitionQuote) => {
    if (prefer === "bank") {
      if (quote.route === "bank-fixed") return 0;
      if (quote.route === "bank-variable") return 1;
      return 2;
    }
    if (quote.route === "cash") return 0;
    if (quote.route === "bank-fixed") return 1;
    return 2;
  };
  return (
    closable.slice().sort((left, right) => {
      const route = rank(left) - rank(right);
      if (route !== 0) return route;
      return left.cashRequiredCents - right.cashRequiredCents;
    })[0] ?? null
  );
}

function saleCommand(
  view: PurePlayerProjection,
  finale: boolean,
  minimumNetCents: number,
): WirePlayerCommand | null {
  const card = availableCard(view);
  const quote = card?.businessExitQuote;
  if (card?.action !== "npc-business-exit" || !quote) return null;
  if (quote.sellerNetCents < minimumNetCents) return null;
  const action = {
    type: "SELL_RECURRING_BUSINESS" as const,
    opportunityId: card.id,
    quoteId: quote.id,
  };
  return finale ? { type: "PURSUE_FINALE", action } : action;
}

function expansionCommand(
  view: PurePlayerProjection,
  minimumCents: number | null,
): Extract<WirePlayerCommand, { type: "EXPAND_BUSINESS" }> | null {
  if (minimumCents === null && !canSpend(view)) return null;
  const asset = view.self.ownedAssets
    ?.filter((item) => item.ownershipPpm === FULL_OWNERSHIP_PPM)
    .sort(
      (left, right) => right.enterpriseValueCents - left.enterpriseValueCents,
    )[0];
  if (!asset) return null;
  const cap = Math.max(
    OPERATING_RULES.businessExpansionCapFloorCents,
    Math.floor(
      (asset.enterpriseValueCents * OPERATING_RULES.businessExpansionCapBps) /
        10_000,
    ),
  );
  const cash = asset.companyCashCents ?? 0;
  const available = view.self.availableCashCents;
  const investment = minimumCents === null ? Math.min(cash, cap) : minimumCents;
  if (investment < MINIMUM_EXPANSION_CENTS || investment > cap) return null;
  if (investment <= cash) {
    return {
      type: "EXPAND_BUSINESS",
      assetId: asset.id,
      investmentCents: investment,
    };
  }
  const contribution = investment - cash;
  if (!canSpend(view) || contribution > available) return null;
  return {
    type: "EXPAND_BUSINESS",
    assetId: asset.id,
    investmentCents: investment,
    ownerContributionCents: contribution,
  };
}
/** Seasoned smaller holdings are sold at the quarterly cadence; finale-size sales stay reserved. */
function propertyDisposal(
  view: PurePlayerProjection,
): WirePlayerCommand | null {
  if (view.currentQuarter < 9 || view.currentQuarter % 3 !== 0) return null;
  const minimum = OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents;
  for (const item of view.self.propertyManagement ?? []) {
    const property = view.self.financialDetails.properties.find(
      (row) => row.id === item.assetId,
    );
    if (
      item.canSell &&
      property &&
      property.ownershipPpm === FULL_OWNERSHIP_PPM &&
      property.marketValueCents < minimum &&
      item.netSaleProceedsCents > 0
    )
      return { type: "SELL_PROPERTY", assetId: item.assetId };
  }
  return null;
}

function renovateCommand(view: PurePlayerProjection): WirePlayerCommand | null {
  const property = view.self.propertyManagement.find(
    (item) => item.canRenovate,
  );
  if (!property) return null;
  return { type: "RENOVATE_PROPERTY", assetId: property.assetId };
}

function cataloguePurchase(
  view: PurePlayerProjection,
  objective: ObjectiveId,
): WirePlayerCommand | null {
  if (!canSpend(view)) return null;
  const owned = view.self.financialDetails.properties.length;
  const limit = objective === "property-magnate" ? 4 : 2;
  if (owned >= limit) return null;
  const reserved =
    objective === "property-magnate"
      ? OBJECTIVE_TARGETS["property-magnate"].finaleAcquisitionCents
      : objective === "deal-maker"
        ? OBJECTIVE_TARGETS["deal-maker"].finaleConsiderationCents
        : Number.MAX_SAFE_INTEGER;
  const offers = (view.self.propertyOffers ?? [])
    .filter((offer) => offer.askingPriceCents < reserved)
    .slice()
    .sort((left, right) => left.askingPriceCents - right.askingPriceCents);
  for (const offer of offers) {
    if (objective === "wealth-architect") {
      const lowLeverage = offer.quotes
        .filter(
          (quote) =>
            quote.canClose &&
            quote.cashRequiredCents <=
              view.self.availableCashCents - liquidityReserve(objective),
        )
        .sort((left, right) => left.principalCents - right.principalCents)[0];
      if (!lowLeverage) continue;
      return {
        type: "BUY_PROPERTY",
        catalogueId: offer.catalogueId,
        principalCents: lowLeverage.principalCents,
        rateKind: lowLeverage.rateKind,
      };
    }
    const fixed = offer.quotes.find(
      (quote) =>
        quote.canClose &&
        quote.rateKind === "fixed" &&
        quote.cashRequiredCents <= view.self.availableCashCents,
    );
    const quote =
      fixed ??
      offer.quotes.find(
        (item) =>
          item.canClose &&
          item.cashRequiredCents <= view.self.availableCashCents,
      );
    if (!quote) continue;
    return {
      type: "BUY_PROPERTY",
      catalogueId: offer.catalogueId,
      principalCents: quote.principalCents,
      rateKind: quote.rateKind,
    };
  }
  return null;
}

function wantsCareer(
  view: PurePlayerProjection,
  objective: ObjectiveId,
): boolean {
  const card = availableCard(view);
  if (card?.action === "career") return true;
  const compensation =
    view.self.financialDetails.annualLaborCompensationCents ?? 0;
  if (objective === "executive-owner" && !isExecutive(view))
    return executiveOffer(view) !== null || compensation < 30_000_000;
  if (objective === "independent" && compensation >= 24_000_000) return false;
  return compensation < 30_000_000;
}
function careerCommand(
  view: PurePlayerProjection,
  objective: ObjectiveId,
): WirePlayerCommand | null {
  const details = view.self.financialDetails;
  if (details.labor.kind === "not-working" && objective !== "independent") {
    const reenter =
      affordableOffers(view).find((offer) => parseOffer(offer.id).reenter) ??
      null;
    if (reenter) {
      return { type: "ACCEPT_CAREER_OFFER", offerId: reenter.id };
    }
  }
  if (objective === "executive-owner" && !isExecutive(view)) {
    const executive = executiveOffer(view);
    if (executive) {
      return { type: "ACCEPT_CAREER_OFFER", offerId: executive.id };
    }
  }
  const current = details.annualLaborCompensationCents ?? 0;
  const upgrades = affordableOffers(view).filter(
    (offer) => offer.annualCompensationCents > current,
  );
  const major = upgrades.find(
    (offer) => parseOffer(offer.id).template === "major",
  );
  if (
    major &&
    view.self.availableCashCents - major.totalCashRequiredCents >=
      details.quarterlyLivingExpenseCents
  ) {
    return { type: "ACCEPT_CAREER_OFFER", offerId: major.id };
  }
  const steady = upgrades.find(
    (offer) =>
      parseOffer(offer.id).template === "steady" &&
      offer.transitionCostCents === 0,
  );
  if (!steady) return null;
  return { type: "ACCEPT_CAREER_OFFER", offerId: steady.id };
}

function isExecutive(view: PurePlayerProjection): boolean {
  const labor = view.self.financialDetails.labor;
  return labor.kind === "employment" && labor.role === "executive";
}

function executiveOffer(view: PurePlayerProjection): CareerOfferView | null {
  return (
    affordableOffers(view).find((offer) => {
      const parsed = parseOffer(offer.id);
      return (
        parsed.template === "executive" &&
        offer.ownershipCostCents > 0 &&
        offer.role === "executive"
      );
    }) ?? null
  );
}

function affordableOffers(
  view: PurePlayerProjection,
): readonly CareerOfferView[] {
  return view.self.financialDetails.careerOffers.filter(
    (offer) =>
      offer.affordable &&
      offer.totalCashRequiredCents <= view.self.availableCashCents,
  );
}

function parseOffer(id: string): {
  template: "steady" | "major" | "executive" | null;
  reenter: boolean;
} {
  const parts = id.split(":");
  const template = parts[2];
  if (
    template !== "steady" &&
    template !== "major" &&
    template !== "executive"
  ) {
    return { template: null, reenter: false };
  }
  return { template, reenter: parts[4] === "not-working" };
}

function marketTrade(
  view: PurePlayerProjection,
  desiredCents: number,
  exact: boolean,
  instrumentId: string | null,
  reserveCents = 0,
): Extract<WirePlayerCommand, { type: "TRADE_PUBLIC_MARKETS" }> | null {
  const markets = view.self.financialDetails.publicMarkets;
  const sample = markets[0];
  if (!sample) return null;
  const cash = exact
    ? view.self.availableCashCents
    : Math.max(0, spendable(view) - reserveCents);
  const buyCents = sizeBuy(cash, sample.tradeFeeBps, desiredCents, exact);
  if (buyCents === null) return null;
  const instrument =
    instrumentId ??
    markets.slice().sort((left, right) => {
      const value = left.valueCents - right.valueCents;
      if (value !== 0) return value;
      return (
        PUBLIC_MARKET_INSTRUMENT_IDS.indexOf(
          left.id as (typeof PUBLIC_MARKET_INSTRUMENT_IDS)[number],
        ) -
        PUBLIC_MARKET_INSTRUMENT_IDS.indexOf(
          right.id as (typeof PUBLIC_MARKET_INSTRUMENT_IDS)[number],
        )
      );
    })[0]?.id;
  if (!instrument) return null;
  return {
    type: "TRADE_PUBLIC_MARKETS",
    trades: [{ instrumentId: instrument, buyCents, sellCents: 0 }],
  };
}

function sizeBuy(
  cashCents: number,
  feeBps: number,
  desiredCents: number,
  exact: boolean,
): number | null {
  const feeFor = (buy: number) => Math.round((buy * feeBps) / 10_000);
  const fits = (buy: number) =>
    buy > 0 && buy % TRADE_UNIT_CENTS === 0 && buy + feeFor(buy) <= cashCents;
  let buy = desiredCents - (desiredCents % TRADE_UNIT_CENTS);
  if (fits(buy)) return buy;
  if (exact) return null;
  const maxBuy = Math.floor((cashCents * 10_000) / (10_000 + feeBps));
  buy = maxBuy - (maxBuy % TRADE_UNIT_CENTS);
  if (!fits(buy) || buy < ORDINARY_TRADE_MINIMUM_CENTS) return null;
  return buy;
}

function spendable(view: PurePlayerProjection): number {
  return Math.max(
    0,
    view.self.availableCashCents -
      view.self.financialDetails.quarterlyLivingExpenseCents,
  );
}
