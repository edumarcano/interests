import {
  SECRET_GOAL_BONUS,
  STARTER_DEED_TEMPLATES,
  toDeedTableCard,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyClientEvent,
  computeStandings,
  createLobbyState,
  type GameState,
  projectRoomSnapshot,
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

function createStartedMatch(playerCount: number, seed: number): GameState {
  let state = createLobbyState({
    roomCode: `SIM${playerCount}`,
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

function resolveTurnEvent(
  state: GameState,
  activeId: string,
  clock: number,
): GameState {
  const card = state.focalCard;
  if (card?.cardKind !== "EVENT") return state;
  let cur: GameState;
  if (!card.interactive) {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_EVENT" },
      clock,
    ).state;
  } else if (card.eventId === "evt-flash-dip") {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_FLASH_DIP", shares: 0 },
      clock,
    ).state;
  } else if (card.eventId === "evt-district-grant") {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
      clock,
    ).state;
  } else if (card.eventId === "evt-surprise-bill") {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_SURPRISE_BILL", decision: "PAY" },
      clock,
    ).state;
  } else if (card.eventId === "evt-renovation") {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_RENOVATION", deedId: null },
      clock,
    ).state;
  } else {
    cur = applyClientEvent(
      state,
      activeId,
      { type: "SKIP_BUYOUT" },
      clock,
    ).state;
  }
  if (cur.phase === "REVEAL") {
    return applyClientEvent(cur, activeId, { type: "DISMISS_REVEAL" }, clock)
      .state;
  }
  return cur;
}

function runSimulatedMatch(playerCount: number, seed: number): GameState {
  let state = createStartedMatch(playerCount, seed);
  let clock = T0 + 1_000;
  let guard = 0;

  while (state.phase !== "FINISHED") {
    guard += 1;
    if (guard > 600) throw new Error("Simulation exceeded max steps");

    if (state.phase === "TURN") {
      const activeId = requireValue(state.activePlayerId, "activePlayerId");
      const active = requireValue(
        state.players.find((p) => p.id === activeId),
        "active player",
      );
      const deed = state.focalCard;

      if (state.round === 1 && activeId === "p1" && state.loans.length === 0) {
        const req = applyClientEvent(
          state,
          "p1",
          { type: "REQUEST_LOAN", principal: 15_000 },
          clock,
        );
        if (req.ok && req.state.openLoanRequest) {
          state = req.state;
          const funded = applyClientEvent(
            state,
            "p2",
            { type: "FUND_LOAN", loanRequestId: req.state.openLoanRequest.id },
            clock + 100,
          );
          if (funded.ok) state = funded.state;
        }
      }

      if (deed?.cardKind === "EVENT") {
        state = resolveTurnEvent(state, activeId, clock + 500);
      } else if (deed && active.cash >= deed.cost && guard % 3 === 0) {
        state = applyClientEvent(
          state,
          activeId,
          { type: "BUY_DEED" },
          clock,
        ).state;
      } else if (deed) {
        state = applyClientEvent(
          state,
          activeId,
          { type: "SEND_TO_AUCTION" },
          clock,
        ).state;
        const auction = requireValue(state.activeAuction, "activeAuction");
        for (const rival of state.players) {
          if (rival.id === activeId) continue;
          const canAfford = rival.cash >= auction.minBid;
          const amount = canAfford && guard % 2 === 1 ? auction.minBid : null;
          state = applyClientEvent(
            state,
            rival.id,
            { type: "SUBMIT_SEALED_BID", amount },
            clock + 500,
          ).state;
          if (state.phase !== "AUCTION") break;
        }
      } else {
        state = applyClientEvent(
          state,
          activeId,
          { type: "PASS_TURN" },
          clock,
        ).state;
      }
      clock += 2_000;
    } else if (state.phase === "REVEAL") {
      const activeId = state.activePlayerId ?? "p1";
      state = applyClientEvent(
        state,
        activeId,
        { type: "DISMISS_REVEAL" },
        clock,
      ).state;
    } else if (state.phase === "ROUND_SLIP") {
      for (const player of state.players) {
        state = applyClientEvent(
          state,
          player.id,
          { type: "READY_NEXT_ROUND" },
          clock,
        ).state;
        if (state.phase !== "ROUND_SLIP") break;
      }
      clock += 2_000;
    }
  }

  return state;
}

