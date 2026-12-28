import {
  AUCTION_DURATION_MS,
  createStarterDeck,
  getBrokerCut,
  getSharesToCoverShortfall,
  LOAN_DEFAULT_PENALTY,
  pickFreezeDeed,
  REVEAL_DURATION_MS,
  STARTING_CASH,
  toDeedTableCard,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyClientEvent,
  createLobbyState,
  type GameState,
  getCurrentIndexPrice,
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

function ensureFocalDeed(state: GameState) {
  if (state.focalCard?.cardKind === "DEED") {
    return state.focalCard;
  }
  const deed = createStarterDeck(1)[0];
  if (!deed) throw new Error("Missing starter deed");
  const card = toDeedTableCard(deed);
  state.focalCard = card;
  state.focalDeedCondition = "FLAWED";
  state.focalDeedInspected = false;
  return card;
}

function passAnyCard(
  state: GameState,
  playerId: string,
  nowMs: number,
): GameState {
  if (state.focalCard?.cardKind === "EVENT") {
    let res: GameState;
    if (!state.focalCard.interactive) {
      res = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_EVENT" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-flash-dip") {
      res = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_FLASH_DIP", shares: 0 },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-district-grant") {
      res = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-surprise-bill") {
      res = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_SURPRISE_BILL", decision: "PAY" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-renovation") {
      res = applyClientEvent(
        state,
        playerId,
        { type: "RESOLVE_RENOVATION", deedId: null },
        nowMs,
      ).state;
    } else {
      res = applyClientEvent(
        state,
        playerId,
        { type: "SKIP_BUYOUT" },
        nowMs,
      ).state;
    }
    if (res.phase === "REVEAL") {
      return applyClientEvent(res, playerId, { type: "DISMISS_REVEAL" }, nowMs)
        .state;
    }
    return res;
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
    roomCode: "LOAN",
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

describe("20s sealed-bid auctions", () => {
  it("resolves immediately when all rivals lock in, awards 20% Broker Cut, and enters 4s REVEAL", () => {
    let state = createStartedMatch(4, 100);
    const deed = ensureFocalDeed(state);
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 40_000,
    };
    state.players[2] = {
      ...requireValue(state.players[2], "p3"),
      cash: 40_000,
    };
    state.players[3] = {
      ...requireValue(state.players[3], "p4"),
      cash: 40_000,
    };

    const sent = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0 + 1_000,
    );
    expect(sent.ok).toBe(true);
    state = sent.state;
    expect(state.phase).toBe("AUCTION");
    expect(state.activeAuction?.minBid).toBe(deed.auctionStartPrice);
    expect(getNextAlarmMs(state)).toBe(T0 + 1_000 + AUCTION_DURATION_MS);

    // Seller cannot bid
    const sellerBid = applyClientEvent(
      state,
      "p1",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice },
      T0 + 2_000,
    );
    expect(sellerBid.ok).toBe(false);
    if (!sellerBid.ok) expect(sellerBid.error.code).toBe("SELLER_CANNOT_BID");

    // Below min bid or non-$1k rejected
    const tooLow = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice - 1_000 },
      T0 + 2_000,
    );
    expect(tooLow.ok).toBe(false);
    if (!tooLow.ok) expect(tooLow.error.code).toBe("INVALID_BID_AMOUNT");

    const oddBid = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice + 500 },
      T0 + 2_000,
    );
    expect(oddBid.ok).toBe(false);
    if (!oddBid.ok) expect(oddBid.error.code).toBe("INVALID_BID_AMOUNT");

    // Rivals lock in sealed bids (p3 wins with $30k; p2 $24k; p4 passes)
    state = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: 24_000 },
      T0 + 3_000,
    ).state;
    expect(state.phase).toBe("AUCTION");
    // Double submit rejected
    const dup = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: 35_000 },
      T0 + 3_100,
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error.code).toBe("ALREADY_SUBMITTED_BID");

    state = applyClientEvent(
      state,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: 30_000 },
      T0 + 4_000,
    ).state;
    expect(state.phase).toBe("AUCTION");

    // Final rival passes -> resolves IMMEDIATELY into REVEAL
    state = applyClientEvent(
      state,
      "p4",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 5_000,
    ).state;
    expect(state.phase).toBe("REVEAL");
    expect(state.lastReveal?.kind).toBe("AUCTION");
    expect(getNextAlarmMs(state)).toBe(T0 + 5_000 + REVEAL_DURATION_MS);

    const brokerCut = getBrokerCut(30_000);
    expect(state.players[0]?.cash).toBe(STARTING_CASH + brokerCut);
    expect(state.players[2]?.cash).toBe(40_000 - 30_000);
    expect(state.players[2]?.auctionsWonCount).toBe(1);
    expect(state.players[2]?.deeds.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
    expect(state.deedConditions[deed.instanceId]).toBe("FLAWED");

    // 4s alarm clears reveal and advances to p2's turn
    const afterReveal = resolveExpiredTimers(
      state,
      T0 + 5_000 + REVEAL_DURATION_MS,
    );
    expect(afterReveal.phase).toBe("TURN");
    expect(afterReveal.activePlayerId).toBe("p2");
  });

  it("breaks sealed bid ties by earliest rival in turn order after the seller", () => {
    let state = createStartedMatch(4, 105);
    const deed = toDeedTableCard(
      createStarterDeck(1)[0] as ReturnType<typeof createStarterDeck>[number],
    );
    state.focalCard = deed;
    state.focalDeedCondition = "STANDARD";
    // Move active seller to p3 (index 2) -> order after seller is p4, p1, p2
    state.turnIndex = 2;
    state.activePlayerId = "p3";
    state = applyClientEvent(
      state,
      "p3",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;

    // p1 and p4 tie at $25k; p4 is earlier after seller p3 so p4 wins!
    state = applyClientEvent(
      state,
      "p1",
      { type: "SUBMIT_SEALED_BID", amount: 25_000 },
      T0 + 1_000,
    ).state;
    state = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: 20_000 },
      T0 + 1_000,
    ).state;
    state = applyClientEvent(
      state,
      "p4",
      { type: "SUBMIT_SEALED_BID", amount: 25_000 },
      T0 + 1_000,
    ).state;

    expect(state.phase).toBe("REVEAL");
    expect(state.players[3]?.deeds.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
    expect(state.players[0]?.deeds).toHaveLength(0);
  });

  it("discards asset with zero Broker Cut when sealed auction expires with no bids", () => {
    let state = createStartedMatch(3, 101);
    const deed = ensureFocalDeed(state);
    state = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    const auction = requireValue(state.activeAuction, "activeAuction");
    const resolved = resolveExpiredTimers(state, auction.endsAtMs);
    expect(resolved.phase).toBe("REVEAL");
    expect(resolved.lastReveal?.headline).toBe("No Bids");
    expect(resolved.players[0]?.cash).toBe(STARTING_CASH);
    expect(resolved.discardPile.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
  });

  it("auto-liquidates Index shares when winning sealed bid exceeds liquid cash", () => {
    let state = createStartedMatch(3, 102);
    const indexPrice = getCurrentIndexPrice(state);
    const deed = ensureFocalDeed(state);
    const sharesNeeded = Math.ceil(
      (deed.auctionStartPrice - 5_000) / indexPrice,
    );
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 5_000,
      indexShares: sharesNeeded,
    };
    state.players[2] = {
      ...requireValue(state.players[2], "p3"),
      cash: 1_000,
      indexShares: 0,
    };

    state = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;

    const p3Rejected = applyClientEvent(
      state,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice },
      T0 + 1_000,
    );
    expect(p3Rejected.ok).toBe(false);
    if (!p3Rejected.ok) {
      expect(p3Rejected.error.code).toBe("INSUFFICIENT_FUNDS");
    }

    state = applyClientEvent(
      state,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: deed.auctionStartPrice },
      T0 + 1_000,
    ).state;
    const closed = applyClientEvent(
      state,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 1_000,
    ).state;
    const winner = requireValue(closed.players[1], "winner");
    expect(winner.deeds.map((d) => d.instanceId)).toContain(deed.instanceId);
    expect(winner.indexShares).toBe(0);
    expect(winner.cash).toBe(
      5_000 + sharesNeeded * indexPrice - deed.auctionStartPrice,
    );
  });
});

