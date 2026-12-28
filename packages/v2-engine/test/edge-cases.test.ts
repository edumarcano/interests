import {
  type DeedTableCard,
  ECONOMY_CONFIG,
  getMinSealedBid,
  LOAN_DEFAULT_PENALTY,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  STARTER_DEED_TEMPLATES,
  toDeedTableCard,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyClientEvent,
  createLobbyState,
  type GameState,
  projectRoomSnapshot,
  removePlayer,
  resolveExpiredTimers,
  setPlayerConnected,
} from "../src";

const T0 = 1_700_000_000_000;

function requireValue<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

function makeDeckDeed(templateId: string, copy = 1) {
  const template = requireValue(
    STARTER_DEED_TEMPLATES.find((d) => d.id === templateId),
    `deed template ${templateId}`,
  );
  return {
    instanceId: `${template.id}-${copy}`,
    templateId: template.id,
    name: template.name,
    kind: template.kind,
    neighborhood: template.neighborhood,
    cost: template.cost,
    payouts: { ...template.payouts },
    auctionStartPrice: template.auctionStartPrice,
  };
}

function ensureFocalDeed(state: GameState): DeedTableCard {
  if (state.focalCard?.cardKind === "DEED") {
    return state.focalCard;
  }
  const card = toDeedTableCard(makeDeckDeed("rent-duplex"));
  state.focalCard = card;
  state.focalDeedCondition = "STANDARD";
  state.focalDeedInspected = false;
  return card;
}

function passAnyCard(
  state: GameState,
  playerId: string,
  nowMs: number,
): GameState {
  if (state.phase === "REVEAL") {
    return applyClientEvent(
      state,
      state.activePlayerId ?? playerId,
      { type: "DISMISS_REVEAL" },
      nowMs,
    ).state;
  }
  if (state.focalCard?.cardKind === "EVENT") {
    let cur: GameState;
    if (!state.focalCard.interactive) {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_EVENT" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-flash-dip") {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_FLASH_DIP", shares: 0 },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-district-grant") {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-surprise-bill") {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_SURPRISE_BILL", decision: "PAY" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-renovation") {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_RENOVATION", deedId: null },
        nowMs,
      ).state;
    } else {
      cur = applyClientEvent(
        state,
        playerId,
        { type: "SKIP_BUYOUT" },
        nowMs,
      ).state;
    }
    if (cur.phase === "REVEAL") {
      return applyClientEvent(cur, playerId, { type: "DISMISS_REVEAL" }, nowMs)
        .state;
    }
    return cur;
  }
  if (state.focalCard?.cardKind === "DEED") {
    let cur = applyClientEvent(
      state,
      playerId,
      { type: "SEND_TO_AUCTION" },
      nowMs,
    ).state;
    for (const p of cur.players) {
      if (p.id === playerId) continue;
      cur = applyClientEvent(
        cur,
        p.id,
        { type: "SUBMIT_SEALED_BID", amount: null },
        nowMs,
      ).state;
    }
    if (cur.phase === "REVEAL") {
      return applyClientEvent(cur, playerId, { type: "DISMISS_REVEAL" }, nowMs)
        .state;
    }
    return cur;
  }
  return applyClientEvent(state, playerId, { type: "PASS_TURN" }, nowMs).state;
}

