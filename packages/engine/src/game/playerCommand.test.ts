import { asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";
import { applyAction } from "./actions";
import { createGame } from "./createGame";
import { applyPlayerCommand } from "./playerCommand";
import { getActiveSpotlightPlayerId } from "./round";

const playerIds: readonly PlayerId[] = [
  asPlayerId("player-1"),
  asPlayerId("player-2"),
  asPlayerId("player-3"),
  asPlayerId("player-4"),
];

function ready(seed = "player-command-test-seed"): GameState {
  let state = createGame({
    gameId: "test-game",
    seed,
    playerIds,
  });
  for (const playerId of playerIds) {
    const result = applyAction(state, {
      type: "CHOOSE_OBJECTIVE",
      playerId,
      objectiveId: state.players[playerId]!.offeredObjectiveIds[0]!,
    });
    if (!result.ok) throw new Error(result.code);
    state = result.state;
  }
  return state;
}

describe("player command adapter", () => {
  it("rejects recurring investigation before setup completes and leaves state unchanged", () => {
    const state = createGame({
      gameId: "test-game-pre-setup",
      seed: "seed-pre-setup",
      playerIds,
    });
    const card = state.content.cardsByPlayer[playerIds[0]!]!;
    const result = applyPlayerCommand(state, playerIds[0]!, {
      type: "INVESTIGATE_OPPORTUNITY",
      opportunityId: card.id,
    });
    expect(result).toMatchObject({
      ok: false,
      code: "WRONG_PHASE",
      state,
      journalEntries: [],
    });
  });

  it("investigates only the owner's recurring card and consumes no RNG, ids, or cash", () => {
    const state = ready();
    const owner = playerIds[0]!;
    const card = state.content.cardsByPlayer[owner]!;
    const outsider = playerIds[1]!;
    const rejected = applyPlayerCommand(state, outsider, {
      type: "INVESTIGATE_OPPORTUNITY",
      opportunityId: card.id,
    });
    expect(rejected).toMatchObject({
      ok: false,
      state,
      journalEntries: [],
    });
    const accepted = applyPlayerCommand(state, owner, {
      type: "INVESTIGATE_OPPORTUNITY",
      opportunityId: card.id,
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) throw new Error(accepted.code);
    expect(accepted.state.revision).toBe(state.revision + 1);
    expect(accepted.state.counters).toEqual({
      ...state.counters,
      journal: state.counters.journal + 1,
    });
    expect(accepted.state.random).toEqual(state.random);
    expect(accepted.state.finance.cashByPlayer[owner]).toBe(
      state.finance.cashByPlayer[owner]! - card.investigationFeeCents,
    );
    expect(accepted.state.content.cardsByPlayer[owner]!.investigated).toBe(
      true,
    );
    expect(
      applyPlayerCommand(accepted.state, owner, {
        type: "INVESTIGATE_OPPORTUNITY",
        opportunityId: card.id,
      }).ok,
    ).toBe(false);
    assertGameState(accepted.state);
  });

  it("cancels an active capital proposal, advances one spotlight, and rejects a stale actor", () => {
    let state = ready();
    const begun = applyPlayerCommand(state, playerIds[0]!, {
      type: "BEGIN_ROUND",
    });
    if (!begun.ok) throw new Error(begun.code);
    state = begun.state;
    let seller = getActiveSpotlightPlayerId(state)!;
    let asset = Object.values(state.finance.assetsById).find(
      (item) =>
        item.kind === "business" &&
        (item.ownershipByPlayerPpm[seller] ?? 0) > 0,
    );
    while (!asset) {
      const passed = applyPlayerCommand(state, seller, {
        type: "PASS_SPOTLIGHT",
      });
      if (!passed.ok) throw new Error(passed.code);
      state = passed.state;
      if (state.round?.stage !== "spotlight") {
        const next = applyPlayerCommand(state, playerIds[0]!, {
          type: "BEGIN_ROUND",
        });
        if (!next.ok) throw new Error(next.code);
        state = next.state;
      }
      seller = getActiveSpotlightPlayerId(state)!;
      asset = Object.values(state.finance.assetsById).find(
        (item) =>
          item.kind === "business" &&
          (item.ownershipByPlayerPpm[seller] ?? 0) > 0,
      );
    }
    const buyer = playerIds.find((id) => id !== seller)!;
    const opened = applyPlayerCommand(state, seller, {
      type: "OPEN_BUSINESS_CAPITAL",
      assetId: asset.id,
      terms: {
        kind: "secondary-stake-sale",
        sellerPlayerId: seller,
        buyerPlayerId: buyer,
        ownershipPpm: 100_000,
        priceCents: 100_000,
      },
    });
    if (!opened.ok) throw new Error(opened.code);
    const tx = opened.state.activeTransaction;
    if (tx?.kind !== "business-capital") throw new Error("Missing proposal");
    const before = opened.state;
    const stranger = playerIds.find((id) => id !== seller)!;
    expect(
      applyPlayerCommand(before, stranger, {
        type: "CANCEL_ACTIVE_TRANSACTION",
        transactionId: tx.id,
      }),
    ).toMatchObject({ ok: false, state: before, journalEntries: [] });
    const cancelled = applyPlayerCommand(before, seller, {
      type: "CANCEL_ACTIVE_TRANSACTION",
      transactionId: tx.id,
    });
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) throw new Error(cancelled.code);
    expect(cancelled.state.revision).toBe(before.revision + 1);
    expect(cancelled.state.activeTransaction).toBeNull();
    expect(cancelled.state.finance.cashByPlayer).toEqual(
      before.finance.cashByPlayer,
    );
    expect(cancelled.state.round?.spotlightsCompleted).toBe(
      (before.round?.spotlightsCompleted ?? 0) + 1,
    );
    expect(cancelled.journalEntries).toEqual([]);
    assertGameState(cancelled.state);
  });
});
