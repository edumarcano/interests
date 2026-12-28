import {
  type DeedCondition,
  ECONOMY_MAX_DURATION_ROUNDS,
  ECONOMY_MIN_DURATION_ROUNDS,
  ECONOMY_STATES,
  type EconomyState,
} from "@interests/v2-rules";

export interface RngStep<T> {
  readonly state: number;
  readonly value: T;
}

/**
 * Normalize any numeric seed into an unsigned 32-bit safe integer.
 */
export function normalizeSeed(seed: number): number {
  return seed >>> 0 || 1;
}

/**
 * Pure Mulberry32 step. Returns the next 32-bit state and a float in [0, 1).
 */
export function nextRandomFloat(rngState: number): RngStep<number> {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  return { state: nextState, value };
}

/**
 * Deterministic integer in [minInclusive, maxInclusive].
 */
export function nextRandomInt(
  rngState: number,
  minInclusive: number,
  maxInclusive: number,
): RngStep<number> {
  const span = maxInclusive - minInclusive + 1;
  const step = nextRandomFloat(rngState);
  return {
    state: step.state,
    value: minInclusive + Math.floor(step.value * span),
  };
}

/**
 * Roll hidden asset condition: 25% Hidden Gem, 50% Standard, 25% Flawed.
 */
export function rollDeedCondition(rngState: number): RngStep<DeedCondition> {
  const step = nextRandomInt(rngState, 1, 4);
  if (step.value === 1) return { state: step.state, value: "GEM" };
  if (step.value === 4) return { state: step.state, value: "FLAWED" };
  return { state: step.state, value: "STANDARD" };
}

/**
 * Deterministic Fisher-Yates shuffle returning a new array and updated RNG state.
 */
export function shuffleArray<T>(
  rngState: number,
  items: readonly T[],
): RngStep<T[]> {
  const copy = [...items];
  let state = rngState;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const step = nextRandomInt(state, 0, i);
    state = step.state;
    const j = step.value;
    const temp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = temp;
  }
  return { state, value: copy };
}

/**
 * Generate an economy schedule of length `maxRounds`:
 * - Round 1 always starts in STEADY.
 * - Each regime lasts 2 to 3 rounds.
 * - Transitions always pick a different economy state.
 */
export function generateEconomySchedule(
  rngState: number,
  maxRounds: number,
): RngStep<EconomyState[]> {
  const schedule: EconomyState[] = [];
  let state = rngState;
  let current: EconomyState = "STEADY";

  while (schedule.length < maxRounds) {
    const durationStep = nextRandomInt(
      state,
      ECONOMY_MIN_DURATION_ROUNDS,
      ECONOMY_MAX_DURATION_ROUNDS,
    );
    state = durationStep.state;
    for (
      let i = 0;
      i < durationStep.value && schedule.length < maxRounds;
      i += 1
    ) {
      schedule.push(current);
    }

    const candidates = ECONOMY_STATES.filter(
      (candidate) => candidate !== current,
    );
    const nextStep = nextRandomInt(state, 0, candidates.length - 1);
    state = nextStep.state;
    current = candidates[nextStep.value] as EconomyState;
  }

  return { state, value: schedule };
}