function createStartedMatch(playerCount: number, seed = 42): GameState {
  let state = createLobbyState({
    roomCode: "EDGE",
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

describe("starter deck table audit", () => {
  it("satisfies Boom (+2k/+4k), Recession (-2k / flat -4k), and 50% rounded-up min bid across all 16 assets", () => {
    for (const deed of STARTER_DEED_TEMPLATES) {
      expect(deed.payouts.STEADY).toBe(deed.steadyPayout);
      if (deed.kind === "RENTAL") {
        expect(deed.payouts.BOOM).toBe(deed.steadyPayout + 2_000);
        expect(deed.payouts.RECESSION).toBe(deed.steadyPayout - 2_000);
      } else {
        expect(deed.payouts.BOOM).toBe(deed.steadyPayout + 4_000);
        expect(deed.payouts.RECESSION).toBe(-4_000);
      }
      expect(deed.auctionStartPrice).toBe(getMinSealedBid(deed.cost));
    }
  });
});

describe("economy-driven round slip payouts", () => {
  it("pays Boom bonuses and Index dividends accurately", () => {
    let state = createStartedMatch(3, 501);
    state.economySchedule = Array(12).fill("BOOM");
    const rental = makeDeckDeed("rent-duplex"); // steady 4k, boom 6k
    const biz = makeDeckDeed("biz-coffee"); // steady 7k, boom 11k
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 10_000,
      deeds: [rental, biz],
      indexShares: 3,
    };
    state.deedConditions[rental.instanceId] = "STANDARD";
    state.deedConditions[biz.instanceId] = "STANDARD";
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    ensureFocalDeed(state);

    state = passAnyCard(state, "p3", T0);
    const slip = requireValue(
      state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.rentalPayout).toBe(6_000);
    expect(slip.businessPayout).toBe(11_000);
    expect(slip.indexDividend).toBe(3 * ECONOMY_CONFIG.BOOM.indexDividend);
    expect(slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 6_000 + 11_000 + 3_000 - ROUND_LIVING_COST,
    );
  });

  it("applies flat -$4k Recession business losses and auto-liquidates Index Shares if cash drops below $0", () => {
    let state = createStartedMatch(3, 502);
    state.economySchedule = Array(12).fill("RECESSION");
    const biz1 = makeDeckDeed("biz-coffee"); // -$4k
    const biz2 = makeDeckDeed("biz-hotel"); // -$4k
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 2_000,
      deeds: [biz1, biz2],
      indexShares: 2, // $7k each in Recession
    };
    state.deedConditions[biz1.instanceId] = "STANDARD";
    state.deedConditions[biz2.instanceId] = "STANDARD";
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    ensureFocalDeed(state);

    state = passAnyCard(state, "p3", T0);
    const slip = requireValue(
      state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.businessPayout).toBe(-8_000);
    expect(slip.neighborhoodBonus).toBe(4_000); // 2 Downtown businesses
    expect(slip.indexDividend).toBe(0);
    expect(slip.sharesLiquidated).toBe(1); // 2k - 8k + 4k = -2k -> sells 1 share ($7k) -> +5k
    expect(slip.endingCash).toBe(5_000);
    expect(state.players[0]?.indexShares).toBe(1);
  });
});

describe("cross-feature edge cases", () => {
  it("allows requesting and funding a loan mid-auction so a rival can afford a sealed bid", () => {
    let state = createStartedMatch(3, 601);
    const deed = ensureFocalDeed(state);
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 5_000,
      indexShares: 0,
    };

    state = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    expect(
      applyClientEvent(
        state,
        "p2",
        { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice },
        T0 + 1_000,
      ).ok,
    ).toBe(false);

    state = applyClientEvent(
      state,
      "p2",
      { type: "REQUEST_LOAN", principal: 40_000 },
      T0 + 2_000,
    ).state;
    const reqId = requireValue(state.openLoanRequest, "openLoanRequest").id;
    state = applyClientEvent(
      state,
      "p3",
      { type: "FUND_LOAN", loanRequestId: reqId },
      T0 + 3_000,
    ).state;

    state = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice },
      T0 + 4_000,
    ).state;
    const closed = applyClientEvent(
      state,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 4_000,
    ).state;
    expect(closed.players[1]?.deeds.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
  });

  it("blocks rival who locked a sealed bid from lending away committed bid funds", () => {
    let state = createStartedMatch(3, 608);
    const deed50 = makeDeckDeed("rent-triplex"); // min bid $25k
    state.focalCard = toDeedTableCard(deed50);
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 40_000,
      indexShares: 0,
    };

    state = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    state = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: 30_000 },
      T0 + 1_000,
    ).state;

    const req15 = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0 + 1_500,
    ).state;
    const blocked = applyClientEvent(
      req15,
      "p2",
      {
        type: "FUND_LOAN",
        loanRequestId: requireValue(req15.openLoanRequest, "req15").id,
      },
      T0 + 2_000,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("INSUFFICIENT_FUNDS");
    }
  });

  it("settles two same-round loans in creation order with partial default penalty", () => {
    let state = createStartedMatch(3, 604);
    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 25_000,
    };
    state.players[1] = { ...requireValue(state.players[1], "p2"), cash: 0 };
    state.players[2] = { ...requireValue(state.players[2], "p3"), cash: 0 };
    state.loans = [
      {
        id: "loan-1",
        borrowerId: "p1",
        lenderId: "p2",
        principal: 15_000,
        totalDue: 18_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
      {
        id: "loan-2",
        borrowerId: "p1",
        lenderId: "p3",
        principal: 15_000,
        totalDue: 18_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
    ];
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    ensureFocalDeed(state);
    state = passAnyCard(state, "p3", T0);

    expect(state.loans[0]?.status).toBe("REPAID");
    expect(state.loans[1]?.status).toBe("DEFAULTED");
    expect(state.loans[1]?.repaidAmount).toBe(7_000);
    expect(state.players[0]?.cash).toBe(0);
    expect(state.players[0]?.defaultPenalties).toBe(LOAN_DEFAULT_PENALTY);
  });

  it("rejects invalid lobby/start/connection operations and handles unknown viewer cleanly", () => {
    const state = createStartedMatch(3, 606);
    expect(removePlayer(state, "p3").ok).toBe(false);
    expect(addPlayer(state, { id: "p4", name: "Late" }).ok).toBe(false);
    expect(setPlayerConnected(state, "missing", false).ok).toBe(false);
    expect(setPlayerConnected(state, "p1", true).state).toBe(state);

    const snap = projectRoomSnapshot(state, "spectator-unknown");
    expect(snap.myPlayerId).toBeNull();
    expect(snap.mySecretGoal).toBeNull();
    expect(snap.myPrivateDeed).toBeNull();
    expect(snap.myInspectedCondition).toBeNull();
    expect(snap.myRoundSlip).toBeNull();
    expect(snap.players.every((p) => p.secretGoalId === null)).toBe(true);
  });

  it("completes 20 deterministic seeded matches across 3 to 6 players cleanly", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const playerCount = 3 + (seed % 4);
      let state = createStartedMatch(playerCount, seed * 37);
      let clock = T0 + 1_000;
      let steps = 0;

      while (state.phase !== "FINISHED") {
        steps += 1;
        if (steps > 600) throw new Error(`Seed ${seed} stuck`);
        if (state.phase === "TURN") {
          const id = requireValue(state.activePlayerId, "activePlayerId");
          const p = requireValue(
            state.players.find((pl) => pl.id === id),
            "active player",
          );
          if (
            state.focalCard?.cardKind === "DEED" &&
            p.cash >= state.focalCard.cost &&
            steps % 2 === 0
          ) {
            state = applyClientEvent(
              state,
              id,
              { type: "BUY_DEED" },
              clock,
            ).state;
          } else {
            state = passAnyCard(state, id, clock);
          }
          clock += 1_000;
        } else if (state.phase === "REVEAL") {
          state = resolveExpiredTimers(
            state,
            requireValue(state.lastReveal, "lastReveal").endsAtMs,
          );
        } else if (state.phase === "ROUND_SLIP") {
          for (const pl of state.players) {
            state = applyClientEvent(
              state,
              pl.id,
              { type: "READY_NEXT_ROUND" },
              clock,
            ).state;
            if (state.phase !== "ROUND_SLIP") break;
          }
          clock += 100;
        }
      }

      const snap = projectRoomSnapshot(state, "p1");
      expect(snap.standings).toHaveLength(playerCount);
      expect(snap.winnerIds?.length).toBeGreaterThanOrEqual(1);
    }
  });
});
