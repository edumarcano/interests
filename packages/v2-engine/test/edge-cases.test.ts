import {
  type DeedTableCard,
  ECONOMY_CONFIG,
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
  return card;
}

function passAnyCard(
  state: GameState,
  playerId: string,
  nowMs: number,
): GameState {
  if (state.focalCard?.cardKind === "EVENT") {
    if (!state.focalCard.interactive) {
      return applyClientEvent(state, playerId, { type: "RESOLVE_EVENT" }, nowMs)
        .state;
    }
    if (state.focalCard.eventId === "evt-flash-dip") {
      return applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_FLASH_DIP", shares: 0 },
        nowMs,
      ).state;
    }
    if (state.focalCard.eventId === "evt-district-grant") {
      return applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
        nowMs,
      ).state;
    }
    return applyClientEvent(state, playerId, { type: "SKIP_BUYOUT" }, nowMs)
      .state;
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
    ensureFocalDeed(state);

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    const slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.rentalPayout).toBe(9_000);
    expect(slip.businessPayout).toBe(15_000);
    expect(slip.neighborhoodBonus).toBe(0);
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
    ensureFocalDeed(state);

    const res = applyClientEvent(state, "p3", { type: "PASS_TURN" }, T0);
    expect(res.ok).toBe(true);
    const slip = requireValue(
      res.state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1 slip",
    );
    expect(slip.rentalPayout).toBe(6_000);
    expect(slip.businessPayout).toBe(4_000);
    expect(slip.neighborhoodBonus).toBe(0);
    expect(slip.indexDividend).toBe(0);
    expect(slip.endingCash).toBe(
      10_000 + ROUND_SALARY + 6_000 + 4_000 - ROUND_LIVING_COST,
    );
  });
});

describe("cross-feature edge cases", () => {
  it("allows requesting and funding a loan mid-auction so a rival can afford to bid", () => {
    let state = createStartedMatch(3, 601);
    const deed = ensureFocalDeed(state);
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

  it("clears stale open loan requests when the turn ends via PASS_TURN or BUY_DEED", () => {
    let state = createStartedMatch(3, 602);
    ensureFocalDeed(state);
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

    const p2 = requireValue(state.players[1], "p2");
    state.players[1] = { ...p2, cash: 100_000 };
    ensureFocalDeed(state);
    state = applyClientEvent(
      state,
      "p2",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0 + 200,
    ).state;
    expect(state.openLoanRequest).not.toBeNull();
    const bought = applyClientEvent(
      state,
      "p2",
      { type: "BUY_DEED" },
      T0 + 300,
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.openLoanRequest).toBeNull();
  });

  it("blocks active auction high bidder from lending away committed bid funds", () => {
    let state = createStartedMatch(3, 608);
    const deed50 = makeDeckDeed("rent-triplex");
    state.focalCard = toDeedTableCard(deed50);
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 40_000,
      indexShares: 0,
    };
    state.players[2] = {
      ...requireValue(state.players[2], "p3"),
      cash: 30_000,
      indexShares: 1,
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
      { type: "PLACE_BID" },
      T0 + 1_000,
    ).state;
    expect(state.activeAuction?.highBidderId).toBe("p2");
    expect(state.activeAuction?.currentBid).toBe(30_000);

    // Case A: p2 ($40k cash, $0 shares, $30k high bid) cannot fund $40k loan
    const req40 = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 40_000 },
      T0 + 1_500,
    );
    expect(req40.ok).toBe(true);
    const blockedA = applyClientEvent(
      req40.state,
      "p2",
      {
        type: "FUND_LOAN",
        loanRequestId: requireValue(req40.state.openLoanRequest, "req40").id,
      },
      T0 + 2_000,
    );
    expect(blockedA.ok).toBe(false);
    if (!blockedA.ok) {
      expect(blockedA.error.code).toBe("INSUFFICIENT_FUNDS");
      expect(blockedA.state).toBe(req40.state);
    }

    // Case B: p3 ($30k cash, 1 $10k share) outbids at $35k; cannot fund $15k (would leave $25k < $35k)
    state = applyClientEvent(
      state,
      "p3",
      { type: "PLACE_BID" },
      T0 + 2_500,
    ).state;
    expect(state.activeAuction?.highBidderId).toBe("p3");
    expect(state.activeAuction?.currentBid).toBe(35_000);
    const req15 = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0 + 3_000,
    );
    const blockedB = applyClientEvent(
      req15.state,
      "p3",
      {
        type: "FUND_LOAN",
        loanRequestId: requireValue(req15.state.openLoanRequest, "req15").id,
      },
      T0 + 3_500,
    );
    expect(blockedB.ok).toBe(false);
    if (!blockedB.ok) expect(blockedB.error.code).toBe("INSUFFICIENT_FUNDS");

    // Valid Case: p3 WITH 2 shares ($30k cash + $20k shares = $50k) can fund $15k loan and settle >= 0
    const fundedState: GameState = structuredClone(req15.state);
    fundedState.players[2] = {
      ...requireValue(fundedState.players[2], "p3"),
      indexShares: 2,
    };
    const allowed = applyClientEvent(
      fundedState,
      "p3",
      {
        type: "FUND_LOAN",
        loanRequestId: requireValue(fundedState.openLoanRequest, "req15").id,
      },
      T0 + 3_500,
    );
    expect(allowed.ok).toBe(true);
    const closed = resolveExpiredTimers(
      allowed.state,
      requireValue(allowed.state.activeAuction, "auction").endsAtMs,
    );
    expect(closed.players[2]?.cash).toBe(0);
    expect(closed.players[2]?.indexShares).toBe(0);
    expect(closed.players[2]?.deeds.map((d) => d.instanceId)).toContain(
      deed50.instanceId,
    );
  });

  it("settles loans maturing on the exact final round before FINISHED", () => {
    let state = createStartedMatch(3, 609);
    state.round = state.maxRounds;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 30_000,
    };
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 10_000,
    };
    state.loans = [
      {
        id: "loan-final",
        borrowerId: "p1",
        lenderId: "p2",
        principal: 15_000,
        totalDue: 18_000,
        createdRound: 9,
        dueRound: 12,
        status: "ACTIVE",
        repaidAmount: 0,
      },
    ];
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    ensureFocalDeed(state);

    state = passAnyCard(state, "p3", T0);
    expect(state.phase).toBe("ROUND_SLIP");
    expect(state.loans[0]?.status).toBe("REPAID");
    expect(state.players[1]?.loansCollectedCount).toBe(1);

    for (const p of state.players) {
      state = applyClientEvent(
        state,
        p.id,
        { type: "READY_NEXT_ROUND" },
        T0 + 100,
      ).state;
    }
    expect(state.phase).toBe("FINISHED");
    expect(state.loans.every((l) => l.status !== "ACTIVE")).toBe(true);
    expect(state.players[0]?.cash).toBe(30_000 + 5_000 - 18_000);
    expect(state.players[1]?.cash).toBe(10_000 + 5_000 + 18_000);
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
    ensureFocalDeed(state);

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
    ensureFocalDeed(state);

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
    ensureFocalDeed(state);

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
