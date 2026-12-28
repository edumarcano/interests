import {
  ECONOMY_CONFIG,
  LOAN_DEFAULT_PENALTY,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  STARTER_DEED_TEMPLATES,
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
    cost: template.cost,
    payouts: { ...template.payouts },
    auctionStartPrice: template.auctionStartPrice,
  };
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
  const started = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0);
  if (!started.ok) throw new Error(started.error.message);
  return started.state;
}

describe("starter deck table audit", () => {
  it("satisfies Boom (+2k/+5k), Crunch (-1k/-6k), and 60% auction start across all 16 deeds", () => {
    for (const deed of STARTER_DEED_TEMPLATES) {
      const rDelta = deed.kind === "RENTAL" ? 2_000 : 5_000;
      const cDelta = deed.kind === "RENTAL" ? -1_000 : -6_000;
      expect(deed.payouts.STEADY).toBe(deed.steadyPayout);
      expect(deed.payouts.BOOM).toBe(deed.steadyPayout + rDelta);
      expect(deed.payouts.CRUNCH).toBe(deed.steadyPayout + cDelta);
      expect(deed.auctionStartPrice).toBe(Math.round((deed.cost * 60) / 100));
    }
  });
});

describe("economy-driven round slip payouts", () => {
  it("pays Boom bonuses and Index dividends accurately", () => {
    const state = createStartedMatch(3, 501);
    state.economySchedule = Array(12).fill("BOOM");
    const rental = makeDeckDeed("rent-duplex"); // steady 7k, boom 9k
    const biz = makeDeckDeed("biz-coffee"); // steady 10k, boom 15k
    const p1 = requireValue(state.players[0], "p1");
    state.players[0] = {
      ...p1,
      cash: 10_000,
      deeds: [rental, biz],
      indexShares: 3, // +$1k div each in BOOM
    };
    state.turnIndex = 2;
    state.activePlayerId = "p3";

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    const slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.rentalPayout).toBe(9_000);
    expect(slip.businessPayout).toBe(15_000);
    expect(slip.indexDividend).toBe(3 * ECONOMY_CONFIG.BOOM.indexDividend);
    expect(slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 9_000 + 15_000 + 3_000 - ROUND_LIVING_COST,
    );
  });

  it("applies Crunch penalties and zero Index dividends", () => {
    const state = createStartedMatch(3, 502);
    state.economySchedule = Array(12).fill("CRUNCH");
    const rental = makeDeckDeed("rent-duplex"); // steady 7k, crunch 6k
    const biz = makeDeckDeed("biz-coffee"); // steady 10k, crunch 4k
    const p1 = requireValue(state.players[0], "p1");
    state.players[0] = {
      ...p1,
      cash: 10_000,
      deeds: [rental, biz],
      indexShares: 4, // $0 div in CRUNCH
    };
    state.turnIndex = 2;
    state.activePlayerId = "p3";

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    const slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.rentalPayout).toBe(6_000);
    expect(slip.businessPayout).toBe(4_000);
    expect(slip.indexDividend).toBe(0);
    expect(slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 6_000 + 4_000 - ROUND_LIVING_COST,
    );
  });
});

