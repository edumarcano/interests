import { asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { createGame } from "../game/createGame";
import {
  applyPlayerCommand,
  type WirePlayerCommand,
} from "../game/playerCommand";
import { getActiveSpotlightPlayerId } from "../game/round";
import type { GameState } from "../model/gameState";

const players = ["one", "two", "three", "four"].map(asPlayerId);

function command(state: GameState, actor: PlayerId, input: WirePlayerCommand) {
  const result = applyPlayerCommand(state, actor, input);
  if (!result.ok) throw new Error(result.code);
  return result;
}

function enterOwnerSpotlight() {
  let state = createGame({
    gameId: "business-expansion",
    seed: "business-expansion",
    playerIds: players,
  });
  for (const actor of players) {
    const objectiveId = state.players[actor]!.offeredObjectiveIds[0];
    state = command(state, actor, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId,
    }).state;
  }
  state = command(state, players[0]!, { type: "BEGIN_ROUND" }).state;
  while (state.currentQuarter === 1) {
    const actor = getActiveSpotlightPlayerId(state)!;
    const asset = Object.values(state.finance.assetsById).find(
      (holding) =>
        holding.kind === "business" &&
        holding.ownershipByPlayerPpm[actor] === 1_000_000,
    );
    if (asset?.kind === "business") return { state, actor, asset };
    state = command(state, actor, { type: "PASS_SPOTLIGHT" }).state;
  }
  throw new Error("Expansion seed must have an opening company");
}

function nextQuarter(state: GameState) {
  const quarter = state.currentQuarter;
  while (state.currentQuarter === quarter) {
    const actor = getActiveSpotlightPlayerId(state)!;
    state = command(state, actor, { type: "PASS_SPOTLIGHT" }).state;
  }
  return state;
}

