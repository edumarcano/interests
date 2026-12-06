import { asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { getCareerOffers } from "../game/career";
import { createGame } from "../game/createGame";
import {
  applyPlayerCommand,
  type WirePlayerCommand,
} from "../game/playerCommand";
import { projectPlayerGameState } from "../game/playerView";
import { getActiveSpotlightPlayerId } from "../game/round";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";

/**
 * Mirrors apps/web/e2e/objectiveVictory.spec.ts: the same seed and ordinary button plan,
 * proven here through the engine so the browser run cannot silently drift from the rules.
 */
const SEED = "m8-acceptance-executive-owner-3";
const MAJOR_QUARTERS = [1, 3, 5, 8, 10, 12];
const EXECUTIVE_QUARTER = 6;
const FINALE_QUARTER = 20;
const FUND_BUYS: Readonly<Record<number, number>> = {
  11: 7_702_400,
  13: 11_928_800,
  14: 7_199_200,
  15: 7_340_800,
  16: 7_385_200,
  17: 7_498_000,
  18: 7_594_800,
  19: 7_684_400,
};
const ids = ["player-1", "player-2", "player-3", "player-4"].map(asPlayerId);
const me = ids[0]!;

describe("browser executive-owner victory plan", () => {
  it("wins explicitly at Q20 from ordinary career, fund and finale actions", () => {
    let state: GameState = createGame({
      gameId: "browser-plan",
      seed: SEED,
      playerIds: ids,
    });
    const send = (actor: PlayerId, command: WirePlayerCommand) => {
      const result = applyPlayerCommand(state, actor, command);
      if (!result.ok)
        throw new Error(
          `Q${state.currentQuarter} ${actor} ${command.type}: ${result.code}`,
        );
      assertGameState(result.state);
      state = result.state;
    };
    for (const id of ids)
      send(id, {
        type: "CHOOSE_OBJECTIVE",
        objectiveId:
          id === me
            ? "executive-owner"
            : state.players[id]!.offeredObjectiveIds[0]!,
      });
    send(me, { type: "SET_FOCUS", focus: "business" });
    let beforeFinale: GameState | undefined;
    for (let quarter = 1; quarter <= FINALE_QUARTER; quarter++) {
      expect(state.currentQuarter).toBe(quarter);
      send(ids[0]!, { type: "BEGIN_ROUND" });
      for (let turn = 0; turn < 4; turn++) {
        const actor = getActiveSpotlightPlayerId(state)!;
        if (actor !== me) {
          send(actor, { type: "PASS_SPOTLIGHT" });
          continue;
        }
        const offers = getCareerOffers(state, me);
        if (MAJOR_QUARTERS.includes(quarter)) {
          send(me, {
            type: "ACCEPT_CAREER_OFFER",
            offerId: offers.find((offer) => offer.name === "Major promotion")!
              .id,
          });
        } else if (quarter === EXECUTIVE_QUARTER) {
          send(me, {
            type: "ACCEPT_CAREER_OFFER",
            offerId: offers.find((offer) => offer.ownershipCostCents > 0)!.id,
          });
        } else if (FUND_BUYS[quarter]) {
          send(me, {
            type: "TRADE_PUBLIC_MARKETS",
            trades: [
              {
                instrumentId: "income-defensive-fund",
                buyCents: FUND_BUYS[quarter]!,
                sellCents: 0,
              },
            ],
          });
        } else if (quarter === FINALE_QUARTER) {
          beforeFinale = state;
          expect(
            projectPlayerGameState(state, me).self.financialDetails
              .objectiveEvaluation?.status,
          ).toBe("eligible");
          send(me, {
            type: "PURSUE_FINALE",
            action: {
              type: "ACCEPT_CAREER_OFFER",
              offerId: offers.find((offer) => offer.ownershipCostCents > 0)!.id,
            },
          });
        } else send(me, { type: "PASS_SPOTLIGHT" });
        if (state.phase === "finished") break;
      }
    }
    expect(state.result).toEqual({
      kind: "objective-victory",
      winnerPlayerId: me,
      completedQuarter: FINALE_QUARTER,
    });
    expect(state.finance.cashByPlayer[me]).toBe(
      beforeFinale!.finance.cashByPlayer[me]! - 10_200_000,
    );
    expect(state.lastSettledQuarter).toBe(FINALE_QUARTER - 1);
  });
});
