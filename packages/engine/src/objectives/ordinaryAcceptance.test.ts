import { asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { GOLDEN_REPLAYS_JSON } from "../../test/goldenReplays";
import { createGame } from "../game/createGame";
import {
  applyPlayerCommand,
  type WirePlayerCommand,
} from "../game/playerCommand";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";

interface GoldenReplay {
  readonly gameId: string;
  readonly seed: string;
  readonly playerIds: readonly string[];
  readonly winQuarter: number;
  readonly winnerObjectiveId: string;
  readonly commands: readonly {
    readonly actor: string;
    readonly quarter: number;
    readonly command: WirePlayerCommand;
  }[];
}

const replays = JSON.parse(GOLDEN_REPLAYS_JSON) as readonly GoldenReplay[];

function replay(golden: GoldenReplay) {
  const playerIds = golden.playerIds.map(asPlayerId);
  let state = createGame({
    gameId: golden.gameId,
    seed: golden.seed,
    playerIds,
  });
  let beforeFinale: GameState | undefined;
  golden.commands.forEach((entry, index) => {
    expect(state.currentQuarter).toBe(entry.quarter);
    const last = index === golden.commands.length - 1;
    if (last) beforeFinale = state;
    const result = applyPlayerCommand(
      state,
      asPlayerId(entry.actor),
      entry.command,
    );
    if (!result.ok)
      throw new Error(
        `Q${entry.quarter} ${entry.actor} ${JSON.stringify(entry.command)}: ${result.code}`,
      );
    assertGameState(result.state);
    // Only the recorded winning command may end the match.
    if (!last) expect(result.state.result).toBeNull();
    state = result.state;
  });
  return { state, beforeFinale: beforeFinale!, playerIds };
}

describe("ordinary golden replays", () => {
  it.each(replays.map((golden) => [golden.gameId, golden] as const))(
    "%s replays byte-for-byte to its explicit objective victory",
    (_, golden) => {
      const first = replay(golden);
      const second = replay(golden);
      expect(JSON.stringify(first.state)).toBe(JSON.stringify(second.state));
      expect(first.state.phase).toBe("finished");
      const last = golden.commands.at(-1)!;
      expect(last.command.type).toBe("PURSUE_FINALE");
      expect(first.state.result).toEqual({
        kind: "objective-victory",
        winnerPlayerId: asPlayerId(last.actor),
        completedQuarter: golden.winQuarter,
      });
      expect(
        first.state.players[asPlayerId(last.actor)]!.selectedObjectiveId,
      ).toBe(golden.winnerObjectiveId);
      const restored = JSON.parse(JSON.stringify(first.state)) as GameState;
      assertGameState(restored);
      expect(restored).toEqual(first.state);
    },
  );

  it.each(replays.map((golden) => [golden.gameId, golden] as const))(
    "%s rejects a forged, off-turn or already-finished finale without mutation",
    (_, golden) => {
      const { state, beforeFinale, playerIds } = replay(golden);
      const last = golden.commands.at(-1)!;
      const winner = asPlayerId(last.actor);
      const attempt = (
        target: GameState,
        actor: PlayerId,
        command: WirePlayerCommand,
      ) => {
        const outcome = applyPlayerCommand(target, actor, command);
        expect(outcome.ok).toBe(false);
        expect(outcome.state).toBe(target);
        expect(outcome.journalEntries).toEqual([]);
        return outcome;
      };
      attempt(
        beforeFinale,
        playerIds.find((id) => id !== winner)!,
        last.command,
      );
      expect(
        attempt(beforeFinale, winner, {
          ...last.command,
          winnerPlayerId: winner,
        } as unknown as WirePlayerCommand),
      ).toMatchObject({ code: "INVALID_ACTION" });
      attempt(state, winner, last.command);
    },
  );
});
