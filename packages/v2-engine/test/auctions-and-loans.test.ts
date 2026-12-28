import {
  AUCTION_ANTI_SNIPE_WINDOW_MS,
  AUCTION_BID_INCREMENT,
  AUCTION_DURATION_MS,
  createStarterDeck,
  LOAN_DEFAULT_PENALTY,
  ROUND_SLIP_DURATION_MS,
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
    roomCode: "LOAN",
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

describe("auctions", () => {
  it("runs a 15s auction with seller exclusion, +$5k steps, self-outbid guard, and 3s anti-snipe", () => {
    let state = createStartedMatch(4, 100);
    const deed = ensureFocalDeed(state);

    const sent = applyClientEvent(
      state,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0 + 1_000,
    );
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    state = sent.state;
    expect(state.phase).toBe("AUCTION");
    expect(state.activeAuction?.startingBid).toBe(deed.auctionStartPrice);
    expect(state.activeAuction?.endsAtMs).toBe(
      T0 + 1_000 + AUCTION_DURATION_MS,
    );
    expect(getNextAlarmMs(state)).toBe(T0 + 1_000 + AUCTION_DURATION_MS);

    // Seller cannot bid
    const sellerBid = applyClientEvent(
      state,
      "p1",
      { type: "PLACE_BID" },
      T0 + 2_000,
    );
    expect(sellerBid.ok).toBe(false);
    if (!sellerBid.ok) expect(sellerBid.error.code).toBe("SELLER_CANNOT_BID");

    // First bid at 60% starting price (no anti-snipe since >3s remaining)
    const bid1 = applyClientEvent(
      state,
      "p2",
      { type: "PLACE_BID" },
      T0 + 3_000,
    );
    expect(bid1.ok).toBe(true);
    if (!bid1.ok) return;
    state = bid1.state;
    expect(state.activeAuction?.currentBid).toBe(deed.auctionStartPrice);
    expect(state.activeAuction?.nextBid).toBe(
      deed.auctionStartPrice + AUCTION_BID_INCREMENT,
    );
    expect(state.activeAuction?.highBidderId).toBe("p2");
    expect(state.activeAuction?.endsAtMs).toBe(
      T0 + 1_000 + AUCTION_DURATION_MS,
    );

    // Cannot outbid self
    const selfBid = applyClientEvent(
      state,
      "p2",
      { type: "PLACE_BID" },
      T0 + 4_000,
    );
    expect(selfBid.ok).toBe(false);
    if (!selfBid.ok) expect(selfBid.error.code).toBe("ALREADY_HIGH_BIDDER");

    // Bid in final 3 seconds triggers anti-snipe extension to now + 3_000
    const auctionBeforeSnipe = requireValue(
      state.activeAuction,
      "activeAuction",
    );
    const snipeTime = auctionBeforeSnipe.endsAtMs - 1_500;
    const bid2 = applyClientEvent(
      state,
      "p3",
      { type: "PLACE_BID" },
      snipeTime,
    );
    expect(bid2.ok).toBe(true);
    if (!bid2.ok) return;
    state = bid2.state;
    const auctionAfterSnipe = requireValue(
      state.activeAuction,
      "activeAuction",
    );
    expect(auctionAfterSnipe.highBidderId).toBe("p3");
    expect(auctionAfterSnipe.endsAtMs).toBe(
      snipeTime + AUCTION_ANTI_SNIPE_WINDOW_MS,
    );

    // Reject bid at/after expiry
    const lateBid = applyClientEvent(
      state,
      "p4",
      { type: "PLACE_BID" },
      auctionAfterSnipe.endsAtMs,
    );
    expect(lateBid.ok).toBe(false);
    if (!lateBid.ok) expect(lateBid.error.code).toBe("AUCTION_EXPIRED");

    // Alarm resolves auction and awards deed to p3
    const winBid = requireValue(auctionAfterSnipe.currentBid, "currentBid");
    const resolved = resolveExpiredTimers(state, auctionAfterSnipe.endsAtMs);
    expect(resolved.phase).toBe("TURN");
    expect(resolved.activePlayerId).toBe("p2");
    expect(resolved.players[2]?.deeds.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
    expect(resolved.players[2]?.cash).toBe(50_000 - winBid);
  });

  it("discards deed cleanly when auction expires with zero bids", () => {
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
    expect(resolved.phase).toBe("TURN");
    expect(resolved.activePlayerId).toBe("p2");
    expect(resolved.discardPile.map((d) => d.instanceId)).toContain(
      deed.instanceId,
    );
    expect(resolved.players.every((p) => p.deeds.length === 0)).toBe(true);
  });

  it("allows bidding using Index share buying power and auto-liquidates minimum shares on win", () => {
    let state = createStartedMatch(3, 102);
    const indexPrice = getCurrentIndexPrice(state);
    expect(indexPrice).toBe(10_000);

    // Force p2 to have low cash + Index shares covering the starting bid
    const deed = ensureFocalDeed(state);
    const sharesNeeded = Math.ceil(
      (deed.auctionStartPrice - 5_000) / indexPrice,
    );
    const p2 = requireValue(state.players[1], "p2");
    const p3 = requireValue(state.players[2], "p3");
    state.players[1] = {
      ...p2,
      cash: 5_000,
      indexShares: sharesNeeded,
    };
    state.players[2] = {
      ...p3,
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
      { type: "PLACE_BID" },
      T0 + 1_000,
    );
    expect(p3Rejected.ok).toBe(false);
    if (!p3Rejected.ok)
      expect(p3Rejected.error.code).toBe("INSUFFICIENT_FUNDS");

    const p2Bid = applyClientEvent(
      state,
      "p2",
      { type: "PLACE_BID" },
      T0 + 1_000,
    );
    expect(p2Bid.ok).toBe(true);
    if (!p2Bid.ok) return;
    state = p2Bid.state;

    const auction = requireValue(state.activeAuction, "activeAuction");
    const closed = resolveExpiredTimers(state, auction.endsAtMs);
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

    // Request $25k loan (repay $30k in round 4)
    const req1 = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 25_000 },
      T0,
    );
    expect(req1.ok).toBe(true);
    if (!req1.ok) return;
    state = req1.state;
    const openReq1 = requireValue(state.openLoanRequest, "openLoanRequest");
    expect(openReq1.totalDue).toBe(30_000);
    expect(openReq1.dueRound).toBe(4);

    // Cannot open second simultaneous loan request
    const dupReq = applyClientEvent(
      state,
      "p2",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    );
    expect(dupReq.ok).toBe(false);
    if (!dupReq.ok) expect(dupReq.error.code).toBe("LOAN_REQUEST_OPEN");

    // Cannot fund own loan
    const selfFund = applyClientEvent(
      state,
      "p1",
      { type: "FUND_LOAN", loanRequestId: openReq1.id },
      T0,
    );
    expect(selfFund.ok).toBe(false);
    if (!selfFund.ok) expect(selfFund.error.code).toBe("CANNOT_FUND_OWN_LOAN");

    // p2 funds loan atomically
    const funded1 = applyClientEvent(
      state,
      "p2",
      { type: "FUND_LOAN", loanRequestId: openReq1.id },
      T0,
    );
    expect(funded1.ok).toBe(true);
    if (!funded1.ok) return;
    state = funded1.state;
    expect(state.players[0]?.cash).toBe(75_000);
    expect(state.players[1]?.cash).toBe(25_000);
    expect(state.loans).toHaveLength(1);
    expect(state.openLoanRequest).toBeNull();

    // p1 borrows a 2nd loan from p3 ($15k)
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
    expect(state.loans).toHaveLength(2);

    // 3rd active borrowed loan rejected
    const thirdReq = applyClientEvent(
      state,
      "p1",
      { type: "REQUEST_LOAN", principal: 15_000 },
      T0,
    );
    expect(thirdReq.ok).toBe(false);
    if (!thirdReq.ok) expect(thirdReq.error.code).toBe("LOAN_CAP_REACHED");

    // Late-round loan exceeding maxRounds rejected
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

  it("liquidates Index Shares first, then 70% lowest-cost Deeds, then applies -$10k default penalty", () => {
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

    const p1 = requireValue(state.players[0], "p1");
    const p2 = requireValue(state.players[1], "p2");

    // Set up round 4 with an active $40k loan ($48k due) for p1 owed to p2
    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = {
      ...p1,
      cash: 0,
      indexShares: 1, // $10k at STEADY (+$1k div)
      deeds: [highDeed, lowDeed], // lowDeed ($35k -> $24,500 forced sale) sells before highDeed
    };
    state.players[1] = {
      ...p2,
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

    // Ending p3's turn triggers Round Slip
    ensureFocalDeed(state);
    state = passAnyCard(state, "p3", T0);
    expect(state.phase).toBe("ROUND_SLIP");
    expect(state.loans[0]?.status).toBe("REPAID");
    expect(state.loans[0]?.repaidAmount).toBe(48_000);
    expect(state.players[1]?.loansCollectedCount).toBe(1);

    const p1Slip = requireValue(
      state.lastRoundSlip?.entries.find((e) => e.playerId === "p1"),
      "p1Slip",
    );
    expect(p1Slip.sharesLiquidated).toBe(1);
    expect(p1Slip.deedsForceSold).toHaveLength(1);
    expect(p1Slip.deedsForceSold[0]?.instanceId).toBe(lowDeed.instanceId);
    expect(p1Slip.deedsForceSold[0]?.proceeds).toBe(24_500);
    expect(p1Slip.defaultPenaltyApplied).toBe(0);

    // High deed survived!
    expect(state.players[0]?.deeds.map((d) => d.instanceId)).toEqual([
      highDeed.instanceId,
    ]);
    // Start 0 + salary 15k + lowDeed steady 6k + highDeed steady 14k + div 1k - living 10k = 26k
    // + share liquidation 10k + lowDeed forced sale 24.5k = 60.5k - loan 48k = 12.5k
    expect(state.players[0]?.cash).toBe(12_500);
    expect(p1Slip.endingCash).toBe(12_500);
    // Lender received full $48k + $5k net baseline
    expect(state.players[1]?.cash).toBe(10_000 + 5_000 + 48_000);
  });

  it("transfers partial recovery on default and applies -$10k penalty to borrower", () => {
    let state = createStartedMatch(3, 206);
    const p1 = requireValue(state.players[0], "p1");
    const p2 = requireValue(state.players[1], "p2");

    state.round = 4;
    state.economySchedule = Array(12).fill("STEADY");
    state.players[0] = { ...p1, cash: 0, deeds: [], indexShares: 0 };
    state.players[1] = { ...p2, cash: 10_000, deeds: [], indexShares: 0 };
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
    expect(state.loans[0]?.repaidAmount).toBe(5_000); // salary 15k - living 10k
    expect(state.players[0]?.cash).toBe(0);
    expect(state.players[0]?.defaultPenalties).toBe(LOAN_DEFAULT_PENALTY);
    expect(state.players[1]?.cash).toBe(10_000 + 5_000 + 5_000);
    expect(state.players[1]?.loansCollectedCount).toBe(0);

    // Round Slip auto-advances after 10s timer
    expect(getNextAlarmMs(state)).toBe(T0 + ROUND_SLIP_DURATION_MS);
    const nextRound = resolveExpiredTimers(state, T0 + ROUND_SLIP_DURATION_MS);
    expect(nextRound.phase).toBe("TURN");
    expect(nextRound.round).toBe(5);
    expect(nextRound.activePlayerId).toBe("p1");
  });

  it("advances Round Slip early once all players tap Ready", () => {
    let state = createStartedMatch(3, 210);
    state = passAnyCard(state, "p1", T0);
    state = passAnyCard(state, "p2", T0);
    state = passAnyCard(state, "p3", T0);
    expect(state.phase).toBe("ROUND_SLIP");

    const r1 = applyClientEvent(state, "p1", { type: "READY_NEXT_ROUND" }, T0);
    expect(r1.ok).toBe(true);
    expect(r1.state.phase).toBe("ROUND_SLIP");

    // Repeated ready is idempotent
    const r1Dup = applyClientEvent(
      r1.state,
      "p1",
      { type: "READY_NEXT_ROUND" },
      T0,
    );
    expect(r1Dup.state).toBe(r1.state);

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
