import { parseClientEvent } from "@interests/v2-protocol";
import {
  createStarterDeck,
  createStarterTableDeck,
  ECONOMY_CONFIG,
  EVENT_CARD_TEMPLATES,
  evaluateSecretGoal,
  getBrokerCut,
  getCashTier,
  getDeedPercentagePrice,
  getEffectiveDeedPayout,
  getLoanTotalDue,
  getMaxRoundsForPlayerCount,
  getMinSealedBid,
  getNeighborhoodBonus,
  getNeighborhoodCounts,
  getVoluntaryDeedSalePrice,
  SECRET_GOAL_IDS,
  STARTER_DEED_TEMPLATES,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";

const baseMetrics = {
  rentalCount: 0,
  businessCount: 0,
  indexShares: 0,
  loansCollectedCount: 0,
  auctionsWonCount: 0,
  cash: 0,
  maxRivalCash: 0,
  unpaidDebt: 0,
  neighborhoodCounts: { DOWNTOWN: 0, HARBOR: 0, MIDTOWN: 0 },
  maxRivalNeighborhoodCounts: { DOWNTOWN: 0, HARBOR: 0, MIDTOWN: 0 },
};

describe("v2-rules", () => {
  it("defines 16 unique starter assets (8 rentals, 8 businesses), 8 events, and 48 mixed table deck cards", () => {
    expect(STARTER_DEED_TEMPLATES).toHaveLength(16);
    expect(
      STARTER_DEED_TEMPLATES.filter((d) => d.kind === "RENTAL"),
    ).toHaveLength(8);
    expect(
      STARTER_DEED_TEMPLATES.filter((d) => d.kind === "BUSINESS"),
    ).toHaveLength(8);

    const uniqueIds = new Set(STARTER_DEED_TEMPLATES.map((d) => d.id));
    expect(uniqueIds.size).toBe(16);

    expect(EVENT_CARD_TEMPLATES).toHaveLength(8);
    expect(new Set(EVENT_CARD_TEMPLATES.map((e) => e.id)).size).toBe(8);

    const deck = createStarterDeck();
    expect(deck).toHaveLength(32);
    expect(new Set(deck.map((d) => d.instanceId)).size).toBe(32);

    const tableDeck = createStarterTableDeck();
    expect(tableDeck).toHaveLength(48);
    expect(tableDeck.filter((c) => c.cardKind === "DEED")).toHaveLength(32);
    expect(tableDeck.filter((c) => c.cardKind === "EVENT")).toHaveLength(16);
    expect(new Set(tableDeck.map((c) => c.instanceId)).size).toBe(48);
  });

  it("assigns every starter asset to one of 3 Neighborhoods and computes +$2k/asset set bonuses", () => {
    const counts = getNeighborhoodCounts(STARTER_DEED_TEMPLATES);
    expect(counts).toEqual({ DOWNTOWN: 6, HARBOR: 5, MIDTOWN: 5 });

    expect(getNeighborhoodBonus([])).toBe(0);
    expect(getNeighborhoodBonus([{ neighborhood: "DOWNTOWN" }])).toBe(0);
    expect(
      getNeighborhoodBonus([
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "HARBOR" },
      ]),
    ).toBe(0);
    expect(
      getNeighborhoodBonus([
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "DOWNTOWN" },
      ]),
    ).toBe(4_000);
    expect(
      getNeighborhoodBonus([
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "HARBOR" },
        { neighborhood: "HARBOR" },
      ]),
    ).toBe(10_000);
  });

  it("matches economy-adjusted payouts, flat -$4k business Recession loss, 50% rounded-up min bid, and 20% Broker Cut", () => {
    const studio = STARTER_DEED_TEMPLATES.find((d) => d.id === "rent-studio");
    expect(studio?.cost).toBe(35_000);
    expect(studio?.payouts).toEqual({
      BOOM: 6_000,
      STEADY: 4_000,
      RECESSION: 2_000,
    });
    expect(studio?.auctionStartPrice).toBe(18_000);

    const logistics = STARTER_DEED_TEMPLATES.find(
      (d) => d.id === "biz-logistics",
    );
    expect(logistics?.cost).toBe(75_000);
    expect(logistics?.payouts).toEqual({
      BOOM: 14_000,
      STEADY: 10_000,
      RECESSION: -4_000,
    });
    expect(logistics?.auctionStartPrice).toBe(38_000);

    expect(getMinSealedBid(35_000)).toBe(18_000);
    expect(getMinSealedBid(40_000)).toBe(20_000);
    expect(getMinSealedBid(45_000)).toBe(23_000);
    expect(getMinSealedBid(65_000)).toBe(33_000);
    expect(getBrokerCut(47_000)).toBe(9_000);
    expect(getBrokerCut(48_000)).toBe(10_000);

    expect(getVoluntaryDeedSalePrice(50_000, "BOOM")).toBe(50_000);
    expect(getVoluntaryDeedSalePrice(50_000, "STEADY")).toBe(40_000);
    expect(getVoluntaryDeedSalePrice(50_000, "RECESSION")).toBe(35_000);
    expect(getDeedPercentagePrice(55_000, 70)).toBe(38_500);

    expect(getCashTier(19_999)).toBe("LOW");
    expect(getCashTier(20_000)).toBe("MID");
    expect(getCashTier(59_999)).toBe("MID");
    expect(getCashTier(60_000)).toBe("HIGH");

    if (!studio) throw new Error("Missing rent-studio");
    expect(getEffectiveDeedPayout(studio, "STEADY", "GEM")).toBe(7_000);
    expect(getEffectiveDeedPayout(studio, "STEADY", "STANDARD")).toBe(4_000);
    expect(getEffectiveDeedPayout(studio, "STEADY", "FLAWED")).toBe(1_000);
  });

  it("maps economy states, player-count round limits, and flat 20% loan totals", () => {
    expect(ECONOMY_CONFIG.BOOM.indexPrice).toBe(13_000);
    expect(ECONOMY_CONFIG.BOOM.indexDividend).toBe(1_000);
    expect(ECONOMY_CONFIG.STEADY.indexPrice).toBe(10_000);
    expect(ECONOMY_CONFIG.STEADY.indexDividend).toBe(1_000);
    expect(ECONOMY_CONFIG.RECESSION.indexPrice).toBe(7_000);
    expect(ECONOMY_CONFIG.RECESSION.indexDividend).toBe(0);

    expect(getMaxRoundsForPlayerCount(3)).toBe(12);
    expect(getMaxRoundsForPlayerCount(4)).toBe(12);
    expect(getMaxRoundsForPlayerCount(5)).toBe(10);
    expect(getMaxRoundsForPlayerCount(6)).toBe(10);
    expect(() => getMaxRoundsForPlayerCount(2)).toThrow();
    expect(() => getMaxRoundsForPlayerCount(7)).toThrow();

    expect(getLoanTotalDue(15_000)).toBe(18_000);
    expect(getLoanTotalDue(25_000)).toBe(30_000);
    expect(getLoanTotalDue(40_000)).toBe(48_000);
  });

  it("evaluates all 6 competitive secret bonus goals accurately at boundaries", () => {
    expect(SECRET_GOAL_IDS).toHaveLength(6);

    // District Mogul: strictly more in any single neighborhood
    expect(
      evaluateSecretGoal("district-mogul", {
        ...baseMetrics,
        neighborhoodCounts: { DOWNTOWN: 2, HARBOR: 0, MIDTOWN: 0 },
        maxRivalNeighborhoodCounts: { DOWNTOWN: 1, HARBOR: 3, MIDTOWN: 1 },
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("district-mogul", {
        ...baseMetrics,
        neighborhoodCounts: { DOWNTOWN: 2, HARBOR: 1, MIDTOWN: 0 },
        maxRivalNeighborhoodCounts: { DOWNTOWN: 2, HARBOR: 1, MIDTOWN: 0 },
      }),
    ).toBe(false);

    // Cash King: strictly more cash than rivals AND $0 unpaid debt
    expect(
      evaluateSecretGoal("cash-king", {
        ...baseMetrics,
        cash: 60_000,
        maxRivalCash: 59_000,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("cash-king", {
        ...baseMetrics,
        cash: 60_000,
        maxRivalCash: 60_000,
        unpaidDebt: 0,
      }),
    ).toBe(false);
    expect(
      evaluateSecretGoal("cash-king", {
        ...baseMetrics,
        cash: 80_000,
        maxRivalCash: 40_000,
        unpaidDebt: 18_000,
      }),
    ).toBe(false);

    // Auction Shark: win >= 3 sealed auctions
    expect(
      evaluateSecretGoal("auction-shark", {
        ...baseMetrics,
        auctionsWonCount: 3,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("auction-shark", {
        ...baseMetrics,
        auctionsWonCount: 2,
      }),
    ).toBe(false);

    // Loan Shark: collect >= 2 loans
    expect(
      evaluateSecretGoal("loan-shark", {
        ...baseMetrics,
        loansCollectedCount: 2,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("loan-shark", {
        ...baseMetrics,
        loansCollectedCount: 1,
      }),
    ).toBe(false);

    // Contrarian: >= 6 index shares AND >= 1 Rental
    expect(
      evaluateSecretGoal("contrarian", {
        ...baseMetrics,
        indexShares: 6,
        rentalCount: 1,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("contrarian", {
        ...baseMetrics,
        indexShares: 6,
        rentalCount: 0,
      }),
    ).toBe(false);

    // Empire Builder: >= 4 assets with >= 1 in every neighborhood
    expect(
      evaluateSecretGoal("empire-builder", {
        ...baseMetrics,
        rentalCount: 2,
        businessCount: 2,
        neighborhoodCounts: { DOWNTOWN: 2, HARBOR: 1, MIDTOWN: 1 },
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("empire-builder", {
        ...baseMetrics,
        rentalCount: 2,
        businessCount: 2,
        neighborhoodCounts: { DOWNTOWN: 2, HARBOR: 2, MIDTOWN: 0 },
      }),
    ).toBe(false);
    expect(
      evaluateSecretGoal("empire-builder", {
        ...baseMetrics,
        rentalCount: 2,
        businessCount: 1,
        neighborhoodCounts: { DOWNTOWN: 1, HARBOR: 1, MIDTOWN: 1 },
      }),
    ).toBe(false);
  });
});

describe("v2-protocol", () => {
  it("parses all valid client events", () => {
    expect(parseClientEvent({ type: "START_MATCH" }).ok).toBe(true);
    expect(
      parseClientEvent({ type: "SELECT_GOAL", goalId: "auction-shark" }).ok,
    ).toBe(true);
    expect(parseClientEvent({ type: "INSPECT_DEED" }).ok).toBe(true);
    expect(parseClientEvent({ type: "BUY_DEED" }).ok).toBe(true);
    expect(parseClientEvent({ type: "SEND_TO_AUCTION" }).ok).toBe(true);
    expect(parseClientEvent({ type: "PASS_TURN" }).ok).toBe(true);
    expect(
      parseClientEvent({ type: "RESOLVE_SURPRISE_BILL", decision: "FREEZE" })
        .ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "RESOLVE_RENOVATION", deedId: "rent-studio-1" })
        .ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "RESOLVE_RENOVATION", deedId: null }).ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "SUBMIT_SEALED_BID", amount: 25_000 }).ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "SUBMIT_SEALED_BID", amount: null }).ok,
    ).toBe(true);
    expect(parseClientEvent({ type: "DISMISS_REVEAL" }).ok).toBe(true);
    expect(parseClientEvent({ type: "HOST_FORCE_ADVANCE" }).ok).toBe(true);
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: 3 }).ok).toBe(
      true,
    );
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: -2 }).ok).toBe(
      true,
    );
    expect(
      parseClientEvent({ type: "SELL_DEED", deedId: "rent-studio-1" }).ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "REQUEST_LOAN", principal: 25_000 }).ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "FUND_LOAN", loanRequestId: "loan-req-1" }).ok,
    ).toBe(true);
    expect(parseClientEvent({ type: "READY_NEXT_ROUND" }).ok).toBe(true);
  });

  it("rejects malformed and removed legacy client events", () => {
    expect(parseClientEvent({ type: "PLACE_BID" }).ok).toBe(false);
    expect(
      parseClientEvent({ type: "SELECT_GOAL", goalId: "landlord" }).ok,
    ).toBe(false);
    expect(parseClientEvent({ type: "SUBMIT_SEALED_BID", amount: 0 }).ok).toBe(
      false,
    );
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: 0 }).ok).toBe(
      false,
    );
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: 1.5 }).ok).toBe(
      false,
    );
    expect(
      parseClientEvent({ type: "REQUEST_LOAN", principal: 20_000 }).ok,
    ).toBe(false);
    expect(parseClientEvent({ type: "BUY_DEED", extra: true }).ok).toBe(false);
    expect(parseClientEvent({ type: "SELL_DEED", deedId: "" }).ok).toBe(false);
    expect(parseClientEvent({ type: "UNKNOWN" }).ok).toBe(false);
  });
});