describe("company-funded expansion", () => {
  it("spends actual company reserves once and raises operating earnings from the next quarter", () => {
    const { state, actor, asset } = enterOwnerSpotlight();
    const investmentCents = 400_000;
    const baselineQ2 = nextQuarter(state);
    const expanded = command(state, actor, {
      type: "EXPAND_BUSINESS",
      assetId: asset.id,
      investmentCents,
    });
    expect(expanded.state.revision).toBe(state.revision + 1);
    expect(expanded.journalEntries[0]).toMatchObject({
      reason: "business-expansion",
      source: { kind: "business", assetId: asset.id },
      amountCents: investmentCents,
    });
    const expandedQ2 =
      expanded.state.currentQuarter === 2
        ? expanded.state
        : nextQuarter(expanded.state);
    expect(expandedQ2.finance.cashByPlayer).toEqual(
      baselineQ2.finance.cashByPlayer,
    );
    const baselineCompany = baselineQ2.finance.assetsById[
      asset.id
    ] as typeof asset;
    const expandedCompany = expandedQ2.finance.assetsById[
      asset.id
    ] as typeof asset;
    // $4,000 at the 5:1 ratio is $800/year, earned through revenue and so scaled by the quarter move.
    const gain = investmentCents / 5;
    const profitGain =
      expandedCompany.annualOperatingProfitCents -
      baselineCompany.annualOperatingProfitCents;
    expect(profitGain).toBeGreaterThan(gain * 0.9);
    expect(profitGain).toBeLessThan(gain * 1.1);
    expect(expandedCompany.annualRevenueCents).toBeGreaterThan(
      baselineCompany.annualRevenueCents,
    );
    expect(expandedCompany.cashCents).toBe(
      baselineCompany.cashCents - investmentCents,
    );
    expect(expandedCompany.operatingModel?.annualProfitAdjustmentCents).toBe(
      baselineCompany.operatingModel?.annualProfitAdjustmentCents,
    );
    expect(expandedQ2.finance.assetsById[asset.id]).not.toHaveProperty(
      "pendingAnnualProfitIncreaseCents",
    );
    const q1Profit =
      state.finance.quarterStartBasis.businessesById[asset.id]!
        .annualOperatingProfitCents;
    expect(
      expandedQ2.progress.byPlayer[actor]!.quarters[0]!
        .companyOperatingProfitById[asset.id],
    ).toBe(Math.round(q1Profit / 4));
    expect(
      expandedQ2.finance.quarterStartBasis.businessesById[asset.id]!
        .annualOperatingProfitCents,
    ).toBe(expandedCompany.annualOperatingProfitCents);
    const q3 = nextQuarter(
      command(expandedQ2, players[0]!, { type: "BEGIN_ROUND" }).state,
    );
    expect(
      q3.progress.byPlayer[actor]!.quarters[1]!.companyOperatingProfitById[
        asset.id
      ],
    ).toBe(Math.round(expandedCompany.annualOperatingProfitCents / 4));
  });

  it("rejects invalid or unfunded expansion without spending cash or advancing", () => {
    const { state, actor, asset } = enterOwnerSpotlight();
    for (const input of [
      {
        assetId: "constructor",
        investmentCents: 400_000,
        code: "UNKNOWN_ASSET",
      },
      { assetId: asset.id, investmentCents: 2, code: "INVALID_EXPANSION" },
      {
        assetId: asset.id,
        investmentCents:
          Math.max(1_000_000, Math.floor(asset.enterpriseValueCents / 4)) + 1,
        code: "EXPANSION_CAP_EXCEEDED",
      },
      {
        assetId: asset.id,
        investmentCents: asset.cashCents + 1,
        code: "INSUFFICIENT_FUNDS",
      },
      {
        assetId: asset.id,
        investmentCents: 40_000_000,
        code: "EXPANSION_CAP_EXCEEDED",
      },
    ]) {
      const { code, ...terms } = input;
      const result = applyPlayerCommand(state, actor, {
        type: "EXPAND_BUSINESS",
        ...terms,
      });
      expect(result).toEqual({ ok: false, state, code, journalEntries: [] });
      expect(result.state).toBe(state);
    }
  });

  it("uses the confirmed personal shortfall exactly once and adds it to ownership basis", () => {
    const { state, actor, asset } = enterOwnerSpotlight();
    const contribution = 400_000;
    const investmentCents = asset.cashCents + contribution;
    const expansion = {
      type: "EXPAND_BUSINESS",
      assetId: asset.id,
      investmentCents,
    } as const;
    const originalBasis = state.progress.byPlayer[actor]!.assetsById[asset.id]!;
    const rejected = applyPlayerCommand(state, actor, {
      ...expansion,
      ownerContributionCents: contribution + 1,
    });
    expect(rejected).toEqual({
      ok: false,
      code: "INVALID_EXPANSION",
      state,
      journalEntries: [],
    });
    const expanded = command(state, actor, {
      ...expansion,
      ownerContributionCents: contribution,
    });
    expect(expanded.journalEntries.slice(0, 2)).toMatchObject([
      {
        reason: "business-owner-expansion-contribution",
        source: { kind: "player", playerId: actor },
        destination: { kind: "business", assetId: asset.id },
        amountCents: contribution,
      },
      {
        reason: "business-expansion",
        source: { kind: "business", assetId: asset.id },
        amountCents: investmentCents,
      },
    ]);
    expect(expanded.state.finance.cashByPlayer[actor]).toBe(
      state.finance.cashByPlayer[actor]! - contribution,
    );
    expect(
      expanded.state.progress.byPlayer[actor]!.assetsById[asset.id],
    ).toMatchObject({
      ...originalBasis,
      costCents: originalBasis.costCents + contribution,
    });
    expect(expanded.state.finance.quarterStartBasis).toBe(
      state.finance.quarterStartBasis,
    );
    expect(expanded.state.finance.assetsById[asset.id]).toMatchObject({
      cashCents: 0,
      pendingAnnualProfitIncreaseCents: investmentCents / 5,
      annualOperatingProfitCents: asset.annualOperatingProfitCents,
    });
  });

  it("rolls back the company posting when the last spotlight cannot settle", () => {
    const { state, actor, asset } = enterOwnerSpotlight();
    let lastSpotlight = command(nextQuarter(state), players[0]!, {
      type: "BEGIN_ROUND",
    }).state;
    for (let index = 0; index < 3; index++) {
      lastSpotlight = command(
        lastSpotlight,
        getActiveSpotlightPlayerId(lastSpotlight)!,
        { type: "PASS_SPOTLIGHT" },
      ).state;
    }
    expect(getActiveSpotlightPlayerId(lastSpotlight)).toBe(actor);
    const exhausted = {
      ...lastSpotlight,
      counters: {
        ...lastSpotlight.counters,
        settlement: Number.MAX_SAFE_INTEGER,
      },
    };
    const company = exhausted.finance.assetsById[asset.id];
    if (company?.kind !== "business")
      throw new Error("Expected opening company");
    const investment = company.cashCents + 400_000;
    const result = applyPlayerCommand(exhausted, actor, {
      type: "EXPAND_BUSINESS",
      assetId: asset.id,
      investmentCents: investment,
      ownerContributionCents: investment - company.cashCents,
    });
    expect(result).toEqual({
      ok: false,
      state: exhausted,
      code: "SETTLEMENT_ID_EXHAUSTED",
      journalEntries: [],
    });
    expect(result.state).toBe(exhausted);
  });
});
