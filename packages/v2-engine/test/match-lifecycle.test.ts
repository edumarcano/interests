import {
  createStarterDeck,
  INSPECT_COST,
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
  removePlayer,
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
  state.focalDeedCondition = "STANDARD";
  state.focalDeedInspected = false;
  return deed;
}

function advanceTurnPastAnyCard(state: GameState, nowMs: number): GameState {
  if (state.phase === "REVEAL") {
    const active = state.activePlayerId ?? state.players[0]?.id ?? "p1";
    return applyClientEvent(state, active, { type: "DISMISS_REVEAL" }, nowMs)
      .state;
  }
  const activeId = state.activePlayerId;
  if (!activeId) return state;
  if (state.focalCard?.cardKind === "EVENT") {
    let res: GameState;
    if (!state.focalCard.interactive) {
      res = applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_EVENT" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-flash-dip") {
      res = applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_FLASH_DIP", shares: 0 },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-district-grant") {
      res = applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_DISTRICT_GRANT", neighborhood: "DOWNTOWN" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-surprise-bill") {
      res = applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_SURPRISE_BILL", decision: "PAY" },
        nowMs,
      ).state;
    } else if (state.focalCard.eventId === "evt-renovation") {
      res = applyClientEvent(
        state,
        activeId,
        { type: "RESOLVE_RENOVATION", deedId: null },
        nowMs,
      ).state;
    } else {
      res = applyClientEvent(
        state,
        activeId,
        { type: "SKIP_BUYOUT" },
        nowMs,
      ).state;
    }
    if (res.phase === "REVEAL") {
      return applyClientEvent(res, activeId, { type: "DISMISS_REVEAL" }, nowMs)
        .state;
    }
    return res;
  }
  if (state.focalCard?.cardKind === "DEED") {
    let cur = applyClientEvent(
      state,
      activeId,
      { type: "SEND_TO_AUCTION" },
      nowMs,
    ).state;
    for (const p of cur.players) {
      if (p.id === activeId) continue;
      cur = applyClientEvent(
        cur,
        p.id,
        { type: "SUBMIT_SEALED_BID", amount: null },
        nowMs,
      ).state;
    }
    if (cur.phase === "REVEAL") {
      cur = applyClientEvent(
        cur,
        activeId,
        { type: "DISMISS_REVEAL" },
        nowMs,
      ).state;
    }
    return cur;
  }
  return applyClientEvent(state, activeId, { type: "PASS_TURN" }, nowMs).state;
}

export function createStartedMatch(playerCount: number, seed = 42): GameState {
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
  state = started.state;
  expect(state.phase).toBe("GOAL_SELECT");

  for (const player of state.players) {
    const offered = player.offeredGoals?.[0];
    if (!offered) throw new Error("Missing offered goal");
    const picked = applyClientEvent(
      state,
      player.id,
      { type: "SELECT_GOAL", goalId: offered },
      T0,
    );
    expect(picked.ok).toBe(true);
    state = picked.state;
  }
  expect(state.phase).toBe("TURN");
  return state;
}