describe("full match simulations", () => {
  it("completes 3-, 4-, 5-, and 6-player matches with all loans settled and exact card invariants", () => {
    for (const [count, rounds, seed] of [
      [3, 12, 303],
      [4, 12, 404],
      [5, 10, 505],
      [6, 10, 606],
    ] as const) {
      const finalState = runSimulatedMatch(count, seed);
      expect(finalState.phase).toBe("FINISHED");
      expect(finalState.round).toBe(rounds);
      expect(finalState.maxRounds).toBe(rounds);
      expect(finalState.loans.every((l) => l.status !== "ACTIVE")).toBe(true);
      expect(JSON.parse(JSON.stringify(finalState))).toEqual(finalState);

      const deedCards =
        finalState.drawPile.filter((c) => c.cardKind === "DEED").length +
        finalState.discardPile.filter((c) => c.cardKind === "DEED").length +
        finalState.players.reduce((s, p) => s + p.deeds.length, 0);
      const eventCards =
        finalState.drawPile.filter((c) => c.cardKind === "EVENT").length +
        finalState.discardPile.filter((c) => c.cardKind === "EVENT").length;
      expect(deedCards).toBe(32);
      expect(eventCards).toBe(16);

      for (const p of finalState.players) {
        expect(Number.isSafeInteger(p.cash)).toBe(true);
        expect(p.cash).toBeGreaterThanOrEqual(0);
        expect(Number.isSafeInteger(p.indexShares)).toBe(true);
        expect(p.indexShares).toBeGreaterThanOrEqual(0);
      }

      const snap = projectRoomSnapshot(finalState, "p1");
      expect(snap.standings).toHaveLength(count);
      expect(snap.winnerIds?.length).toBeGreaterThanOrEqual(1);
      expect(snap.players.every((p) => p.secretGoalId !== null)).toBe(true);
    }
  });
});

