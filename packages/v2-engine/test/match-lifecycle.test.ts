import {
  createStarterDeck,
  TURN_AFK_TIMEOUT_MS,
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
  removePlayer,
  resolveExpiredTimers,
  setPlayerConnected,
} from "../src";

const T0 = 1_700_000_000_000;

function ensureFocalDeed(state: GameState) {
  if (state.focalCard?.cardKind === "DEED") {
    return state.focalCard;
  }
  const deed = toDeedTableCard(
    createStarterDeck(1)[0] as ReturnType<typeof createStarterDeck>[number],
  );
  state.focalCard = deed;
  return deed;
}

function advanceTurnPastAnyCard(state: GameState, nowMs: number): GameState {
  const activeId = state.activePlayerId;
  if (!activeId) return state;
  if (state.focalCard?.cardKind === "EVENT") {
    if (!state.focalCard.interactive) {
      return applyClientEvent(state, activeId, { type: "RESOLVE_EVENT" }, nowMs)
        .state;
    }
    if (state.focalCard.eventId === "evt-flash-dip") {
      return applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_FLASH_DIP", shares: 0 },
        nowMs,
      ).state;
    }
    if (state.focalCard.eventId === "evt-district-grant") {
      return applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
        nowMs,
      ).state;
    }
    return applyClientEvent(state, activeId, { type: "SKIP_BUYOUT" }, nowMs)
      .state;
  }
  return applyClientEvent(state, activeId, { type: "PASS_TURN" }, nowMs).state;
}

function createStartedMatch(playerCount: number, seed = 42): GameState {
  let state = createLobbyState({
    roomCode: "ABCD",
    seed,
    hostPlayer: { id: "p1", name: "Alice" },
  });
  for (let i = 2; i <= playerCount; i += 1) {
    const added = addPlayer(state, { id: `p${i}`, name: `Player ${i}` });
    expect(added.ok).toBe(true);
    if (added.ok) state = added.state;
  }
  const started = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0);
  expect(started.ok).toBe(true);
  if (!started.ok) throw new Error(started.error.message);
  return started.state;
}

