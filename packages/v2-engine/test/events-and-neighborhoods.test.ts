import {
  BUYOUT_DEFENSE_COST,
  BUYOUT_DURATION_MS,
  BUYOUT_FINDERS_FEE,
  BUYOUT_PREMIUM,
  CREDIT_TIGHTENING_DEBT_FREE_BONUS,
  CREDIT_TIGHTENING_FEE,
  DISTRICT_GRANT_PER_DEED,
  EVENT_CARD_TEMPLATES,
  type EventCardId,
  FLASH_DIP_PRICE,
  PROPERTY_TAX_PER_ASSET,
  RENOVATION_COST,
  RENOVATION_SKIP_BONUS,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  STARTER_DEED_TEMPLATES,
  STARTING_CASH,
  STREET_FAIR_PER_BUSINESS,
  SURPRISE_BILL_COST,
  TABLE_LOG_MAX_ENTRIES,
  toDeedTableCard,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyClientEvent,
  createLobbyState,
  type GameState,
  getNextAlarmMs,
  resolveExpiredTimers,
} from "../src";

const T0 = 1_700_000_000_000;

function requireValue<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

function makeDeed(templateId: string, copy = 1) {
  const t = requireValue(
    STARTER_DEED_TEMPLATES.find((d) => d.id === templateId),
    templateId,
  );
  return {
    instanceId: `${t.id}-${copy}`,
    templateId: t.id,
    name: t.name,
    kind: t.kind,
    neighborhood: t.neighborhood,
    cost: t.cost,
    payouts: { ...t.payouts },
    auctionStartPrice: t.auctionStartPrice,
  };
}

function setFocalEvent(state: GameState, eventId: EventCardId): GameState {
  const next = structuredClone(state);
  const t = requireValue(
    EVENT_CARD_TEMPLATES.find((e) => e.id === eventId),
    eventId,
  );
  next.focalCard = {
    cardKind: "EVENT",
    instanceId: `${t.id}-test`,
    eventId: t.id,
    headline: t.headline,
    categoryLabel: t.categoryLabel,
    description: t.description,
    interactive: t.interactive,
  };
  return next;
}

function createStartedMatch(playerCount = 3, seed = 42): GameState {
  let state = createLobbyState({
    roomCode: "EVTS",
    seed,
    hostPlayer: { id: "p1", name: "Alice" },
  });
  for (let i = 2; i <= playerCount; i += 1) {
    state = addPlayer(state, { id: `p${i}`, name: `P${i}` }).state;
  }
  state = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0).state;
  for (const player of state.players) {
    const goal = player.offeredGoals?.[0];
    if (!goal) throw new Error("Missing goal");
    state = applyClientEvent(
      state,
      player.id,
      { type: "SELECT_GOAL", goalId: goal },
      T0,
    ).state;
  }
  return state;
}

describe("neighborhood set bonus & hidden conditions on Round Slip", () => {
  it("adds +$2k per asset in sets of 2+, plus Gem/Flawed modifiers, and handles Recession flat -$4k business loss", () => {
    const state = createStartedMatch(3, 1);
    state.economySchedule = Array(12).fill("STEADY");
    const d1 = makeDeed("rent-studio"); // DOWNTOWN, $4k steady
    const d2 = makeDeed("rent-townhome"); // DOWNTOWN, $5k steady
    const d3 = makeDeed("rent-cottage"); // HARBOR, $4k steady
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 10_000,
      deeds: [d1, d2, d3],
    };
    state.deedConditions[d1.instanceId] = "GEM"; // +$3k
    state.deedConditions[d2.instanceId] = "FLAWED"; // -$3k
    state.deedConditions[d3.instanceId] = "STANDARD"; // $0

    const b1 = makeDeed("rent-duplex"); // MIDTOWN, $4k steady
    const b2 = makeDeed("rent-triplex"); // MIDTOWN, $5k steady
    const b3 = makeDeed("biz-gym"); // MIDTOWN, $8k steady
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 0,
      deeds: [b1, b2, b3],
    };
    state.deedConditions[b3.instanceId] = "GEM"; // +$3k

    state.turnIndex = 2;
    state.activePlayerId = "p3";
    state.focalCard = toDeedTableCard(makeDeed("biz-hotel", 2));
    // Send p3's deed to auction and pass all to trigger Round Slip
    let cur = applyClientEvent(
      state,
      "p3",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    cur = applyClientEvent(
      cur,
      "p1",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0,
    ).state;
    cur = applyClientEvent(
      cur,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0,
    ).state;
    cur = applyClientEvent(cur, "p3", { type: "DISMISS_REVEAL" }, T0).state;

    const p1Slip = requireValue(
      cur.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    const p2Slip = requireValue(
      cur.lastRoundSlip?.entries.find((e) => e.playerId === "p2"),
      "p2 slip",
    );
    expect(p1Slip.neighborhoodBonus).toBe(4_000);
    expect(p1Slip.conditionAdjustment).toBe(0);
    expect(p1Slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 4_000 + 5_000 + 4_000 + 4_000 - ROUND_LIVING_COST,
    );
    expect(p2Slip.neighborhoodBonus).toBe(6_000);
    expect(p2Slip.conditionAdjustment).toBe(3_000);
    expect(p2Slip.endingCash).toBe(
      ROUND_SALARY + 4_000 + 5_000 + 8_000 + 3_000 + 6_000 - ROUND_LIVING_COST,
    );
  });
});

