import {
  BUYOUT_DEFENSE_COST,
  BUYOUT_DURATION_MS,
  BUYOUT_FINDERS_FEE,
  BUYOUT_PREMIUM,
  DEBT_FREE_BONUS,
  DISTRICT_GRANT_PER_DEED,
  EVENT_CARD_TEMPLATES,
  type EventCardId,
  FLASH_DIP_PRICE,
  MARKET_RALLY_PER_SHARE,
  ROOF_REPAIR_PER_RENTAL,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  STARTER_DEED_TEMPLATES,
  STREET_FAIR_PER_BUSINESS,
  TABLE_LOG_MAX_ENTRIES,
  TAX_REFUND_AMOUNT,
  TURN_AFK_TIMEOUT_MS,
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
  const started = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0);
  if (!started.ok) throw new Error(started.error.message);
  return started.state;
}

describe("neighborhood set bonus on Round Slip", () => {
  it("adds +$3k per deed in any Neighborhood where a player owns 2+ deeds", () => {
    const state = createStartedMatch(3, 1);
    state.economySchedule = Array(12).fill("STEADY");
    // 2 Downtown rentals (rent-studio $6k, rent-townhome $7k) + 1 Harbor rental (rent-cottage $7k)
    const p1 = requireValue(state.players[0], "p1");
    state.players[0] = {
      ...p1,
      cash: 10_000,
      deeds: [
        makeDeed("rent-studio"), // DOWNTOWN
        makeDeed("rent-townhome"), // DOWNTOWN
        makeDeed("rent-cottage"), // HARBOR (only 1 -> no bonus)
      ],
    };
    // 3 Midtown deeds
    const p2 = requireValue(state.players[1], "p2");
    state.players[1] = {
      ...p2,
      cash: 0,
      deeds: [
        makeDeed("rent-duplex"), // MIDTOWN
        makeDeed("rent-triplex"), // MIDTOWN
        makeDeed("biz-gym"), // MIDTOWN
      ],
    };
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    state.focalCard = toDeedTableCard(makeDeed("biz-hotel", 2));

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    const p1Slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    const p2Slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p2"),
      "p2 slip",
    );
    expect(p1Slip.neighborhoodBonus).toBe(6_000);
    expect(p1Slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 6_000 + 7_000 + 7_000 + 6_000 - ROUND_LIVING_COST,
    );
    expect(p2Slip.neighborhoodBonus).toBe(9_000);
    expect(p2Slip.endingCash).toBe(
      ROUND_SALARY + 7_000 + 8_000 + 11_000 + 9_000 - ROUND_LIVING_COST,
    );
  });
});