describe("1-tap loans, round slip, and forced liquidation", () => {
  it("enforces request/fund lifecycle, loan cap of 2, and final-round maturity guard", () => {
    let state = createStartedMatch(3, 200);

    const req1 = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 25_000 },
      T0,
    );
    expect(req1.ok).toBe(true);
    state = req1.state;
    const openReq1 = requireValue(state.openLoanRequest, "openLoanRequest");
    expect(openReq1.totalDue).toBe(30_000);
    expect(openReq1.dueRound).toBe(4);

    const dupReq = applyClientEvent(
      state,
      "p2",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    );
    expect(dupReq.ok).toBe(false);
    if (!dupReq.ok) expect(dupReq.error.code).toBe("LOAN_REQUEST_OPEN");

    const selfFund = applyClientEvent(
      state,
      "p1",
      { type: "FUND_LOAN", loanRequestId: openReq1.id },
      T0,
    );
    expect(selfFund.ok).toBe(false);
    if (!selfFund.ok) expect(selfFund.error.code).toBe("CANNOT_FUND_OWN_LOAN");

    state = applyClientEvent(
      state,
      "p2",
      { type: "FUND_LOAN", loanRequestId: openReq1.id },
      T0,
    ).state;
    expect(state.players[0]?.cash).toBe(STARTING_CASH + 25_000);
    expect(state.players[1]?.cash).toBe(STARTING_CASH - 25_000);

    // 2nd loan from p3
    state = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    ).state;
    const openReq2 = requireValue(state.openLoanRequest, "openLoanRequest2");
    state = applyClientEvent(
      state,
      "p3",
      { type: "FUND_LOAN", loanRequestId: openReq2.id },
      T0,
    ).state;

    // 3rd loan rejected
    const thirdReq = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    );
    expect(thirdReq.ok).toBe(false);
    if (!thirdReq.ok) expect(thirdReq.error.code).toBe("LOAN_CAP_REACHED");

    // Final-round maturity guard
    const lateState: GameState = { ...state, round: state.maxRounds - 2 };
    const tooLate = applyClientEvent(
      lateState,
      "p2",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    );
    expect(tooLate.ok).toBe(false);
    if (!tooLate.ok) {
      expect(tooLate.error.code).toBe("LOAN_EXCEEDS_FINAL_ROUND");
    }
  });

  it("liquidates Index Shares first, then 70% lowest-cost assets, and supports no-timer Round Slip", () => {
    let state = createStartedMatch(3, 205);
    const lowDeed = requireValue(
      state.drawPile.find((d) => d.cardKind === "DEED" && d.cost === 35_000),
      "lowDeed",
    );
    const highDeed = requireValue(
      state.drawPile.find((d) => d.cardKind === "DEED" && d.cost === 75_000),
      "highDeed",
    );
    if (lowDeed.cardKind !== "DEED" || highDeed.cardKind !== "DEED") {
      throw new Error("Expected deed cards");
    }

    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 0,
      indexShares: 1, // $10k at STEADY (+$1k div)
      deeds: [highDeed, lowDeed], // lowDeed ($35k -> $24.5k forced sale) sells first
    };
    state.deedConditions[lowDeed.instanceId] = "STANDARD";
    state.deedConditions[highDeed.instanceId] = "STANDARD";
    state.players[1] = {
      ...requireValue(state.players[1], "p2"),
      cash: 10_000,
      deeds: [],
      indexShares: 0,
    };
    state.loans = [
      {
        id: "loan-1",
        borrowerId: "p1",
        lenderId: "p2",
        principal: 40_000,
        totalDue: 48_000,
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

    expect(state.phase).toBe("ROUND_SLIP");
    expect(getNextAlarmMs(state)).toBeNull();
    expect(state.loans[0]?.status).toBe("REPAID");
    expect(state.players[1]?.loansCollectedCount).toBe(1);

    const p1Slip = requireValue(
      state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1Slip",
    );
    expect(p1Slip.sharesLiquidated).toBe(1);
    expect(p1Slip.deedsForceSold[0]?.instanceId).toBe(lowDeed.instanceId);
    expect(p1Slip.deedsForceSold[0]?.proceeds).toBe(24_500);
    // Start 0 + salary 10k + lowDeed 4k + highDeed 10k + div 1k - living 10k = 15k
    // + share 10k + lowDeed forced 24.5k = 49.5k - loan 48k = 1.5k
    expect(state.players[0]?.cash).toBe(1_500);
    expect(state.players[1]?.cash).toBe(10_000 + 48_000);
    expect(state.deedConditions[lowDeed.instanceId]).toBeUndefined();
  });

  it("handles loan default penalty and Round Slip host force-advance", () => {
    let state = createStartedMatch(3, 206);
    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...requireValue(state.players[0], "p1"),
      cash: 0,
      deeds: [],
      indexShares: 0,
    };
    state.loans = [
      {
        id: "loan-default",
        borrowerId: "p1",
        lenderId: "p2",
        principal: 40_000,
        totalDue: 48_000,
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

    expect(state.loans[0]?.status).toBe("DEFAULTED");
    expect(state.loans[0]?.repaidAmount).toBe(0); // salary 10k - living 10k = $0
    expect(state.players[0]?.defaultPenalties).toBe(LOAN_DEFAULT_PENALTY);

    // Host force-advance moves to Round 5 cleanly
    const nextRound = applyClientEvent(
      state,
      "p1",
      { type: "HOST_FORCE_ADVANCE" },
      T0,
    );
    expect(nextRound.ok).toBe(true);
    expect(nextRound.state.phase).toBe("TURN");
    expect(nextRound.state.round).toBe(5);
  });

  it("advances Round Slip once all players tap Ready", () => {
    let state = createStartedMatch(3, 210);
    state = passAnyCard(state, "p1", T0);
    state = passAnyCard(state, "p2", T0);
    state = passAnyCard(state, "p3", T0);
    expect(state.phase).toBe("ROUND_SLIP");

    const r1 = applyClientEvent(state, "p1", { type: "READY_NEXT_ROUND" }, T0);
    expect(r1.state.phase).toBe("ROUND_SLIP");
    const r2 = applyClientEvent(
      r1.state,
      "p2",
      { type: "READY_NEXT_ROUND" },
      T0,
    );
    expect(r2.state.phase).toBe("ROUND_SLIP");
    const r3 = applyClientEvent(
      r2.state,
      "p3",
      { type: "READY_NEXT_ROUND" },
      T0,
    );
    expect(r3.state.phase).toBe("TURN");
    expect(r3.state.round).toBe(2);
    expect(r3.state.players.every((p) => !p.ready)).toBe(true);
  });
});

