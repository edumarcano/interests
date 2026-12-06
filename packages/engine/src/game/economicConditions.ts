import {
  COMPLETION_ECONOMY_TARGETS,
  type EconomicRegimeId,
} from "@interests/rules";
import type { MatchEconomicConditionsView } from "@interests/shared";
import type { GameState } from "../model/gameState";

/**
 * Public activity buckets (GAME_DESIGN 7.1). Several hidden regimes share a
 * bucket (expansion and recovery are both "steady") so the readout is never a
 * one-to-one regime name.
 */
const PUBLIC_ACTIVITY: Readonly<
  Record<EconomicRegimeId, MatchEconomicConditionsView["economicActivity"]>
> = Object.freeze({
  expansion: "steady",
  recovery: "steady",
  overheating: "strong",
  slowdown: "soft",
  recession: "weak",
});

/** Allowlisted public indicators only; never currentRegime or regimeUsed. */
export function projectEconomicConditions(
  state: GameState,
): MatchEconomicConditionsView {
  const targets = COMPLETION_ECONOMY_TARGETS[state.economy.currentRegime];
  const update = state.economy.lastMarketUpdate;
  return {
    baseRateBps: state.economy.baseRateBps,
    baseRateChangeBps: state.economy.lastBaseRateChangeBps,
    annualInflationBps: targets.annualInflationBps,
    creditEnvironment: targets.credit,
    economicActivity: PUBLIC_ACTIVITY[state.economy.currentRegime],
    lastMarketReturnsBps: update ? { ...update.returnBpsByInstrument } : null,
  };
}