describe("lobby and turn lifecycle", () => {
  it("supports creating a lobby, joining up to 6 players, and host transfer on remove", () => {
    let state = createLobbyState({
      roomCode: "TEST",
      seed: 1,
      hostPlayer: { id: "p1", name: "  Alice  " },
    });
    expect(state.players[0]?.name).toBe("Alice");

    for (let i = 2; i <= 6; i += 1) {
      const res = addPlayer(state, { id: `p${i}`, name: `P${i}` });
      expect(res.ok).toBe(true);
      if (res.ok) state = res.state;
    }

    const overflow = addPlayer(state, { id: "p7", name: "P7" });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error.code).toBe("TOO_MANY_PLAYERS");
      expect(overflow.state).toBe(state);
    }

    const badName = addPlayer(removePlayer(state, "p6").state, {
      id: "p6b",
      name: "   ",
    });
    expect(badName.ok).toBe(false);
    if (!badName.ok) expect(badName.error.code).toBe("INVALID_NAME");

    const hostLeft = removePlayer(state, "p1");
    expect(hostLeft.ok).toBe(true);
    if (hostLeft.ok) {
      expect(hostLeft.state.hostPlayerId).toBe("p2");
      expect(hostLeft.state.players).toHaveLength(5);
    }
  });

  it("enforces host-only start and minimum 3 players", () => {
    let state = createLobbyState({
      roomCode: "STRT",
      seed: 7,
      hostPlayer: { id: "p1", name: "Alice" },
    });
    state = addPlayer(state, { id: "p2", name: "Bob" }).state;

    const tooFew = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0);
    expect(tooFew.ok).toBe(false);
    if (!tooFew.ok) {
      expect(tooFew.error.code).toBe("NOT_ENOUGH_PLAYERS");
      expect(tooFew.state.revision).toBe(state.revision);
    }

    state = addPlayer(state, { id: "p3", name: "Carol" }).state;
    const notHost = applyClientEvent(state, "p2", { type: "START_MATCH" }, T0);
    expect(notHost.ok).toBe(false);
    if (!notHost.ok) {
      expect(notHost.error.code).toBe("NOT_HOST");
      expect(notHost.state).toBe(state);
    }
  });

  it("produces deterministic matches and remains strictly JSON-compatible", () => {
    const a = createStartedMatch(4, 12345);
    const b = createStartedMatch(4, 12345);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);

    const assignedGoals = a.players.map((p) => p.secretGoalId);
    expect(new Set(assignedGoals).size).toBe(4);
    expect(assignedGoals.every((g) => g !== null)).toBe(true);
  });

  it("generates an economy schedule starting STEADY and shifting every 2–3 rounds", () => {
    const state = createStartedMatch(3, 999);
    expect(state.economySchedule).toHaveLength(12);
    expect(state.economySchedule[0]).toBe("STEADY");

    let runStart = 0;
    while (runStart < state.economySchedule.length) {
      const current = state.economySchedule[runStart];
      let runEnd = runStart + 1;
      while (
        runEnd < state.economySchedule.length &&
        state.economySchedule[runEnd] === current
      ) {
        runEnd += 1;
      }
      const runLength = runEnd - runStart;
      if (runEnd < state.economySchedule.length) {
        expect(runLength).toBeGreaterThanOrEqual(2);
        expect(runLength).toBeLessThanOrEqual(3);
        expect(state.economySchedule[runEnd]).not.toBe(current);
      } else {
        expect(runLength).toBeLessThanOrEqual(3);
      }
      runStart = runEnd;
    }
  });

  it("rejects non-active player actions without mutating state or revision", () => {
    const state = createStartedMatch(3, 11);
    const rev = state.revision;

    const r1 = applyClientEvent(state, "p2", { type: "PASS_TURN" }, T0);
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error.code).toBe("NOT_ACTIVE_PLAYER");
      expect(r1.state).toBe(state);
      expect(r1.state.revision).toBe(rev);
    }

    const r2 = applyClientEvent(
      state,
      "p2",
      { type: "TRADE_INDEX", deltaShares: 1 },
      T0,
    );
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error.code).toBe("NOT_ACTIVE_PLAYER");
      expect(r2.state).toBe(state);
    }
  });

  it("handles BUY_DEED, insufficient funds, and voluntary 80% SELL_DEED", () => {
    let state = createStartedMatch(3, 17);
    const deed = ensureFocalDeed(state);

    // Make deed affordable if needed
    const p1 = state.players[0];
    if (!p1) throw new Error("Missing p1");
    state.players[0] = {
      ...p1,
      cash: 80_000,
    };

    const bought = applyClientEvent(
      state,
      "p1",
      { type: "BUY_DEED" },
      T0 + 100,
    );
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    state = bought.state;
    expect(state.players[0]?.cash).toBe(80_000 - deed.cost);
    expect(state.players[0]?.deeds.map((d) => d.instanceId)).toEqual([
      deed.instanceId,
    ]);
    expect(state.activePlayerId).toBe("p2");

    // Advance back to p1's turn on round 2
    state = advanceTurnPastAnyCard(state, T0 + 200);
    state = advanceTurnPastAnyCard(state, T0 + 300);
    expect(state.phase).toBe("ROUND_SLIP");
    for (const p of state.players) {
      state = applyClientEvent(
        state,
        p.id,
        { type: "READY_NEXT_ROUND" },
        T0 + 400,
      ).state;
    }
    expect(state.phase).toBe("TURN");
    expect(state.activePlayerId).toBe("p1");

    const cashBeforeSell = state.players[0]?.cash ?? 0;
    const discardBefore = state.discardPile.length;
    const sold = applyClientEvent(
      state,
      "p1",
      { type: "SELL_DEED", deedId: deed.instanceId },
      T0 + 500,
    );
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.state.players[0]?.cash).toBe(
      cashBeforeSell + Math.round((deed.cost * 80) / 100),
    );
    expect(sold.state.players[0]?.deeds).toHaveLength(0);
    expect(sold.state.discardPile.length).toBe(discardBefore + 1);

    // Reject selling a deed you no longer own
    const sellAgain = applyClientEvent(
      sold.state,
      "p1",
      { type: "SELL_DEED", deedId: deed.instanceId },
      T0 + 600,
    );
    expect(sellAgain.ok).toBe(false);
    if (!sellAgain.ok) expect(sellAgain.error.code).toBe("DEED_NOT_OWNED");
  });

  it("allows trading Index Fund shares at most once per turn and checks funds/shares", () => {
    let state = createStartedMatch(3, 55);
    const price = getCurrentIndexPrice(state);

    const tooMany = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: 10 },
      T0,
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error.code).toBe("INSUFFICIENT_FUNDS");

    const sellNone = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: -1 },
      T0,
    );
    expect(sellNone.ok).toBe(false);
    if (!sellNone.ok) expect(sellNone.error.code).toBe("INSUFFICIENT_SHARES");

    const buyTwo = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: 2 },
      T0,
    );
    expect(buyTwo.ok).toBe(true);
    if (!buyTwo.ok) return;
    state = buyTwo.state;
    expect(state.players[0]?.indexShares).toBe(2);
    expect(state.players[0]?.cash).toBe(50_000 - 2 * price);

    const secondTrade = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: -1 },
      T0,
    );
    expect(secondTrade.ok).toBe(false);
    if (!secondTrade.ok)
      expect(secondTrade.error.code).toBe("ALREADY_TRADED_INDEX");

    // Passing resets the flag for p2
    const passed = advanceTurnPastAnyCard(state, T0);
    expect(passed.hasTradedIndexThisTurn).toBe(false);
  });

  it("reshuffles discard pile when draw pile empties and handles zero-card edge cleanly", () => {
    const state = createStartedMatch(3, 21);
    const recycled = state.drawPile.splice(0, state.drawPile.length);
    state.discardPile = recycled;
    state.focalCard = null;

    const passed = applyClientEvent(state, "p1", { type: "PASS_TURN" }, T0);
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.state.focalCard).not.toBeNull();
    expect(passed.state.discardPile).toHaveLength(0);
    expect(passed.state.drawPile).toHaveLength(recycled.length - 1);

    // Simulate all 32 deeds held simultaneously
    const emptyDeckState: GameState = {
      ...passed.state,
      drawPile: [],
      discardPile: [],
      focalCard: null,
    };
    const buyNone = applyClientEvent(
      emptyDeckState,
      "p2",
      { type: "BUY_DEED" },
      T0,
    );
    expect(buyNone.ok).toBe(false);
    if (!buyNone.ok) expect(buyNone.error.code).toBe("NO_FOCAL_CARD");

    const passEmpty = applyClientEvent(
      emptyDeckState,
      "p2",
      { type: "PASS_TURN" },
      T0,
    );
    expect(passEmpty.ok).toBe(true);
  });

  it("auto-passes active turn after 45s AFK timeout and tracks player connection state", () => {
    let state = createStartedMatch(3, 33);
    const disconnected = setPlayerConnected(state, "p1", false);
    expect(disconnected.ok).toBe(true);
    state = disconnected.state;
    expect(state.players[0]?.connected).toBe(false);

    expect(getNextAlarmMs(state)).toBe(T0 + TURN_AFK_TIMEOUT_MS);
    expect(resolveExpiredTimers(state, T0 + TURN_AFK_TIMEOUT_MS - 1)).toBe(
      state,
    );

    const timedOut = resolveExpiredTimers(state, T0 + TURN_AFK_TIMEOUT_MS);
    expect(timedOut.activePlayerId).toBe("p2");
    expect(timedOut.discardPile).toHaveLength(1);
    expect(timedOut.revision).toBe(state.revision + 1);
  });
});