describe("tie-breakers and secret goal bonus", () => {
  it("breaks ties by liquid cash, then assets owned, then shared victory", () => {
    const baseState: GameState = {
      ...createLobbyState({
        roomCode: "TIE1",
        seed: 1,
        hostPlayer: { id: "p1", name: "A" },
      }),
      phase: "FINISHED",
      round: 12,
      maxRounds: 12,
      economySchedule: Array(12).fill("STEADY"),
      players: [
        {
          id: "p1",
          name: "CashWinner",
          cash: 40_000,
          deeds: [makeDeckDeed("rent-studio")],
          frozenDeedIds: [],
          indexShares: 0,
          offeredGoals: null,
          secretGoalId: "auction-shark",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p2",
          name: "LessCash",
          cash: 25_000,
          deeds: [makeDeckDeed("rent-triplex")],
          frozenDeedIds: [],
          indexShares: 0,
          offeredGoals: null,
          secretGoalId: "auction-shark",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p3",
          name: "NoDeeds",
          cash: 25_000,
          deeds: [],
          frozenDeedIds: [],
          indexShares: 5,
          offeredGoals: null,
          secretGoalId: "auction-shark",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
      ],
    };

    const standings = computeStandings(baseState);
    expect(standings.map((s) => s.playerId)).toEqual(["p1", "p2", "p3"]);
    expect(standings.map((s) => s.rank)).toEqual([1, 2, 3]);

    const p1 = requireValue(baseState.players[0], "p1");
    const p2 = requireValue(baseState.players[1], "p2");
    const p3 = requireValue(baseState.players[2], "p3");
    const tiedState: GameState = {
      ...baseState,
      players: [
        { ...p1, cash: 40_000, deeds: [makeDeckDeed("rent-studio")] },
        { ...p2, cash: 40_000, deeds: [makeDeckDeed("rent-studio", 2)] },
        { ...p3, cash: 10_000, deeds: [], indexShares: 0 },
      ],
    };
    const tiedStandings = computeStandings(tiedState);
    expect(tiedStandings[0]?.rank).toBe(1);
    expect(tiedStandings[1]?.rank).toBe(1);
    expect(tiedStandings[2]?.rank).toBe(3);
    expect(projectRoomSnapshot(tiedState, "p1").winnerIds).toEqual([
      "p1",
      "p2",
    ]);
  });

  it("applies +$40k secret bonus only when FINISHED", () => {
    const state: GameState = {
      ...createLobbyState({
        roomCode: "GOAL",
        seed: 2,
        hostPlayer: { id: "p1", name: "A" },
      }),
      phase: "TURN",
      round: 12,
      maxRounds: 12,
      economySchedule: Array(12).fill("STEADY"),
      players: [
        {
          id: "p1",
          name: "Rich",
          cash: 100_000,
          deeds: [],
          frozenDeedIds: [],
          indexShares: 0,
          offeredGoals: null,
          secretGoalId: "auction-shark",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p2",
          name: "Contrarian",
          cash: 10_000,
          deeds: [makeDeckDeed("rent-studio")], // 35k + 60k + 10k = 105k base -> +40k = 145k
          frozenDeedIds: [],
          indexShares: 6,
          offeredGoals: null,
          secretGoalId: "contrarian",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p3",
          name: "Third",
          cash: 20_000,
          deeds: [],
          frozenDeedIds: [],
          indexShares: 0,
          offeredGoals: null,
          secretGoalId: "loan-shark",
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
      ],
    };

    const midSnap = projectRoomSnapshot(state, "p2");
    expect(midSnap.myNetWorth).toBe(105_000);
    // Rivals never expose exact cash or netWorth before FINISHED
    expect("cash" in (midSnap.players[0] as object)).toBe(false);
    expect("netWorth" in (midSnap.players[0] as object)).toBe(false);

    const finSnap = projectRoomSnapshot({ ...state, phase: "FINISHED" }, "p2");
    expect(finSnap.myNetWorth).toBe(105_000 + SECRET_GOAL_BONUS);
    expect(finSnap.winnerIds).toEqual(["p2"]);
  });
});

describe("paired-state privacy regression", () => {
  it("never leaks rival cash, rival goals/offered goals, private asset name/condition, or sealed bid amounts", () => {
    // 1. GOAL_SELECT: rival offeredGoals never leak
    let lobby = createLobbyState({
      roomCode: "PRIV",
      seed: 77,
      hostPlayer: { id: "p1", name: "Alice" },
    });
    lobby = addPlayer(lobby, { id: "p2", name: "Bob" }).state;
    lobby = addPlayer(lobby, { id: "p3", name: "Carol" }).state;
    const goalStateA = applyClientEvent(
      lobby,
      "p1",
      { type: "START_MATCH" },
      T0,
    ).state;
    const goalStateB: GameState = structuredClone(goalStateA);
    requireValue(goalStateB.players[1], "p2B").offeredGoals = [
      "contrarian",
      "empire-builder",
    ];
    expect(projectRoomSnapshot(goalStateA, "p1")).toEqual(
      projectRoomSnapshot(goalStateB, "p1"),
    );

    // 2. TURN: rival cash (same tier), private flipped asset name & condition, owned rival condition, rngState, schedule, drawPile
    const turnStateA = createStartedMatch(3, 77);
    const ownedByP2 = makeDeckDeed("rent-studio");
    turnStateA.players[1] = {
      ...requireValue(turnStateA.players[1], "p2"),
      cash: 25_000, // MID tier
      deeds: [ownedByP2],
    };
    turnStateA.deedConditions[ownedByP2.instanceId] = "FLAWED";
    // Same kind (RENTAL) and neighborhood (DOWNTOWN)
    turnStateA.focalCard = toDeedTableCard(makeDeckDeed("rent-townhome"));
    turnStateA.focalDeedCondition = "FLAWED";
    turnStateA.focalDeedInspected = true;

    const turnStateB: GameState = structuredClone(turnStateA);
    requireValue(turnStateB.players[1], "p2B").cash = 55_000; // still MID tier!
    requireValue(turnStateB.players[1], "p2B").secretGoalId = "empire-builder";
    turnStateB.deedConditions[ownedByP2.instanceId] = "GEM";
    turnStateB.focalCard = toDeedTableCard(makeDeckDeed("rent-loft")); // different name, same Downtown Rental
    turnStateB.focalDeedCondition = "GEM";
    turnStateB.rngState = (turnStateA.rngState + 999) >>> 0;
    turnStateB.economySchedule[10] =
      turnStateA.economySchedule[10] === "BOOM" ? "RECESSION" : "BOOM";
    turnStateB.drawPile = [...turnStateA.drawPile].reverse();

    const p3SnapA = projectRoomSnapshot(turnStateA, "p3");
    const p3SnapB = projectRoomSnapshot(turnStateB, "p3");
    expect(p3SnapA).toEqual(p3SnapB);
    expect(p3SnapA.myPrivateDeed).toBeNull();
    expect(p3SnapA.myInspectedCondition).toBeNull();
    expect(p3SnapA.publicFocalSummary).toBe(
      "Alice is reviewing a Downtown Rental…",
    );
    expect("rngState" in p3SnapA).toBe(false);
    expect("economySchedule" in p3SnapA).toBe(false);
    expect("drawPile" in p3SnapA).toBe(false);
    expect("discardPile" in p3SnapA).toBe(false);

    // 3. AUCTION: rival sealed bid amount vs Pass must NOT leak before REVEAL
    const aucStateA = applyClientEvent(
      turnStateA,
      "p1",
      { type: "SEND_TO_AUCTION" },
      T0,
    ).state;
    const bidResA = applyClientEvent(
      aucStateA,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: 24_000 },
      T0 + 1_000,
    );
    const bidResB = applyClientEvent(
      aucStateA,
      "p2",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 1_000,
    );
    expect(bidResA.ok).toBe(true);
    expect(bidResB.ok).toBe(true);
    const submittedA = bidResA.state;
    const submittedB = bidResB.state;
    expect(projectRoomSnapshot(submittedA, "p1")).toEqual(
      projectRoomSnapshot(submittedB, "p1"),
    );
    expect(projectRoomSnapshot(submittedA, "p3")).toEqual(
      projectRoomSnapshot(submittedB, "p3"),
    );
    // Submitting player sees their own bid in myAuctionSubmission
    expect(projectRoomSnapshot(submittedA, "p2").myAuctionSubmission).toEqual({
      submitted: true,
      amount: 24_000,
    });
    expect(projectRoomSnapshot(submittedB, "p2").myAuctionSubmission).toEqual({
      submitted: true,
      amount: null,
    });

    // 4. REVEAL: Auction Sold condition is visible ONLY to winner; No Bids stays hidden from all
    const soldState = applyClientEvent(
      submittedA,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 2_000,
    ).state;
    expect(soldState.phase).toBe("REVEAL");
    expect(projectRoomSnapshot(soldState, "p2").myRevealCondition).toEqual({
      deedName: "Brick Row Townhome",
      condition: "FLAWED",
    });
    expect(projectRoomSnapshot(soldState, "p1").myRevealCondition).toBeNull();
    expect(projectRoomSnapshot(soldState, "p3").myRevealCondition).toBeNull();

    // Paired-state check: changing the underlying deed condition does NOT change seller/rival reveal snapshots
    const soldStateAlt: GameState = structuredClone(soldState);
    soldStateAlt.deedConditions["rent-townhome-1"] = "GEM";
    expect(projectRoomSnapshot(soldState, "p1")).toEqual(
      projectRoomSnapshot(soldStateAlt, "p1"),
    );
    expect(projectRoomSnapshot(soldState, "p3")).toEqual(
      projectRoomSnapshot(soldStateAlt, "p3"),
    );

    // Dismissing reveal clears myRevealCondition even for winner
    const afterDismiss = applyClientEvent(
      soldState,
      "p1",
      { type: "DISMISS_REVEAL" },
      T0 + 3_000,
    ).state;
    expect(
      projectRoomSnapshot(afterDismiss, "p2").myRevealCondition,
    ).toBeNull();

    // No Bids keeps condition hidden from everyone
    const noBidsState = applyClientEvent(
      submittedB,
      "p3",
      { type: "SUBMIT_SEALED_BID", amount: null },
      T0 + 2_000,
    ).state;
    expect(noBidsState.phase).toBe("REVEAL");
    expect(noBidsState.lastReveal?.headline).toBe("No Bids");
    for (const id of ["p1", "p2", "p3"]) {
      expect(projectRoomSnapshot(noBidsState, id).myRevealCondition).toBeNull();
    }
  });
});
