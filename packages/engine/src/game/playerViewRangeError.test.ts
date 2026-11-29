import { asPlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { cents } from "../finance/money";
import { createGame } from "./createGame";
import { applyPlayerCommand } from "./playerCommand";
import { projectPlayerGameState } from "./playerView";

describe("projectPlayerGameState RangeError resilience", () => {
  it("omits publicPosition instead of crashing projection when a player's valuation overflows", () => {
    const ids = ["p1", "p2", "p3", "p4"].map(asPlayerId);
    let state = createGame({
      gameId: "pv-overflow",
      seed: "pv-overflow-seed",
      playerIds: ids,
    });
    for (const id of ids) {
      const res = applyPlayerCommand(state, id, {
        type: "CHOOSE_OBJECTIVE",
        objectiveId: state.players[id]!.offeredObjectiveIds[0],
      });
      if (!res.ok) throw new Error(res.code);
      state = res.state;
    }

    const overflowPlayer = ids[1]!;
    const observer = ids[0]!;
    const overflowState = {
      ...state,
      finance: {
        ...state.finance,
        cashByPlayer: {
          ...state.finance.cashByPlayer,
          [overflowPlayer]: cents(Number.MAX_SAFE_INTEGER),
        },
        publicMarketsByPlayer: {
          ...state.finance.publicMarketsByPlayer,
          [overflowPlayer]: {
            "broad-market-fund": cents(Number.MAX_SAFE_INTEGER),
            "growth-fund": cents(0),
            "income-defensive-fund": cents(0),
          },
        },
      },
    };

    const observerView = projectPlayerGameState(overflowState, observer);
    const overflowSummary = observerView.players.find(
      (p) => p.playerId === overflowPlayer,
    )!;
    expect(overflowSummary.publicPosition).toBeUndefined();
    const selfSummary = observerView.players.find(
      (p) => p.playerId === observer,
    )!;
    expect(selfSummary.publicPosition).toBeDefined();
  });
});
