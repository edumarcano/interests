import { SECRET_GOAL_BONUS, STARTER_DEED_TEMPLATES } from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyClientEvent,
  computeStandings,
  createLobbyState,
  type GameState,
  projectRoomSnapshot,
  resolveExpiredTimers,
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

function resolveTurnEvent(
  state: GameState,
  activeId: string,
  clock: number,
): GameState {
  const card = state.focalCard;
  if (card?.cardKind !== "EVENT") return state;
  if (!card.interactive) {
    return applyClientEvent(state, activeId, { type: "RESOLVE_EVENT" }, clock)
      .state;
  }
  if (card.eventId === "evt-flash-dip") {
    return applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_FLASH_DIP", shares: 0 },
      clock,
    ).state;
  }
  if (card.eventId === "evt-district-grant") {
    return applyClientEvent(
      state,
      activeId,
      { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
      clock,
    ).state;
  }
  return applyClientEvent(state, activeId, { type: "SKIP_BUYOUT" }, clock)
    .state;
}

function runSimulatedMatch(playerCount: number, seed: number): GameState {
  let state = createLobbyState({
    roomCode: `SIM${playerCount}`,
    seed,
    hostPlayer: { id: "p1", name: "Alice" },
  });
  for (let i = 2; i <= playerCount; i += 1) {
    state = addPlayer(state, { id: `p${i}`, name: `P${i}` }).state;
  }
  const started = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0);
  if (!started.ok) throw new Error(started.error.message);
  state = started.state;

  let clock = T0 + 1_000;
  let guard = 0;
  while (state.phase !== "FINISHED") {
    guard += 1;
    if (guard > 500) throw new Error("Simulation exceeded max steps");

    if (state.phase === "TURN") {
      const activeId = requireValue(state.activePlayerId, "activePlayerId");
      const active = requireValue(
        state.players.find((p) => p.id === activeId),
        "active player",
      );
      const deed = state.focalCard;

      // Occasionally request + fund a loan in early rounds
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
        const bought = applyClientEvent(
          state,
          activeId,
          { type: "BUY_DEED" },
          clock,
        );
        if (!bought.ok) throw new Error(bought.error.message);
        state = bought.state;
      } else if (deed && guard % 3 === 1) {
        const sent = applyClientEvent(
          state,
          activeId,
          { type: "SEND_TO_AUCTION" },
          clock,
        );
        if (!sent.ok) throw new Error(sent.error.message);
        state = sent.state;
        const bidder = requireValue(
          state.players.find((p) => p.id !== activeId),
          "rival bidder",
        );
        const bid = applyClientEvent(
          state,
          bidder.id,
          { type: "PLACE_BID" },
          clock + 2_000,
        );
        if (bid.ok) state = bid.state;
        const auction = requireValue(state.activeAuction, "activeAuction");
        clock = auction.endsAtMs;
        state = resolveExpiredTimers(state, clock);
      } else {
        if (active.cash >= 15_000 && !state.hasTradedIndexThisTurn) {
          const trade = applyClientEvent(
            state,
            activeId,
            { type: "TRADE_INDEX", deltaShares: 1 },
            clock,
          );
          if (trade.ok) state = trade.state;
        }
        const passed = applyClientEvent(
          state,
          activeId,
          { type: "PASS_TURN" },
          clock + 500,
        );
        if (!passed.ok) throw new Error(passed.error.message);
        state = passed.state;
      }
      clock += 5_000;
    } else if (state.phase === "ROUND_SLIP") {
      for (const player of state.players) {
        const ready = applyClientEvent(
          state,
          player.id,
          { type: "READY_NEXT_ROUND" },
          clock,
        );
        if (!ready.ok) throw new Error(ready.error.message);
        state = ready.state;
        if (state.phase !== "ROUND_SLIP") break;
      }
      clock += 2_000;
    }
  }

  return state;
}