describe("cross-feature edge cases", () => {
  it("allows requesting and funding a loan mid-auction so a rival can afford to bid", () => {
    let state = createStartedMatch(3, 601);
    const deed = requireValue(state.focalCard, "focalCard");
    const p2 = requireValue(state.players[1], "p2");
    state.players[1] = { ...p2, cash: 10_000, indexShares: 0 };

    state = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    expect(
      applyClientEvent(state, "p2", { type: "PLACE_BID" }, T0 + 1_000).ok,
    ).toBe(false);

    const req = applyClientEvent(
      state,
      "p2",
      { type: "REQUEST_LOAN", principal: 40_000 },
      T0 + 2_000,
    );
    expect(req.ok).toBe(true);
    state = req.state;
    const reqId = requireValue(state.openLoanRequest, "openLoanRequest").id;

    const funded = applyClientEvent(
      state,
      "p3",
      { type: "FUND_LOAN", loanRequestId: reqId },
      T0 + 3_000,
    );
    expect(funded.ok).toBe(true);
    state = funded.state;

    const bid = applyClientEvent(
      state,
      "p2",
      { type: "PLACE_BID" },
      T0 + 4_000,
    );
    expect(bid.ok).toBe(true);
    state = bid.state;
    const auction = requireValue(state.activeAuction, "activeAuction");
    const closed = resolveExpiredTimers(state, auction.endsAtMs);
    expect(closed.players[1]?.deeds.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
  });

  it("clears stale open loan requests when the turn ends", () => {
    let state = createStartedMatch(3, 602);
    state = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    ).state;
    expect(state.openLoanRequest).not.toBeNull();

    state = applyClientEvent(
      state,
      "p1",
      { type: "PASS_TURN" },
      T0 + 100,
    ).state;
    expect(state.openLoanRequest).toBeNull();
  });

  it("settles chained same-round loans in creation order", () => {
    const state = createStartedMatch(3, 603);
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
        principal: 25_000,
        totalDue: 30_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
      {
        id: "loan-2",
        borrowerId: "p2",
        lenderId: "p3",
        principal: 25_000,
        totalDue: 30_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
    ];
    state.turnIndex = 2;
    state.activePlayerId = "p3";

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    // p1: 25k + 5k = 30k -> pays p2 30k -> ends with 0
    // p2: 0 + 5k + 30k = 35k -> pays p3 30k -> ends with 5k
    // p3: 0 + 5k + 30k = 35k
    expect(res.state.loans.every((l) => l.status === "REPAID")).toBe(true);
    expect(res.state.players[0]?.cash).toBe(0);
    expect(res.state.players[1]?.cash).toBe(5_000);
    expect(res.state.players[2]?.cash).toBe(35_000);
  });

  it("handles two loans on the same borrower maturing on the same round with one repaid and one defaulted", () => {
    const state = createStartedMatch(3, 604);
    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 20_000,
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

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    expect(res.state.loans[0]?.status).toBe("REPAID");
    expect(res.state.loans[1]?.status).toBe("DEFAULTED");
    // p1 started with 20k + 5k net = 25k; paid 18k to p2, then remaining 7k to p3
    expect(res.state.loans[1]?.repaidAmount).toBe(7_000);
    expect(res.state.players[0]?.cash).toBe(0);
    expect(res.state.players[0]?.defaultPenalties).toBe(LOAN_DEFAULT_PENALTY);
    expect(res.state.players[1]?.loansCollectedCount).toBe(1);
    expect(res.state.players[2]?.loansCollectedCount).toBe(0);
  });

  it("breaks forced-sale cost ties deterministically by instanceId", () => {
    const state = createStartedMatch(3, 605);
    const copy2 = makeDeckDeed("rent-studio", 2);
    const copy1 = makeDeckDeed("rent-studio", 1);
    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 0,
      deeds: [copy2, copy1], // same cost ($35k)
    };
    state.loans = [
      {
        id: "loan-tie",
        borrowerId: "p1",
        lenderId: "p2",
        principal: 25_000,
        totalDue: 30_000,
        createdRound: 1,
        dueRound: 4,
        status: "ACTIVE",
        repaidAmount: 0,
      },
    ];
    state.turnIndex = 2;
    state.activePlayerId = "p3";

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    const slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.deedsForceSold[0]?.instanceId).toBe("rent-studio-1");
    expect(res.state.players[0]?.deeds.map((d) => d.instanceId)).toEqual([
      "rent-studio-2",
    ]);
  });

  it("rejects invalid lobby/start/connection edge operations without mutating state", () => {
    const state = createStartedMatch(3, 606);
    expect(removePlayer(state, "p3").ok).toBe(false);
    expect(addPlayer(state, { id: "p4", name: "Late" }).ok).toBe(false);
    expect(applyClientEvent(state, "p1", { type: "START_MATCH" }, T0).ok).toBe(
      false,
    );
    expect(setPlayerConnected(state, "missing", false).ok).toBe(false);
    expect(setPlayerConnected(state, "p1", true).state).toBe(state);
    expect(
      applyClientEvent(
        { ...state, focalCard: null },
        "p1",
        { type: "SEND_TO_AUCTION" },
        T0,
      ).ok,
    ).toBe(false);
  });

  it("handles unknown viewer cleanly in projectRoomSnapshot", () => {
    const state = createStartedMatch(3, 607);
    const snap = projectRoomSnapshot(state, "spectator-unknown");
    expect(snap.myPlayerId).toBeNull();
    expect(snap.mySecretGoal).toBeNull();
    expect(snap.players.every((p) => p.secretGoalId === null)).toBe(true);
  });

  it("completes 20 deterministic seeded matches across 3–6 players with zero errors", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const playerCount = 3 + (seed % 4); // 3, 4, 5, 6
      let state = createStartedMatch(playerCount, seed * 37);
      let clock = T0 + 1_000;
      let steps = 0;

      while (state.phase !== "FINISHED") {
        steps += 1;
        if (steps > 400) throw new Error(`Seed ${seed} stuck`);
        if (state.phase === "TURN") {
          const id = requireValue(state.activePlayerId, "activePlayerId");
          const p = requireValue(
            state.players.find((pl) => pl.id === id),
            "active player",
          );
          if (
            state.focalCard &&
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
            state = applyClientEvent(
              state,
              id,
              { type: "PASS_TURN" },
              clock,
            ).state;
          }
          clock += 1_000;
        } else if (state.phase === "ROUND_SLIP") {
          const nextMs = requireValue(
            state.roundSlipEndsAtMs,
            "roundSlipEndsAtMs",
          );
          state = resolveExpiredTimers(state, nextMs);
          clock = nextMs + 100;
        }
      }

      const snap = projectRoomSnapshot(state, "p1");
      expect(snap.standings).toHaveLength(playerCount);
      expect(snap.winnerIds?.length).toBeGreaterThanOrEqual(1);
    }
  });
});
