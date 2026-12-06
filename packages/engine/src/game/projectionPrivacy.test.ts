import { OBJECTIVE_IDS } from "@interests/rules";
import { type AssetId, asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { cents } from "../finance/money";
import type { SettlementOutcome } from "../finance/obligations";
import { settleQuarter } from "../finance/settlement";
import type { EconomyState, GameState } from "../model/gameState";
import {
  evaluateObjective,
  OBJECTIVE_CHECK_UNITS,
} from "../objectives/evaluate";
import { measurePlayerObjectives } from "../objectives/measurements";
import { applyAction } from "./actions";
import { createGame } from "./createGame";
import { projectEconomicConditions } from "./economicConditions";
import { projectPlayerGameState } from "./playerView";

const players = ["p1", "p2", "p3", "p4"].map(asPlayerId);

function settledGame(seed: string): { before: GameState; after: GameState } {
  let state = createGame({
    gameId: `receipt-${seed}`,
    seed,
    playerIds: players,
  });
  for (const playerId of state.playerOrder) {
    const objectiveId = state.players[playerId]!.offeredObjectiveIds[0];
    const chosen = applyAction(state, {
      type: "CHOOSE_OBJECTIVE",
      playerId,
      objectiveId,
    });
    if (!chosen.ok) throw new Error(chosen.code);
    state = chosen.state;
  }
  const settled = settleQuarter(state, { quarter: 1 });
  if (!settled.ok) throw new Error(settled.code);
  return { before: state, after: settled.state };
}

function outcomeOf(state: GameState): SettlementOutcome {
  const outcome = state.finance.lastSettlement;
  if (!outcome) throw new Error("Missing settlement outcome");
  return outcome;
}

function withOutcome(
  state: GameState,
  change: (outcome: SettlementOutcome) => SettlementOutcome,
): GameState {
  return {
    ...state,
    finance: {
      ...state.finance,
      lastSettlement: change(outcomeOf(state)),
    },
  };
}

function views(state: GameState) {
  return Object.fromEntries(
    state.playerOrder.map((id) => [
      id,
      JSON.stringify(projectPlayerGameState(state, id)),
    ]),
  ) as Record<PlayerId, string>;
}

const seeds = ["receipt-a", "receipt-b", "receipt-c", "receipt-d"];

describe("settlement receipt accounting", () => {
  for (const seed of seeds) {
    it(`reconciles every player's cash summary to the journal (${seed})`, () => {
      const { before, after } = settledGame(seed);
      const settled = settleQuarter(before, { quarter: 1 });
      if (!settled.ok) throw new Error(settled.code);
      const outcome = outcomeOf(after);
      for (const id of players) {
        const cash = outcome.cashSummaryByPlayer[id]!;
        expect(cash.openingCashCents).toBe(before.finance.cashByPlayer[id]);
        expect(cash.closingCashCents).toBe(after.finance.cashByPlayer[id]);
        expect(cash.closingCashCents - cash.openingCashCents).toBe(
          cash.netCashChangeCents,
        );
        expect(cash.netCashChangeCents).toBe(
          cash.workCompensationCents +
            cash.cashYieldCents +
            cash.publicMarketDividendsCents +
            cash.propertyDistributionsCents +
            cash.businessDistributionsCents +
            cash.loanInterestReceivedCents +
            cash.loanPrincipalReceivedCents -
            cash.livingExpensesPaidCents -
            cash.debtServicePaidCents,
        );
        let journalNet = 0;
        for (const entry of settled.journalEntries) {
          if (
            entry.destination.kind === "player" &&
            entry.destination.playerId === id
          )
            journalNet += entry.amountCents;
          if (entry.source.kind === "player" && entry.source.playerId === id)
            journalNet -= entry.amountCents;
        }
        expect(journalNet).toBe(cash.netCashChangeCents);
        const living = outcome.livingByPlayer[id]!;
        expect(cash.livingExpensesPaidCents).toBe(
          living.currentPaidCents + living.arrearsPaidCents,
        );
        expect(cash.endingLivingArrearsCents).toBe(living.closingArrearsCents);
        const paid = outcome.loanPayments
          .filter((p) => p.borrowerPlayerId === id)
          .reduce((sum, p) => sum + p.paidCents, 0);
        expect(cash.debtServicePaidCents).toBe(paid);
        const lines = outcome.marketRevaluationByPlayer[id]!;
        expect(lines.reduce((sum, l) => sum + l.dividendCents, 0)).toBe(
          cash.publicMarketDividendsCents,
        );
        for (const line of lines) {
          expect(line.closingValueCents).toBe(
            after.finance.publicMarketsByPlayer[id]![line.instrumentId],
          );
          expect(line.returnBps).toBe(
            after.economy.lastMarketUpdate!.returnBpsByInstrument[
              line.instrumentId
            ],
          );
        }
      }
      for (const row of outcome.propertySettlements) {
        const asset = after.finance.assetsById[row.assetId];
        if (asset?.kind !== "property") throw new Error("Expected property");
        expect(row.endingValueCents).toBe(asset.marketValueCents);
        expect(
          Object.values(row.distributionsByPlayer).reduce((a, b) => a + b, 0),
        ).toBeLessThanOrEqual(row.collectedRentCents);
      }
      expect(after.economy.lastBaseRateChangeBps).toBe(
        after.economy.baseRateBps - before.economy.baseRateBps,
      );
    });
  }
});

describe("objective check units", () => {
  it("labels every check of all eight objectives with a consistent unit", () => {
    const { after } = settledGame("receipt-units");
    expect(OBJECTIVE_IDS).toHaveLength(8);
    for (const objectiveId of OBJECTIVE_IDS) {
      const evaluation = evaluateObjective(
        measurePlayerObjectives(after, players[0]!),
        objectiveId,
      );
      expect(evaluation.checks.length).toBeGreaterThan(0);
      for (const check of evaluation.checks) {
        expect(["cents", "bps", "count", "boolean"]).toContain(check.unit);
        expect(check.unit).toBe(OBJECTIVE_CHECK_UNITS[check.id]);
        if (check.comparison === "required") expect(check.unit).toBe("boolean");
        if (check.comparison === "maximum") expect(check.unit).toBe("bps");
      }
    }
  });
});

describe("recipient-scoped receipt privacy", () => {
  it("keeps rival cash, market, property and business settlement facts out of other recipients' views", () => {
    const { after } = settledGame("receipt-privacy");
    const baseline = views(after);
    for (const rival of players) {
      const changed = withOutcome(after, (outcome) => ({
        ...outcome,
        cashSummaryByPlayer: {
          ...outcome.cashSummaryByPlayer,
          [rival]: {
            ...outcome.cashSummaryByPlayer[rival]!,
            openingCashCents:
              outcome.cashSummaryByPlayer[rival]!.openingCashCents + 777,
            workCompensationCents:
              outcome.cashSummaryByPlayer[rival]!.workCompensationCents + 777,
          },
        },
        marketRevaluationByPlayer: {
          ...outcome.marketRevaluationByPlayer,
          [rival]: outcome.marketRevaluationByPlayer[rival]!.map((line) => ({
            ...line,
            openingValueCents: line.openingValueCents + 5,
          })),
        },
        propertySettlements: outcome.propertySettlements.map((row) =>
          (after.finance.assetsById[row.assetId]?.ownershipByPlayerPpm[rival] ??
            0) > 0
            ? {
                ...row,
                collectedRentCents: cents(row.collectedRentCents + 9),
                distributionsByPlayer: { [rival]: cents(123_456) },
              }
            : row,
        ),
        businesses: outcome.businesses.map((b) =>
          (after.finance.assetsById[b.assetId]?.ownershipByPlayerPpm[rival] ??
            0) > 0
            ? { ...b, distributionsByPlayer: { [rival]: cents(654_321) } }
            : b,
        ),
      }));
      const next = views(changed);
      for (const recipient of players) {
        if (recipient === rival) continue;
        const owns = (outcome: SettlementOutcome) =>
          outcome.propertySettlements.some(
            (row) =>
              (after.finance.assetsById[row.assetId]?.ownershipByPlayerPpm[
                recipient
              ] ?? 0) > 0 &&
              (after.finance.assetsById[row.assetId]?.ownershipByPlayerPpm[
                rival
              ] ?? 0) > 0,
          );
        if (owns(outcomeOf(after))) continue;
        expect(next[recipient]).toBe(baseline[recipient]);
      }
    }
  });

  it("projects only the recipient's own receipt lines", () => {
    const { before, after } = settledGame("receipt-own");
    for (const id of players) {
      const receipt = projectPlayerGameState(after, id).self.lastSettlement;
      expect(receipt?.cashSummary.openingCashCents).toBe(
        before.finance.cashByPlayer[id],
      );
      for (const row of receipt?.propertySettlements ?? [])
        expect(
          after.finance.assetsById[row.assetId as AssetId]
            ?.ownershipByPlayerPpm[id],
        ).toBeGreaterThan(0);
      for (const row of receipt?.businessSettlements ?? [])
        expect(
          (after.finance.assetsById[row.assetId as AssetId]
            ?.ownershipByPlayerPpm[id] ?? 0) > 0 ||
            row.yourWorkPayCents + row.yourWorkUnpaidCents > 0,
        ).toBe(true);
    }
  });
});

describe("hidden regime privacy", () => {
  it("never projects the hidden regime and ignores regimeUsed completely", () => {
    const { after } = settledGame("receipt-regime");
    const baseline = views(after);
    for (const regimeUsed of [
      "recession",
      "overheating",
      "recovery",
      "slowdown",
    ] as const) {
      const changed: GameState = {
        ...after,
        economy: {
          ...after.economy,
          lastMarketUpdate: { ...after.economy.lastMarketUpdate!, regimeUsed },
        },
      };
      expect(views(changed)).toEqual(baseline);
    }
    for (const json of Object.values(baseline)) {
      expect(json).not.toContain("regimeUsed");
      expect(json).not.toContain("currentRegime");
    }
  });

  it("shares one public activity bucket between expansion and recovery and exposes only allowlisted indicators", () => {
    const { after } = settledGame("receipt-bucket");
    const conditionsFor = (currentRegime: EconomyState["currentRegime"]) =>
      projectEconomicConditions({
        ...after,
        economy: { ...after.economy, currentRegime },
      });
    expect(conditionsFor("expansion").economicActivity).toBe(
      conditionsFor("recovery").economicActivity,
    );
    expect(
      new Set(
        (
          [
            "expansion",
            "overheating",
            "slowdown",
            "recession",
            "recovery",
          ] as const
        ).map((regime) => conditionsFor(regime).economicActivity),
      ),
    ).toEqual(new Set(["strong", "steady", "soft", "weak"]));
    expect(Object.keys(conditionsFor("expansion")).sort()).toEqual([
      "annualInflationBps",
      "baseRateBps",
      "baseRateChangeBps",
      "creditEnvironment",
      "economicActivity",
      "lastMarketReturnsBps",
    ]);
  });

  it("is zero before settlement and carries returns after it", () => {
    const { before, after } = settledGame("receipt-q1");
    expect(projectEconomicConditions(before)).toMatchObject({
      baseRateChangeBps: 0,
      lastMarketReturnsBps: null,
    });
    expect(projectEconomicConditions(after).lastMarketReturnsBps).toEqual(
      after.economy.lastMarketUpdate!.returnBpsByInstrument,
    );
  });
});