describe("full match simulations", () => {
  it("completes a full 3-player (12-round) match cleanly with all loans settled", () => {
    const finalState = runSimulatedMatch(3, 303);
    expect(finalState.phase).toBe("FINISHED");
    expect(finalState.round).toBe(12);
    expect(finalState.maxRounds).toBe(12);
    expect(finalState.loans.every((l) => l.status !== "ACTIVE")).toBe(true);

    const snap = projectRoomSnapshot(finalState, "p1");
    expect(snap.standings).toHaveLength(3);
    expect(snap.winnerIds?.length).toBeGreaterThanOrEqual(1);
    expect(snap.players.every((p) => p.secretGoalId !== null)).toBe(true);
  });

  it("completes a full 6-player (10-round) match cleanly", () => {
    const finalState = runSimulatedMatch(6, 606);
    expect(finalState.phase).toBe("FINISHED");
    expect(finalState.round).toBe(10);
    expect(finalState.maxRounds).toBe(10);
    expect(finalState.players).toHaveLength(6);

    const snap = projectRoomSnapshot(finalState, "p6");
    expect(snap.standings).toHaveLength(6);
    expect(snap.winnerIds?.length).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(JSON.stringify(finalState))).toEqual(finalState);
  });

  it("sets 12 rounds for 4 players and 10 rounds for 5 players", () => {
    const p4 = runSimulatedMatch(4, 404);
    expect(p4.maxRounds).toBe(12);
    const p5 = runSimulatedMatch(5, 505);
    expect(p5.maxRounds).toBe(10);
  });

  it("preserves non-negative cash, safe integers, 32 deeds, and 16 events across random interleaved actions", () => {
    const assertInvariants = (s: GameState) => {
      const deedCards =
        s.drawPile.filter((c) => c.cardKind === "DEED").length +
        s.discardPile.filter((c) => c.cardKind === "DEED").length +
        (s.focalCard?.cardKind === "DEED" ? 1 : 0) +
        s.players.reduce((sum, p) => sum + p.deeds.length, 0);
      const eventCards =
        s.drawPile.filter((c) => c.cardKind === "EVENT").length +
        s.discardPile.filter((c) => c.cardKind === "EVENT").length +
        (s.focalCard?.cardKind === "EVENT" ? 1 : 0);
      expect(deedCards).toBe(32);
      expect(eventCards).toBe(16);
      for (const p of s.players) {
        expect(Number.isSafeInteger(p.cash)).toBe(true);
        expect(p.cash).toBeGreaterThanOrEqual(0);
        expect(Number.isSafeInteger(p.indexShares)).toBe(true);
        expect(p.indexShares).toBeGreaterThanOrEqual(0);
      }
      expect(s.recentLog.length).toBeLessThanOrEqual(25);
    };

    for (let seed = 1; seed <= 25; seed += 1) {
      const playerCount = 3 + (seed % 4);
      let state = createLobbyState({
        roomCode: `FZ${seed}`,
        seed: seed * 101,
        hostPlayer: { id: "p1", name: "P1" },
      });
      for (let i = 2; i <= playerCount; i += 1) {
        state = addPlayer(state, { id: `p${i}`, name: `P${i}` }).state;
      }
      state = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0).state;
      let rng = seed * 997;
      const pick = (n: number) => {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
        return rng % n;
      };
      let clock = T0 + 1_000;
      let steps = 0;

      while (state.phase !== "FINISHED" && steps < 600) {
        steps += 1;
        if (state.phase === "TURN") {
          const activeId = requireValue(state.activePlayerId, "activePlayerId");
          const active = requireValue(
            state.players.find((p) => p.id === activeId),
            "active",
          );
          // Randomly request/fund a loan (including by rivals)
          if (!state.openLoanRequest && pick(4) === 0) {
            const principal = ([15_000, 25_000, 40_000] as const)[pick(3)] as
              | 15_000
              | 25_000
              | 40_000;
            const req = applyClientEvent(
              state,
              state.players[pick(playerCount)]?.id ?? activeId,
              { type: "REQUEST_LOAN", principal },
              clock,
            );
            if (req.ok) state = req.state;
          }
          if (state.openLoanRequest && pick(2) === 0) {
            const lenderId = state.players[pick(playerCount)]?.id ?? activeId;
            const funded = applyClientEvent(
              state,
              lenderId,
              { type: "FUND_LOAN", loanRequestId: state.openLoanRequest.id },
              clock,
            );
            if (funded.ok) state = funded.state;
          }
          if (pick(3) === 0) {
            const delta = pick(2) === 0 ? 1 + pick(3) : -(1 + pick(2));
            const traded = applyClientEvent(
              state,
              activeId,
              { type: "TRADE_INDEX", deltaShares: delta },
              clock,
            );
            if (traded.ok) state = traded.state;
          }
          if (active.deeds.length > 0 && pick(6) === 0) {
            const sold = applyClientEvent(
              state,
              activeId,
              { type: "SELL_DEED", deedId: active.deeds[0]?.instanceId ?? "" },
              clock,
            );
            if (sold.ok) state = sold.state;
          }

          if (state.focalCard?.cardKind === "EVENT") {
            state = resolveTurnEvent(state, activeId, clock);
          } else {
            const roll = pick(3);
            if (roll === 0) {
              const bought = applyClientEvent(
                state,
                activeId,
                { type: "BUY_DEED" },
                clock,
              );
              state = bought.ok
                ? bought.state
                : applyClientEvent(
                    state,
                    activeId,
                    { type: "PASS_TURN" },
                    clock,
                  ).state;
            } else if (roll === 1 && state.focalCard) {
              state = applyClientEvent(
                state,
                activeId,
                { type: "SEND_TO_AUCTION" },
                clock,
              ).state;
            } else {
              state = applyClientEvent(
                state,
                activeId,
                { type: "PASS_TURN" },
                clock,
              ).state;
            }
          }
          clock += 1_000;
        } else if (state.phase === "AUCTION" && state.activeAuction) {
          // Try random bids AND random loan request/funding (including by highBidderId!)
          for (let b = 0; b < 3; b += 1) {
            const pid = state.players[pick(playerCount)]?.id ?? "p1";
            const bid = applyClientEvent(
              state,
              pid,
              { type: "PLACE_BID" },
              clock + b * 200,
            );
            if (bid.ok) state = bid.state;
            if (!state.openLoanRequest && pick(2) === 0) {
              const req = applyClientEvent(
                state,
                pid,
                { type: "REQUEST_LOAN", principal: 15_000 },
                clock + b * 200,
              );
              if (req.ok) state = req.state;
            }
            if (state.openLoanRequest) {
              const lenderId = state.activeAuction?.highBidderId ?? pid;
              const funded = applyClientEvent(
                state,
                lenderId,
                { type: "FUND_LOAN", loanRequestId: state.openLoanRequest.id },
                clock + b * 200 + 50,
              );
              if (funded.ok) state = funded.state;
            }
          }
          clock = requireValue(state.activeAuction, "activeAuction").endsAtMs;
          state = resolveExpiredTimers(state, clock);
        } else if (state.phase === "ROUND_SLIP") {
          clock = requireValue(state.roundSlipEndsAtMs, "roundSlipEndsAtMs");
          state = resolveExpiredTimers(state, clock);
        }
        assertInvariants(state);
      }

      expect(state.phase).toBe("FINISHED");
      expect(state.loans.every((l) => l.status !== "ACTIVE")).toBe(true);
    }
  });
});