describe("overhauled 8 Event cards (4 table-wide + 4 active/targeted)", () => {
  it("resolves Property Tax Bill with Index auto-sell then 70% forced asset sale if still negative", () => {
    let state = setFocalEvent(createStartedMatch(), "evt-tax-audit");
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 1_000,
      indexShares: 1, // $10k -> $11k total, pays $6k tax -> $5k left
      deeds: [makeDeed("rent-studio"), makeDeed("biz-coffee")],
    };
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 0,
      indexShares: 0,
      deeds: [makeDeed("rent-cottage")], // $40k -> 70% = $28k forced sale, pays $3k tax -> $25k left
    };

    const res = applyClientEvent(state, "p1", { type: "RESOLVE_EVENT" }, T0);
    expect(res.ok).toBe(true);
    state = res.state;
    expect(state.phase).toBe("REVEAL");
    expect(state.players[0]?.indexShares).toBe(0);
    expect(state.players[0]?.cash).toBe(
      1_000 + 10_000 - 2 * PROPERTY_TAX_PER_ASSET,
    );
    expect(state.players[1]?.deeds).toHaveLength(0);
    expect(state.players[1]?.cash).toBe(28_000 - PROPERTY_TAX_PER_ASSET);
  });

  it("resolves Credit Tightening and Street Festival cleanly", () => {
    let s1 = setFocalEvent(createStartedMatch(), "evt-credit-squeeze");
    s1.loans = [
      {
        id: "loan-1",
        borrowerId: "p2",
        lenderId: "p1",
        principal: 15_000,
        totalDue: 18_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
    ];
    s1 = applyClientEvent(s1, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s1.players[0]?.cash).toBe(
      STARTING_CASH + CREDIT_TIGHTENING_DEBT_FREE_BONUS,
    );
    expect(s1.players[1]?.cash).toBe(STARTING_CASH - CREDIT_TIGHTENING_FEE);
    expect(s1.players[2]?.cash).toBe(
      STARTING_CASH + CREDIT_TIGHTENING_DEBT_FREE_BONUS,
    );

    let s2 = setFocalEvent(createStartedMatch(), "evt-street-fair");
    s2.players[0] = {
      ...requireValue(s2.players[0], "p1"),
      cash: 10_000,
      deeds: [makeDeed("biz-coffee"), makeDeed("biz-gym")],
    };
    s2 = applyClientEvent(s2, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s2.players[0]?.cash).toBe(10_000 + 2 * STREET_FAIR_PER_BUSINESS);
  });

  it("resolves Surprise Bill (Pay $8k or Freeze highest-paying asset for Round Slip)", () => {
    // Must pay when owning 0 assets
    const noAsset = setFocalEvent(createStartedMatch(), "evt-surprise-bill");
    const badFreeze = applyClientEvent(
      noAsset,
      "p1",
      { type: "RESOLVE_SURPRISE_BILL", decision: "FREEZE" },
      T0,
    );
    expect(badFreeze.ok).toBe(false);
    const paid = applyClientEvent(
      noAsset,
      "p1",
      { type: "RESOLVE_SURPRISE_BILL", decision: "PAY" },
      T0,
    );
    expect(paid.ok).toBe(true);
    expect(paid.state.players[0]?.cash).toBe(
      STARTING_CASH - SURPRISE_BILL_COST,
    );

    // Freeze picks highest-paying asset and skips its payout on Round Slip
    let freezeState = setFocalEvent(createStartedMatch(), "evt-surprise-bill");
    freezeState.economySchedule = Array(12).fill("STEADY");
    const low = makeDeed("rent-studio"); // $4k
    const high = makeDeed("biz-hotel"); // $10k
    freezeState.players[0] = {
      ...requireValue(freezeState.players[0], "p1"),
      cash: 10_000,
      deeds: [low, high],
    };
    freezeState = applyClientEvent(
      freezeState,
      "p1",
      { type: "RESOLVE_SURPRISE_BILL", decision: "FREEZE" },
      T0,
    ).state;
    expect(freezeState.players[0]?.frozenDeedIds).toEqual([high.instanceId]);
    freezeState = applyClientEvent(
      freezeState,
      "p1",
      { type: "DISMISS_REVEAL" },
      T0,
    ).state;
    // Skip p2 and p3 into Round Slip
    freezeState.turnIndex = 2;
    freezeState.activePlayerId = "p3";
    freezeState.focalCard = null;
    freezeState = applyClientEvent(
      freezeState,
      "p3",
      { type: "PASS_TURN" },
      T0,
    ).state;
    const p1Slip = requireValue(
      freezeState.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(p1Slip.frozenDeedNames).toEqual([high.name]);
    expect(p1Slip.businessPayout).toBe(0);
    expect(p1Slip.rentalPayout).toBe(4_000);
    expect(freezeState.players[0]?.frozenDeedIds).toEqual([]);
  });

  it("resolves Renovation Offer (upgrade Flawed -> Standard -> Gem, hide tier in public log, or Skip +$4k)", () => {
    const base = setFocalEvent(createStartedMatch(), "evt-renovation");
    const asset = makeDeed("rent-studio");
    base.players[0] = {
      ...requireValue(base.players[0], "p1"),
      cash: 25_000,
      deeds: [asset],
    };
    base.deedConditions[asset.instanceId] = "FLAWED";

    const upgraded = applyClientEvent(
      base,
      "p1",
      { type: "RESOLVE_RENOVATION", deedId: asset.instanceId },
      T0,
    );
    expect(upgraded.ok).toBe(true);
    expect(upgraded.state.deedConditions[asset.instanceId]).toBe("STANDARD");
    expect(upgraded.state.players[0]?.cash).toBe(25_000 - RENOVATION_COST);
    const logText =
      upgraded.state.recentLog[upgraded.state.recentLog.length - 1]?.text ?? "";
    expect(logText.toLowerCase()).not.toContain("standard");
    expect(logText.toLowerCase()).not.toContain("gem");

    // Upgrading an already-GEM asset is rejected
    const gemBase = structuredClone(base);
    gemBase.deedConditions[asset.instanceId] = "GEM";
    const gemRejected = applyClientEvent(
      gemBase,
      "p1",
      { type: "RESOLVE_RENOVATION", deedId: asset.instanceId },
      T0,
    );
    expect(gemRejected.ok).toBe(false);
    if (!gemRejected.ok) {
      expect(gemRejected.error.code).toBe("DEED_ALREADY_GEM");
    }

    // Skip gives +$4k
    const skipped = applyClientEvent(
      base,
      "p1",
      { type: "RESOLVE_RENOVATION", deedId: null },
      T0,
    );
    expect(skipped.ok).toBe(true);
    expect(skipped.state.players[0]?.cash).toBe(25_000 + RENOVATION_SKIP_BONUS);
  });

  it("handles Flash Market Dip and Neighborhood Grant (+$4k/asset)", () => {
    const dip = setFocalEvent(createStartedMatch(), "evt-flash-dip");
    dip.players[0] = { ...requireValue(dip.players[0], "p1"), cash: 15_000 };
    const bought = applyClientEvent(
      dip,
      "p1",
      { type: "RESOLVE_FLASH_DIP", shares: 2 },
      T0,
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.players[0]?.cash).toBe(15_000 - 2 * FLASH_DIP_PRICE);
    expect(bought.state.players[0]?.indexShares).toBe(2);

    let grant = setFocalEvent(createStartedMatch(), "evt-district-grant");
    grant.players[0] = {
      ...requireValue(grant.players[0], "p1"),
      cash: 0,
      deeds: [makeDeed("rent-cottage"), makeDeed("biz-auto")],
    };
    grant.players[1] = {
      ...requireValue(grant.players[1], "p2"),
      cash: 0,
      deeds: [makeDeed("rent-quad")],
    };
    grant = applyClientEvent(
      grant,
      "p1",
      { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "HARBOR" },
      T0,
    ).state;
    expect(grant.players[0]?.cash).toBe(2 * DISTRICT_GRANT_PER_DEED);
    expect(grant.players[1]?.cash).toBe(1 * DISTRICT_GRANT_PER_DEED);
  });

  it("handles Hostile Buyout skip (+$8k), accept, defend, and 20s timeout into REVEAL", () => {
    const targetDeed = makeDeed("rent-studio");

    const skipBase = setFocalEvent(createStartedMatch(), "evt-buyout-offer");
    const skipped = applyClientEvent(
      skipBase,
      "p1",
      { type: "SKIP_BUYOUT" },
      T0,
    );
    expect(skipped.ok).toBe(true);
    expect(skipped.state.players[0]?.cash).toBe(
      STARTING_CASH + BUYOUT_FINDERS_FEE,
    );
    expect(skipped.state.phase).toBe("REVEAL");

    const buyoutBase = setFocalEvent(createStartedMatch(), "evt-buyout-offer");
    buyoutBase.players[0] = {
      ...requireValue(buyoutBase.players[0], "p1"),
      cash: 60_000,
    };
    buyoutBase.players[1] = {
      ...requireValue(buyoutBase.players[1], "p2"),
      cash: 15_000,
      deeds: [targetDeed],
    };

    const initiated = applyClientEvent(
      buyoutBase,
      "p1",
      {
        type: "INITIATE_BUYOUT",
        targetPlayerId: "p2",
        deedId: targetDeed.instanceId,
      },
      T0,
    );
    expect(initiated.ok).toBe(true);
    expect(initiated.state.phase).toBe("BUYOUT");
    expect(getNextAlarmMs(initiated.state)).toBe(T0 + BUYOUT_DURATION_MS);

    const accepted = applyClientEvent(
      initiated.state,
      "p2",
      { type: "RESPOND_BUYOUT", decision: "ACCEPT" },
      T0 + 1_000,
    );
    expect(accepted.state.phase).toBe("REVEAL");
    expect(accepted.state.players[0]?.cash).toBe(
      60_000 - (targetDeed.cost + BUYOUT_PREMIUM),
    );
    expect(accepted.state.players[1]?.cash).toBe(
      15_000 + targetDeed.cost + BUYOUT_PREMIUM,
    );

    const defended = applyClientEvent(
      initiated.state,
      "p2",
      { type: "RESPOND_BUYOUT", decision: "DEFEND" },
      T0 + 1_000,
    );
    expect(defended.state.phase).toBe("REVEAL");
    expect(defended.state.players[1]?.cash).toBe(15_000 - BUYOUT_DEFENSE_COST);

    const timedOutDefend = resolveExpiredTimers(
      initiated.state,
      T0 + BUYOUT_DURATION_MS,
    );
    expect(timedOutDefend.players[1]?.cash).toBe(15_000 - BUYOUT_DEFENSE_COST);

    const poorTarget = structuredClone(initiated.state);
    poorTarget.players[1] = {
      ...requireValue(poorTarget.players[1], "p2"),
      cash: 5_000,
    };
    const timedOutAccept = resolveExpiredTimers(
      poorTarget,
      T0 + BUYOUT_DURATION_MS,
    );
    expect(timedOutAccept.players[0]?.deeds).toHaveLength(1);
    expect(timedOutAccept.players[1]?.deeds).toHaveLength(0);
  });

  it("caps recentLog at 25 entries", () => {
    let loopState = createStartedMatch();
    for (let i = 0; i < 40; i += 1) {
      if (loopState.phase === "ROUND_SLIP") {
        loopState = applyClientEvent(
          loopState,
          "p1",
          { type: "HOST_FORCE_ADVANCE" },
          T0,
        ).state;
      } else if (loopState.phase === "TURN") {
        loopState = applyClientEvent(
          loopState,
          "p1",
          { type: "HOST_FORCE_ADVANCE" },
          T0,
        ).state;
      } else if (loopState.phase === "REVEAL") {
        loopState = applyClientEvent(
          loopState,
          "p1",
          { type: "HOST_FORCE_ADVANCE" },
          T0,
        ).state;
      }
    }
    expect(loopState.recentLog.length).toBe(TABLE_LOG_MAX_ENTRIES);
  });
});
