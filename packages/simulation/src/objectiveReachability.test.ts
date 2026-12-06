import type { ObjectiveId } from "@interests/rules";
import { describe, expect, it } from "vitest";
import { emptyObjectiveCounts } from "./objectiveSelection";
import { runActivePolicyGame } from "./policyRunner";
import { createSimulationSeed } from "./seed";

/**
 * Policy-driven reachability: the active policy, using only recipient projections and the
 * public rules, reaches each objective's explicit finale in an ordinary Standard V1 match.
 * Each witness is a (seed prefix, game index) pair, not a scripted turn list.
 */
const PREFIX = "m8-reach";
const WITNESSES: readonly (readonly [ObjectiveId, number])[] = [
  ["founder", 5],
  ["property-magnate", 6],
  ["independent", 0],
  ["capital-allocator", 2],
  ["financier", 0],
  ["deal-maker", 5],
  ["executive-owner", 1],
  ["wealth-architect", 5],
];

describe("active policy objective reachability", () => {
  it.each(WITNESSES)(
    "%s reaches an ordinary explicit victory",
    (objectiveId, index) => {
      const result = runActivePolicyGame({
        seed: createSimulationSeed(PREFIX, index),
        gameId: `${PREFIX}-game-${String(index).padStart(6, "0")}`,
        gameIndex: index,
        objectiveMode: "target-objective",
        targetObjectiveId: objectiveId,
        counts: emptyObjectiveCounts(),
      });
      expect(result.outcome).toBe("ordinary-win");
      expect(result.winnerObjectiveId).toBe(objectiveId);
      expect(result.winQuarter).toBeGreaterThanOrEqual(12);
      expect(result.winQuarter).toBeLessThanOrEqual(28);
      expect(
        Object.keys(result.rejections).every(
          (code) => code === "FINALE_INELIGIBLE",
        ),
      ).toBe(true);
    },
    120_000,
  );
});