describe("lobby, goal select, and turn lifecycle", () => {
  it("supports creating a lobby, joining up to 6 players, and host transfer on remove", () => {
    let state = createLobbyState({
      roomCode: "TEST",
      seed: 1,
      hostPlayer: { id: "p1", name: "  Alice  " },
    });
    expect(state.players[0]?.name).toBe("Alice");
    expect(state.players[0]?.cash).toBe(STARTING_CASH);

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

  it("enforces GOAL_SELECT (Pick 1 of 2) before Round 1 starts with no countdown timer", () => {
    let state = createLobbyState({
      roomCode: "GOAL",
      seed: 7,
      hostPlayer: { id: "p1", name: "Alice" },
    });
    state = addPlayer(state, { id: "p2", name: "Bob" }).state;
    state = addPlayer(state, { id: "p3", name: "Carol" }).state;

    state = applyClientEvent(state, "p1", { type: "START_MATCH" }, T0).state;
    expect(state.phase).toBe("GOAL_SELECT");
    expect(getNextAlarmMs(state)).toBeNull();

    for (const p of state.players) {
      expect(p.offeredGoals).toHaveLength(2);
      expect(new Set(p.offeredGoals).size).toBe(2);
    }

    // Cannot pick an unoffered goal
    const p1Offered = state.players[0]?.offeredGoals ?? [];
    const badPick = applyClientEvent(
      state,
      "p1",
      {
        type: "SELECT_GOAL",
        goalId: p1Offered.includes("auction-shark")
          ? p1Offered.includes("loan-shark")
            ? "contrarian"
            : "loan-shark"
          : "auction-shark",
      },
      T0,
    );
    expect(badPick.ok).toBe(false);
    if (!badPick.ok) expect(badPick.error.code).toBe("INVALID_GOAL_CHOICE");

    // Host force-advance starts Round 1 cleanly for AFK players
    const forced = applyClientEvent(
      state,
      "p1",
      { type: "HOST_FORCE_ADVANCE" },
      T0,
    );
    expect(forced.ok).toBe(true);
    expect(forced.state.phase).toBe("TURN");
    expect(forced.state.round).toBe(1);
    expect(forced.state.players.every((p) => p.secretGoalId !== null)).toBe(
      true,
    );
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
    expect(a.players.every((p) => p.secretGoalId !== null)).toBe(true);
  });

  it("generates an economy schedule starting STEADY and shifting every 2 to 3 rounds", () => {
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

  it("blocks free PASS_TURN discard on Asset cards and rejects non-active players", () => {
    const state = createStartedMatch(3, 11);
    ensureFocalDeed(state);
    const rev = state.revision;

    const r1 = applyClientEvent(state, "p2", { type: "BUY_DEED" }, T0);
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error.code).toBe("NOT_ACTIVE_PLAYER");
      expect(r1.state).toBe(state);
      expect(r1.state.revision).toBe(rev);
    }

    const noDiscard = applyClientEvent(state, "p1", { type: "PASS_TURN" }, T0);
    expect(noDiscard.ok).toBe(false);
    if (!noDiscard.ok) {
      expect(noDiscard.error.code).toBe("INVALID_PHASE");
    }
  });

  it("supports $5k private Inspect, BUY_DEED, and economy-scaled voluntary bank buyback (100%/80%/70%)", () => {
    let state = createStartedMatch(3, 17);
    const deed = ensureFocalDeed(state);
    state.players[0] = {
      ...(state.players[0] as (typeof state.players)[number]),
      cash: 80_000,
    };
    state.focalDeedCondition = "GEM";

    // Inspect privately costs $5k and cannot be repeated
    const inspected = applyClientEvent(
      state,
      "p1",
      { type: "INSPECT_DEED" },
      T0,
    );
    expect(inspected.ok).toBe(true);
    state = inspected.state;
    expect(state.focalDeedInspected).toBe(true);
    expect(state.players[0]?.cash).toBe(80_000 - INSPECT_COST);
    expect(
      state.recentLog[state.recentLog.length - 1]?.text.toLowerCase(),
    ).not.toContain("gem");

    const inspectAgain = applyClientEvent(
      state,
      "p1",
      { type: "INSPECT_DEED" },
      T0,
    );
    expect(inspectAgain.ok).toBe(false);
    if (!inspectAgain.ok) {
      expect(inspectAgain.error.code).toBe("ALREADY_INSPECTED");
    }

    const bought = applyClientEvent(
      state,
      "p1",
      { type: "BUY_DEED" },
      T0 + 100,
    );
    expect(bought.ok).toBe(true);
    state = bought.state;
    expect(state.deedConditions[deed.instanceId]).toBe("GEM");
    expect(state.players[0]?.cash).toBe(80_000 - INSPECT_COST - deed.cost);
    expect(state.activePlayerId).toBe("p2");

    // Advance to Round 2 (BOOM -> 100% voluntary buyback)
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
    state.economySchedule[1] = "BOOM";
    const cashBeforeBoomSell = state.players[0]?.cash ?? 0;
    const soldBoom = applyClientEvent(
      state,
      "p1",
      { type: "SELL_DEED", deedId: deed.instanceId },
      T0 + 500,
    );
    expect(soldBoom.ok).toBe(true);
    expect(soldBoom.state.players[0]?.cash).toBe(
      cashBeforeBoomSell + deed.cost,
    );
    expect(soldBoom.state.deedConditions[deed.instanceId]).toBeUndefined();

    // Check STEADY (80%) and RECESSION (70%) buybacks on a fresh deed
    const steadyState = structuredClone(state);
    steadyState.economySchedule[1] = "STEADY";
    const soldSteady = applyClientEvent(
      steadyState,
      "p1",
      { type: "SELL_DEED", deedId: deed.instanceId },
      T0 + 500,
    );
    expect(soldSteady.state.players[0]?.cash).toBe(
      cashBeforeBoomSell + Math.round((deed.cost * 80) / 100),
    );

    const recState = structuredClone(state);
    recState.economySchedule[1] = "RECESSION";
    const soldRec = applyClientEvent(
      recState,
      "p1",
      { type: "SELL_DEED", deedId: deed.instanceId },
      T0 + 500,
    );
    expect(soldRec.state.players[0]?.cash).toBe(
      cashBeforeBoomSell + Math.round((deed.cost * 70) / 100),
    );
  });

  it("allows trading Index Fund shares once per turn and enforces funds/shares", () => {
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

    const buyTwo = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: 2 },
      T0,
    );
    expect(buyTwo.ok).toBe(true);
    state = buyTwo.state;
    expect(state.players[0]?.indexShares).toBe(2);
    expect(state.players[0]?.cash).toBe(STARTING_CASH - 2 * price);

    const secondTrade = applyClientEvent(
      state,
      "p1",
      { type: "TRADE_INDEX", deltaShares: -1 },
      T0,
    );
    expect(secondTrade.ok).toBe(false);
    if (!secondTrade.ok) {
      expect(secondTrade.error.code).toBe("ALREADY_TRADED_INDEX");
    }

    const passed = advanceTurnPastAnyCard(state, T0);
    expect(passed.hasTradedIndexThisTurn).toBe(false);
  });

  it("has no turn timer and supports host skip escape hatch + connection tracking", () => {
    let state = createStartedMatch(3, 33);
    const disconnected = setPlayerConnected(state, "p1", false);
    expect(disconnected.ok).toBe(true);
    state = disconnected.state;
    expect(state.players[0]?.connected).toBe(false);
    expect(getNextAlarmMs(state)).toBeNull();

    const nonHostSkip = applyClientEvent(
      state,
      "p2",
      { type: "HOST_FORCE_ADVANCE" },
      T0,
    );
    expect(nonHostSkip.ok).toBe(false);
    if (!nonHostSkip.ok) expect(nonHostSkip.error.code).toBe("NOT_HOST");

    const skipped = applyClientEvent(
      state,
      "p1",
      { type: "HOST_FORCE_ADVANCE" },
      T0,
    );
    expect(skipped.ok).toBe(true);
    expect(skipped.state.activePlayerId).toBe("p2");
    expect(skipped.state.discardPile).toHaveLength(1);
  });
});