describe("tie-breakers and secret goal bonus", () => {
  it("breaks ties by liquid cash, then deeds owned, then shared victory", () => {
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
        // p1: NW = 40k + 35k = 75k (more cash)
        {
          id: "p1",
          name: "CashWinner",
          cash: 40_000,
          deeds: [makeDeckDeed("rent-studio")],
          indexShares: 0,
          secretGoalId: "landlord",
          loansCollectedCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        // p2: NW = 25k + 50k = 75k (less cash than p1)
        {
          id: "p2",
          name: "LessCash",
          cash: 25_000,
          deeds: [makeDeckDeed("rent-triplex")],
          indexShares: 0,
          secretGoalId: "landlord",
          loansCollectedCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        // p3: NW = 25k + 50k = 75k, same cash as p2, 0 deeds + 5 index shares
        {
          id: "p3",
          name: "NoDeeds",
          cash: 25_000,
          deeds: [],
          indexShares: 5,
          secretGoalId: "landlord",
          loansCollectedCount: 0,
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

    // Shared victory when finalNetWorth, cash, and deedsOwned match exactly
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

    const tiedSnap = projectRoomSnapshot(tiedState, "p1");
    expect(tiedSnap.winnerIds).toEqual(["p1", "p2"]);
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
          indexShares: 0,
          secretGoalId: "builder",
          loansCollectedCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p2",
          name: "IndexPro",
          cash: 10_000,
          deeds: [],
          indexShares: 6, // 60k + 10k cash = 70k base, +40k bonus = 110k final!
          secretGoalId: "index-investor",
          loansCollectedCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
        {
          id: "p3",
          name: "Third",
          cash: 20_000,
          deeds: [],
          indexShares: 0,
          secretGoalId: "landlord",
          loansCollectedCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
        },
      ],
    };

    const midGameSnap = projectRoomSnapshot(state, "p1");
    expect(midGameSnap.players.find((p) => p.id === "p2")?.netWorth).toBe(
      70_000,
    );

    const finishedSnap = projectRoomSnapshot(
      { ...state, phase: "FINISHED" },
      "p1",
    );
    expect(finishedSnap.players.find((p) => p.id === "p2")?.netWorth).toBe(
      70_000 + SECRET_GOAL_BONUS,
    );
    expect(finishedSnap.winnerIds).toEqual(["p2"]);
  });
});

describe("paired-state privacy regression", () => {
  it("never leaks other players' secret goals, draw pile, rngState, or distant economy schedule", () => {
    let stateA = createLobbyState({
      roomCode: "PRIV",
      seed: 77,
      hostPlayer: { id: "p1", name: "Alice" },
    });
    stateA = addPlayer(stateA, { id: "p2", name: "Bob" }).state;
    stateA = addPlayer(stateA, { id: "p3", name: "Carol" }).state;
    const started = applyClientEvent(stateA, "p1", { type: "START_MATCH" }, T0);
    if (!started.ok) throw new Error(started.error.message);
    stateA = started.state;

    // Build paired state changing ONLY hidden information not visible to p1
    const stateB: GameState = structuredClone(stateA);
    const p2B = requireValue(stateB.players[1], "stateB p2");
    p2B.secretGoalId =
      stateA.players[1]?.secretGoalId === "banker" ? "builder" : "banker";
    stateB.rngState = (stateA.rngState + 999) >>> 0;
    stateB.economySchedule[10] =
      stateA.economySchedule[10] === "BOOM" ? "CRUNCH" : "BOOM";
    stateB.drawPile = [...stateA.drawPile].reverse();

    const snapA = projectRoomSnapshot(stateA, "p1");
    const snapB = projectRoomSnapshot(stateB, "p1");
    expect(snapA).toEqual(snapB);

    // Explicitly assert allowlist keys exclude internal fields
    expect("rngState" in snapA).toBe(false);
    expect("economySchedule" in snapA).toBe(false);
    expect("drawPile" in snapA).toBe(false);
    expect("discardPile" in snapA).toBe(false);
    expect(snapA.myPlayerId).toBe("p1");
    expect(snapA.mySecretGoal?.id).toBe(stateA.players[0]?.secretGoalId);
    expect(snapA.players.every((p) => p.secretGoalId === null)).toBe(true);

    // Once FINISHED, goals are revealed
    const finA = projectRoomSnapshot({ ...stateA, phase: "FINISHED" }, "p1");
    const finB = projectRoomSnapshot({ ...stateB, phase: "FINISHED" }, "p1");
    expect(finA.players[1]?.secretGoalId).not.toBe(
      finB.players[1]?.secretGoalId,
    );
  });
});