describe("mixed table deck Event cards", () => {
  it("blocks PASS_TURN, BUY_DEED, and SEND_TO_AUCTION on Event cards", () => {
    const state = setFocalEvent(createStartedMatch(), "evt-roof-repair");
    for (const type of ["PASS_TURN", "BUY_DEED", "SEND_TO_AUCTION"] as const) {
      const res = applyClientEvent(state, "p1", { type }, T0);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("NOT_DEED_CARD");
    }
  });

  it("resolves Roof & Plumbing Bill by using cash then auto-selling Index Shares without forcing deed sales", () => {
    let state = setFocalEvent(createStartedMatch(), "evt-roof-repair");
    state.economySchedule = Array(12).fill("STEADY"); // index = $10k
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 2_000,
      indexShares: 1, // liquidates 1 share -> $12k cash -> pays $8k bill -> $4k left
      deeds: [makeDeed("rent-studio"), makeDeed("rent-duplex")],
    };
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 1_000,
      indexShares: 0, // can only pay $1k, keeps deed!
      deeds: [makeDeed("rent-cottage")],
    };

    const res = applyClientEvent(state, "p1", { type: "RESOLVE_EVENT" }, T0);
    expect(res.ok).toBe(true);
    state = res.state;
    expect(state.players[0]?.indexShares).toBe(0);
    expect(state.players[0]?.cash).toBe(
      2_000 + 10_000 - 2 * ROOF_REPAIR_PER_RENTAL,
    );
    expect(state.players[0]?.deeds).toHaveLength(2);
    expect(state.players[1]?.cash).toBe(0);
    expect(state.players[1]?.deeds).toHaveLength(1);
    expect(state.activePlayerId).toBe("p2");
  });

  it("resolves Street Festival, Tax Refund (including ties), Market Rally, and Clean Balance Sheet", () => {
    // Street Festival
    let s1 = setFocalEvent(createStartedMatch(), "evt-street-fair");
    s1.players[0] = {
      ...requireValue(s1.players[0], "p1"),
      cash: 10_000,
      deeds: [makeDeed("biz-coffee"), makeDeed("biz-gym")],
    };
    s1 = applyClientEvent(s1, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s1.players[0]?.cash).toBe(10_000 + 2 * STREET_FAIR_PER_BUSINESS);

    // Small-Business Rebate (tie between p1 and p3)
    let s2 = setFocalEvent(createStartedMatch(), "evt-tax-refund");
    s2.players[0] = { ...requireValue(s2.players[0], "p1"), cash: 5_000 };
    s2.players[1] = { ...requireValue(s2.players[1], "p2"), cash: 20_000 };
    s2.players[2] = { ...requireValue(s2.players[2], "p3"), cash: 5_000 };
    s2 = applyClientEvent(s2, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s2.players[0]?.cash).toBe(5_000 + TAX_REFUND_AMOUNT);
    expect(s2.players[1]?.cash).toBe(20_000);
    expect(s2.players[2]?.cash).toBe(5_000 + TAX_REFUND_AMOUNT);

    // Index Dividend Surprise
    let s3 = setFocalEvent(createStartedMatch(), "evt-market-rally");
    s3.players[0] = {
      ...requireValue(s3.players[0], "p1"),
      cash: 0,
      indexShares: 3,
    };
    s3 = applyClientEvent(s3, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s3.players[0]?.cash).toBe(3 * MARKET_RALLY_PER_SHARE);

    // Clean Balance Sheet
    let s4 = setFocalEvent(createStartedMatch(), "evt-debt-free");
    s4.loans = [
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
    s4 = applyClientEvent(s4, "p1", { type: "RESOLVE_EVENT" }, T0).state;
    expect(s4.players[0]?.cash).toBe(50_000 + DEBT_FREE_BONUS); // lender is debt-free!
    expect(s4.players[1]?.cash).toBe(50_000); // borrower has unpaid loan
    expect(s4.players[2]?.cash).toBe(50_000 + DEBT_FREE_BONUS);
  });

  it("handles Flash Market Dip (0–3 shares at $6k) and Neighborhood Grant", () => {
    const dip = setFocalEvent(createStartedMatch(), "evt-flash-dip");
    dip.players[0] = { ...requireValue(dip.players[0], "p1"), cash: 15_000 };
    const tooMany = applyClientEvent(
      dip,
      "p1",
      { type: "RESOLVE_FLASH_DIP", shares: 3 },
      T0,
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error.code).toBe("INSUFFICIENT_FUNDS");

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
      deeds: [makeDeed("rent-cottage"), makeDeed("biz-auto")], // 2 HARBOR
    };
    grant.players[1] = {
      ...requireValue(grant.players[1], "p2"),
      cash: 0,
      deeds: [makeDeed("rent-quad")], // 1 HARBOR
    };
    grant = applyClientEvent(
      grant,
      "p1",
      { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "HARBOR" },
      T0,
    ).state;
    expect(grant.players[0]?.cash).toBe(2 * DISTRICT_GRANT_PER_DEED);
    expect(grant.players[1]?.cash).toBe(1 * DISTRICT_GRANT_PER_DEED);
    expect(grant.players[2]?.cash).toBe(50_000);
  });

  it("handles Hostile Buyout skip, accept, defend, and 15s timeout rules", () => {
    const targetDeed = makeDeed("rent-studio"); // cost $35k -> offer $45k

    // Skip gives +$10k Finder's Fee
    const skipBase = setFocalEvent(createStartedMatch(), "evt-buyout-offer");
    const skipped = applyClientEvent(
      skipBase,
      "p1",
      { type: "SKIP_BUYOUT" },
      T0,
    );
    expect(skipped.ok).toBe(true);
    expect(skipped.state.players[0]?.cash).toBe(50_000 + BUYOUT_FINDERS_FEE);

    // Setup for active buyout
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

    // Wrong player cannot respond
    const wrongResponder = applyClientEvent(
      initiated.state,
      "p3",
      { type: "RESPOND_BUYOUT", decision: "DEFEND" },
      T0 + 1_000,
    );
    expect(wrongResponder.ok).toBe(false);
    if (!wrongResponder.ok) {
      expect(wrongResponder.error.code).toBe("NOT_BUYOUT_TARGET");
    }

    // Accept transfers deed + offer price ($45k)
    const accepted = applyClientEvent(
      initiated.state,
      "p2",
      { type: "RESPOND_BUYOUT", decision: "ACCEPT" },
      T0 + 1_000,
    );
    expect(accepted.ok).toBe(true);
    expect(accepted.state.phase).toBe("TURN");
    expect(accepted.state.players[0]?.cash).toBe(
      60_000 - (targetDeed.cost + BUYOUT_PREMIUM),
    );
    expect(accepted.state.players[0]?.deeds.map((d) => d.instanceId)).toEqual([
      targetDeed.instanceId,
    ]);
    expect(accepted.state.players[1]?.cash).toBe(
      15_000 + targetDeed.cost + BUYOUT_PREMIUM,
    );
    expect(accepted.state.players[1]?.deeds).toHaveLength(0);

    // Defend keeps deed and deducts $10k
    const defended = applyClientEvent(
      initiated.state,
      "p2",
      { type: "RESPOND_BUYOUT", decision: "DEFEND" },
      T0 + 1_000,
    );
    expect(defended.ok).toBe(true);
    expect(defended.state.players[0]?.cash).toBe(60_000);
    expect(defended.state.players[1]?.cash).toBe(15_000 - BUYOUT_DEFENSE_COST);
    expect(defended.state.players[1]?.deeds.map((d) => d.instanceId)).toEqual([
      targetDeed.instanceId,
    ]);

    // Timeout with >= $10k auto-defends
    const timedOutDefend = resolveExpiredTimers(
      initiated.state,
      T0 + BUYOUT_DURATION_MS,
    );
    expect(timedOutDefend.players[1]?.cash).toBe(15_000 - BUYOUT_DEFENSE_COST);
    expect(timedOutDefend.players[1]?.deeds).toHaveLength(1);

    // Timeout with < $10k auto-accepts buyout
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
    expect(timedOutAccept.players[1]?.cash).toBe(
      5_000 + targetDeed.cost + BUYOUT_PREMIUM,
    );
  });

  it("auto-resolves non-choice events on 45s AFK timeout and caps recentLog at 25 entries", () => {
    const s = setFocalEvent(createStartedMatch(), "evt-debt-free");
    const afterAfk = resolveExpiredTimers(s, T0 + TURN_AFK_TIMEOUT_MS);
    expect(afterAfk.players[0]?.cash).toBe(50_000 + DEBT_FREE_BONUS);
    expect(afterAfk.activePlayerId).toBe("p2");

    // Generate > 25 log entries across turns
    let loopState = createStartedMatch();
    let clock = T0 + 1_000;
    for (let i = 0; i < 40; i += 1) {
      if (loopState.phase === "ROUND_SLIP") {
        loopState = resolveExpiredTimers(
          loopState,
          requireValue(loopState.roundSlipEndsAtMs, "roundSlipEndsAtMs"),
        );
        clock = (loopState.turnEndsAtMs ?? clock) - TURN_AFK_TIMEOUT_MS + 100;
      }
      if (loopState.phase === "TURN") {
        const id = requireValue(loopState.activePlayerId, "active");
        const card = loopState.focalCard;
        if (card?.cardKind === "EVENT") {
          if (!card.interactive) {
            loopState = applyClientEvent(
              loopState,
              id,
              { type: "RESOLVE_EVENT" },
              clock,
            ).state;
          } else if (card.eventId === "evt-flash-dip") {
            loopState = applyClientEvent(
              loopState,
              id,
              { type: "RESOLVE_FLASH_DIP", shares: 0 },
              clock,
            ).state;
          } else if (card.eventId === "evt-district-grant") {
            loopState = applyClientEvent(
              loopState,
              id,
              { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
              clock,
            ).state;
          } else {
            loopState = applyClientEvent(
              loopState,
              id,
              { type: "SKIP_BUYOUT" },
              clock,
            ).state;
          }
        } else {
          loopState = applyClientEvent(
            loopState,
            id,
            { type: "PASS_TURN" },
            clock,
          ).state;
        }
        clock += 100;
      }
    }
    expect(loopState.recentLog.length).toBe(TABLE_LOG_MAX_ENTRIES);
  });
});
