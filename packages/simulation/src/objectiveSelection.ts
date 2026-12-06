import {
  isObjectiveId,
  OBJECTIVE_IDS,
  type ObjectiveId,
} from "@interests/rules";

import type { ObjectiveAssignmentMode } from "./policyTypes";

export function emptyObjectiveCounts(): Record<ObjectiveId, number> {
  const counts = {} as Record<ObjectiveId, number>;
  for (const objectiveId of OBJECTIVE_IDS) counts[objectiveId] = 0;
  return counts;
}

/**
 * Picks one offered objective.
 * `offered` balances batch seat counts.
 * `target-objective` selects the requested or rotating target when this seat was offered it.
 */
export function chooseOfferedObjective(
  offered: readonly string[],
  counts: Readonly<Record<ObjectiveId, number>>,
  mode: ObjectiveAssignmentMode,
  gameIndex: number,
  targetObjectiveId?: ObjectiveId,
): ObjectiveId {
  const choices = offered.filter(isObjectiveId);
  const first = choices[0];
  if (first === undefined) {
    throw new Error("Objective selection found no offered objective");
  }
  const target =
    mode === "target-objective"
      ? (targetObjectiveId ?? OBJECTIVE_IDS[gameIndex % OBJECTIVE_IDS.length])
      : undefined;
  if (target !== undefined && choices.includes(target)) return target;
  return (
    choices.slice().sort((left, right) => {
      const coverage = counts[left] - counts[right];
      if (coverage !== 0) return coverage;
      return OBJECTIVE_IDS.indexOf(left) - OBJECTIVE_IDS.indexOf(right);
    })[0] ?? first
  );
}