describe("shared rule helpers", () => {
  it("pickFreezeDeed skips frozen deeds and uses effective payout then cost tie-breakers", () => {
    const deck = createStarterDeck(1);
    const studio = requireValue(
      deck.find((d) => d.templateId === "rent-studio"),
      "studio",
    );
    const duplex = requireValue(
      deck.find((d) => d.templateId === "rent-duplex"),
      "duplex",
    );
    const cottage = requireValue(
      deck.find((d) => d.templateId === "rent-cottage"),
      "cottage",
    );

    // studio (+4k +3k GEM = +7k) beats duplex (+4k)
    expect(
      pickFreezeDeed([duplex, studio], [], "STEADY", {
        [studio.instanceId]: "GEM",
      })?.instanceId,
    ).toBe(studio.instanceId);

    // Skipping frozen studio picks lexicographically first on payout+cost tie
    expect(
      pickFreezeDeed(
        [cottage, duplex, studio],
        [studio.instanceId],
        "STEADY",
        {},
      )?.instanceId,
    ).toBe(cottage.instanceId);

    expect(
      pickFreezeDeed([studio], [studio.instanceId], "STEADY", {}),
    ).toBeNull();
  });

  it("getSharesToCoverShortfall clamps to owned shares and ignores non-positive inputs", () => {
    expect(getSharesToCoverShortfall(0, 5, 10_000)).toBe(0);
    expect(getSharesToCoverShortfall(15_000, 0, 10_000)).toBe(0);
    expect(getSharesToCoverShortfall(15_000, 5, 10_000)).toBe(2);
    expect(getSharesToCoverShortfall(90_000, 4, 10_000)).toBe(4);
  });
});
