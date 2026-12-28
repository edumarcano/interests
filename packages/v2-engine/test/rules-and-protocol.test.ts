import { parseClientEvent } from "@interests/v2-protocol";
import {
  createStarterDeck,
  createStarterTableDeck,
  ECONOMY_CONFIG,
  EVENT_CARD_TEMPLATES,
  evaluateSecretGoal,
  getDeedPercentagePrice,
  getLoanTotalDue,
  getMaxRoundsForPlayerCount,
  getNeighborhoodBonus,
  getNeighborhoodCounts,
  SECRET_GOAL_IDS,
  STARTER_DEED_TEMPLATES,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";

describe("v2-rules", () => {
  it("defines 16 unique starter deeds (8 rentals, 8 businesses), 8 events, and 48 mixed table deck cards", () => {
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

  it("assigns every starter deed to one of the 3 Neighborhoods and computes set bonuses", () => {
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
    ).toBe(6_000);
    expect(
      getNeighborhoodBonus([
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "DOWNTOWN" },
        { neighborhood: "HARBOR" },
        { neighborhood: "HARBOR" },
      ]),
    ).toBe(15_000);
  });

  it("matches economy-adjusted payouts and 60% auction start price for starter deeds", () => {
    const studio = STARTER_DEED_TEMPLATES.find((d) => d.id === "rent-studio");
    expect(studio?.cost).toBe(35_000);
    expect(studio?.payouts).toEqual({
      BOOM: 8_000,
      STEADY: 6_000,
      CRUNCH: 5_000,
    });
    expect(studio?.auctionStartPrice).toBe(21_000);

    const logistics = STARTER_DEED_TEMPLATES.find(
      (d) => d.id === "biz-logistics",
    );
    expect(logistics?.cost).toBe(75_000);
    expect(logistics?.payouts).toEqual({
      BOOM: 19_000,
      STEADY: 14_000,
      CRUNCH: 8_000,
    });
    expect(logistics?.auctionStartPrice).toBe(45_000);

    expect(getDeedPercentagePrice(55_000, 70)).toBe(38_500);
    expect(getDeedPercentagePrice(55_000, 80)).toBe(44_000);
  });

  it("maps economy states, player-count round limits, and flat 20% loan totals", () => {
    expect(ECONOMY_CONFIG.BOOM.indexPrice).toBe(13_000);
    expect(ECONOMY_CONFIG.BOOM.indexDividend).toBe(1_000);
    expect(ECONOMY_CONFIG.STEADY.indexPrice).toBe(10_000);
    expect(ECONOMY_CONFIG.STEADY.indexDividend).toBe(1_000);
    expect(ECONOMY_CONFIG.CRUNCH.indexPrice).toBe(7_000);
    expect(ECONOMY_CONFIG.CRUNCH.indexDividend).toBe(0);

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

  it("evaluates all 6 secret bonus goals accurately at boundaries", () => {
    expect(SECRET_GOAL_IDS).toHaveLength(6);

    expect(
      evaluateSecretGoal("landlord", {
        rentalCount: 3,
        businessCount: 0,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("landlord", {
        rentalCount: 2,
        businessCount: 2,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(false);

    expect(
      evaluateSecretGoal("builder", {
        rentalCount: 0,
        businessCount: 2,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("builder", {
        rentalCount: 0,
        businessCount: 1,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(false);

    expect(
      evaluateSecretGoal("index-investor", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 6,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("index-investor", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 5,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(false);

    expect(
      evaluateSecretGoal("banker", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 0,
        loansCollectedCount: 2,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("banker", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 0,
        loansCollectedCount: 1,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(false);

    expect(
      evaluateSecretGoal("cash-cushion", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 60_000,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("cash-cushion", {
        rentalCount: 0,
        businessCount: 0,
        indexShares: 0,
        loansCollectedCount: 0,
        cash: 60_000,
        unpaidDebt: 18_000,
      }),
    ).toBe(false);

    expect(
      evaluateSecretGoal("balanced-portfolio", {
        rentalCount: 1,
        businessCount: 1,
        indexShares: 3,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(true);
    expect(
      evaluateSecretGoal("balanced-portfolio", {
        rentalCount: 1,
        businessCount: 1,
        indexShares: 2,
        loansCollectedCount: 0,
        cash: 0,
        unpaidDebt: 0,
      }),
    ).toBe(false);
  });
});

describe("v2-protocol", () => {
  it("parses all valid client events", () => {
    expect(parseClientEvent({ type: "START_MATCH" }).ok).toBe(true);
    expect(parseClientEvent({ type: "BUY_DEED" }).ok).toBe(true);
    expect(parseClientEvent({ type: "SEND_TO_AUCTION" }).ok).toBe(true);
    expect(parseClientEvent({ type: "PASS_TURN" }).ok).toBe(true);
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: 3 }).ok).toBe(
      true,
    );
    expect(parseClientEvent({ type: "TRADE_INDEX", deltaShares: -2 }).ok).toBe(
      true,
    );
    expect(
      parseClientEvent({ type: "SELL_DEED", deedId: "rent-studio-1" }).ok,
    ).toBe(true);
    expect(parseClientEvent({ type: "PLACE_BID" }).ok).toBe(true);
    expect(
      parseClientEvent({ type: "REQUEST_LOAN", principal: 25_000 }).ok,
    ).toBe(true);
    expect(
      parseClientEvent({ type: "FUND_LOAN", loanRequestId: "loan-req-1" }).ok,
    ).toBe(true);
    expect(parseClientEvent({ type: "READY_NEXT_ROUND" }).ok).toBe(true);
  });

  it("rejects malformed client events", () => {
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
