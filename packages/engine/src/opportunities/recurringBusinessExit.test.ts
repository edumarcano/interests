import { type AssetId, asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { cents } from "../finance/money";
import { createGame } from "../game/createGame";
import { applyPlayerCommand } from "../game/playerCommand";
import { projectPlayerGameState } from "../game/playerView";
import { getActiveSpotlightPlayerId } from "../game/round";
import { assertGameState } from "../invariants/assertGameState";
import type { BusinessAsset, GameState } from "../model/gameState";
import { measurePlayerObjectives } from "../objectives/measurements";
import { drawUint32 } from "../random/prng";
import {
  generateRecurringContent,
  recurringCandidateWeights,
} from "./recurring";
import {
  recurringBusinessExitQuote,
  seasonedSoleOwnedBusinesses,
} from "./recurringBusinessExit";

const ids = ["A", "B", "C", "D"].map(asPlayerId),
  seller = ids[3]!;
function act(
  state: GameState,
  actor: PlayerId,
  command: Parameters<typeof applyPlayerCommand>[2],
) {
  const result = applyPlayerCommand(state, actor, command);
  expect(result.ok, result.ok ? "" : result.code).toBe(true);
  if (!result.ok) throw new Error(result.code);
  assertGameState(result.state);
  return result;
}
let proofSeed = "";
function start(seed = proofSeed) {
  let state = createGame({
    gameId: "npc-buyer-proof",
    seed,
    playerIds: ids,
  });
  for (const id of ids)
    state = act(state, id, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId: state.players[id]!.offeredObjectiveIds[0],
    }).state;
  for (const id of ids)
    state = act(state, id, { type: "SET_FOCUS", focus: "business" }).state;
  return state;
}
function reachSellerSpotlight(seed: string) {
  let state = start(seed);
  while (
    state.currentQuarter < 2 ||
    getActiveSpotlightPlayerId(state) !== seller
  ) {
    state =
      state.round?.stage === "round-start"
        ? act(state, ids[0]!, { type: "BEGIN_ROUND" }).state
        : act(state, getActiveSpotlightPlayerId(state)!, {
            type: "PASS_SPOTLIGHT",
          }).state;
  }
  return state;
}
/** Ordinary Q2 draws are seeded; use the first seed whose seller is offered a matched buyer. */
for (let index = 0; index < 400 && !proofSeed; index++) {
  const candidate = `npc-buyer-proof-${index}`;
  if (
    reachSellerSpotlight(candidate).content.cardsByPlayer[seller]?.businessBuyer
  )
    proofSeed = candidate;
}
if (!proofSeed) throw new Error("Missing matched-buyer proof seed");
function ready() {
  const state = reachSellerSpotlight(proofSeed);
  expect(state.content.cardsByPlayer[seller]!.businessBuyer).toBeDefined();
  return state;
}
function command(state: GameState) {
  return {
    type: "SELL_RECURRING_BUSINESS" as const,
    opportunityId: state.content.cardsByPlayer[seller]!.id,
    quoteId: recurringBusinessExitQuote(state, seller)!.id,
  };
}
describe("ordinary matched recurring business exits", () => {
  it("offers no buyer before earned operations, then persists one bounded bid and exact private quote without rerolls", () => {
    const opening = start();
    expect(seasonedSoleOwnedBusinesses(opening, seller)).toEqual([]);
    expect(
      recurringCandidateWeights(opening, seller).some(
        (candidate) => candidate.template.action === "npc-business-exit",
      ),
    ).toBe(false);
    const state = ready(),
      card = state.content.cardsByPlayer[seller]!,
      buyer = card.businessBuyer!,
      quote = recurringBusinessExitQuote(state, seller)!;
    expect(state.currentQuarter).toBe(2);
    expect(quote.operatingEnterpriseBidCents).toBe(
      buyer.operatingEnterpriseBidCents,
    );
    expect(quote.operatingEnterpriseBidCents).toBeGreaterThanOrEqual(
      buyer.referenceEnterpriseValueCents * 0.975,
    );
    expect(quote.operatingEnterpriseBidCents).toBeLessThanOrEqual(
      buyer.referenceEnterpriseValueCents * 1.025,
    );
    const before = JSON.stringify(state);
    expect(recurringBusinessExitQuote(state, seller)).toEqual(quote);
    expect(recurringBusinessExitQuote(JSON.parse(before), seller)).toEqual(
      quote,
    );
    expect(JSON.stringify(state)).toBe(before);
    const refocused = act(state, seller, {
      type: "SET_FOCUS",
      focus: "general",
    }).state;
    expect(refocused.content.cardsByPlayer[seller]!.businessBuyer).toEqual(
      buyer,
    );
    expect(recurringBusinessExitQuote(refocused, seller)!.id).not.toBe(
      quote.id,
    );
    expect(quote.grossConsiderationCents).toBe(
      quote.operatingEnterpriseBidCents + quote.companyCashIncludedCents,
    );
    expect(
      quote.sellerNetCents +
        quote.saleFeeCents +
        quote.bankPayoffCents +
        quote.operatingArrearsPaidCents +
        quote.workArrearsPaidCents,
    ).toBe(quote.grossConsiderationCents);
    const corrupt = JSON.parse(before) as GameState;
    Object.assign(corrupt.content.cardsByPlayer[seller]!.businessBuyer!, {
      operatingEnterpriseBidCents: 1,
    });
    expect(() => assertGameState(corrupt)).toThrow();
  });
  it("lets the matched buyer target every seasoned sole-owned company, not only the lowest asset ID", () => {
    const state = ready();
    const [original] = seasonedSoleOwnedBusinesses(state, seller);
    if (!original) throw new Error("Expected a seasoned company");
    const largerId = "asset-90" as AssetId;
    expect(state.finance.assetsById[largerId]).toBeUndefined();
    const progress = state.progress.byPlayer[seller]!;
    // Synthetic second seasoned company; generation is pure, so the snapshot is not committed.
    const twoCompanies: GameState = {
      ...state,
      finance: {
        ...state.finance,
        assetsById: {
          ...state.finance.assetsById,
          [largerId]: {
            ...original,
            id: largerId,
            enterpriseValueCents: cents(original.enterpriseValueCents * 3),
          },
        },
      },
      progress: {
        byPlayer: {
          ...state.progress.byPlayer,
          [seller]: {
            ...progress,
            assetsById: {
              ...progress.assetsById,
              [largerId]: progress.assetsById[original.id]!,
            },
            quarters: progress.quarters.map((quarter) =>
              Object.hasOwn(quarter.companyOperatingProfitById, original.id)
                ? {
                    ...quarter,
                    companyOperatingProfitById: {
                      ...quarter.companyOperatingProfitById,
                      [largerId]:
                        quarter.companyOperatingProfitById[original.id]!,
                    },
                  }
                : quarter,
            ),
          },
        },
      },
      content: { ...state.content, generatedQuarter: state.currentQuarter - 1 },
    };
    expect(
      seasonedSoleOwnedBusinesses(twoCompanies, seller).map(
        (asset) => asset.id,
      ),
    ).toEqual([original.id, largerId]);
    const targeted = new Set<AssetId>();
    let random = state.content.random;
    for (let draw = 0; draw < 400 && targeted.size < 2; draw++) {
      random = drawUint32(random).nextState;
      const generated = generateRecurringContent({
        ...twoCompanies,
        content: { ...twoCompanies.content, random },
      });
      const buyer = generated.content.cardsByPlayer[seller]!.businessBuyer;
      if (!buyer) continue;
      expect(buyer.referenceEnterpriseValueCents).toBe(
        (twoCompanies.finance.assetsById[buyer.assetId] as BusinessAsset)
          .enterpriseValueCents,
      );
      targeted.add(buyer.assetId);
    }
    expect([...targeted].sort()).toEqual([original.id, largerId].sort());
  });
  it("closes an unchanged ordinary company's matched exit once with exact net proceeds, fee and bank payoff", () => {
    const state = ready(),
      quote = recurringBusinessExitQuote(state, seller)!,
      request = command(state),
      asset = state.finance.assetsById[
        quote.assetId as BusinessAsset["id"]
      ] as BusinessAsset;
    expect(state.lastSettledQuarter).toBeGreaterThanOrEqual(1);
    expect(asset.operatingModel!.quarters.length).toBeGreaterThan(0);
    const closed = act(state, seller, request);
    expect(closed.state.revision).toBe(state.revision + 1);
    expect(closed.state.finance.cashByPlayer[seller]).toBe(
      state.finance.cashByPlayer[seller]! + quote.sellerNetCents,
    );
    expect(closed.state.content.cardsByPlayer[seller]!.status).toBe(
      "completed",
    );
    expect(
      (closed.state.finance.assetsById[asset.id] as BusinessAsset).cashCents,
    ).toBe(quote.companyCashIncludedCents);
    expect(
      closed.journalEntries
        .filter((entry) => entry.reason === "business-sale-fee")
        .map((entry) => entry.amountCents),
    ).toEqual([quote.saleFeeCents]);
    expect(
      closed.journalEntries
        .filter((entry) => entry.reason === "business-bank-loan-payoff")
        .reduce((sum, entry) => sum + entry.amountCents, 0),
    ).toBe(quote.bankPayoffCents);
    expect(
      closed.state.progress.byPlayer[seller]!.disposalEvidence?.at(-1),
    ).toMatchObject({
      counterparty: { kind: "non-player" },
      soldQuarter: 2,
    });
    const originalBasis =
      state.progress.byPlayer[seller]!.assetsById[asset.id]!;
    const recorded = closed.state.progress.byPlayer[seller]!.disposalEvidence;
    expect(recorded).toHaveLength(1);
    expect(recorded?.[0]).toMatchObject({
      proceedsCents: quote.grossConsiderationCents,
      saleFeesCents: quote.saleFeeCents,
      companyClaimsPaidCents:
        quote.bankPayoffCents +
        quote.operatingArrearsPaidCents +
        quote.workArrearsPaidCents,
      acquisitionBasisCents: originalBasis.costCents,
      settledExposureThroughQuarter: 1,
    });
    expect(
      measurePlayerObjectives(closed.state, seller).creditedDealGainsCents,
    ).toBe(quote.sellerNetCents - originalBasis.costCents);
    expect(applyPlayerCommand(closed.state, seller, request)).toMatchObject({
      ok: false,
      state: closed.state,
      journalEntries: [],
    });
    const expired = act(state, seller, { type: "PASS_SPOTLIGHT" }).state;
    expect(applyPlayerCommand(expired, seller, request)).toMatchObject({
      ok: false,
      state: expired,
    });
  });
  it("keeps buyer identity and every financial quote field private from rivals in paired states and errors", () => {
    const state = ready(),
      rival = ids[0]!,
      other = projectPlayerGameState(state, rival),
      card = state.content.cardsByPlayer[seller]!,
      own = projectPlayerGameState(state, seller);
    expect(
      own.self.recurringOpportunity!.businessExitQuote!.sellerNetCents,
    ).toBeGreaterThan(0);
    expect(JSON.stringify(other)).not.toContain(card.businessBuyer!.buyerId);
    expect(JSON.stringify(other)).not.toContain(card.id);
    expect(other.self.recurringOpportunity!.businessExitQuote).toBeUndefined();
    const paired = {
      ...state,
      content: {
        ...state.content,
        cardsByPlayer: {
          ...state.content.cardsByPlayer,
          [seller]: {
            ...card,
            askingPriceCents: card.askingPriceCents + 100,
            businessBuyer: {
              ...card.businessBuyer!,
              operatingEnterpriseBidCents:
                card.businessBuyer!.operatingEnterpriseBidCents + 100,
            },
          },
        },
      },
    };
    assertGameState(paired);
    expect(projectPlayerGameState(paired, rival)).toEqual(other);
    const request = command(state);
    expect(applyPlayerCommand(state, rival, request)).toMatchObject({
      ok: false,
      code: "NOT_FOUND_OR_NOT_VISIBLE",
      state,
    });
    expect(applyPlayerCommand(paired, rival, request)).toMatchObject({
      ok: false,
      code: "NOT_FOUND_OR_NOT_VISIBLE",
      state: paired,
    });
  });
  it("rejects stale quotes and changed ownership without partial money or counters; cash changes affect only a fresh quote", () => {
    const state = ready(),
      request = command(state),
      quote = recurringBusinessExitQuote(state, seller)!,
      id = quote.assetId as BusinessAsset["id"],
      asset = state.finance.assetsById[id] as BusinessAsset;
    const refocused = act(state, seller, {
      type: "SET_FOCUS",
      focus: "property",
    }).state;
    expect(applyPlayerCommand(refocused, seller, request)).toMatchObject({
      ok: false,
      code: "INVALID_ACTION",
      state: refocused,
      journalEntries: [],
    });
    const cashChanged = {
      ...state,
      finance: {
        ...state.finance,
        assetsById: {
          ...state.finance.assetsById,
          [id]: { ...asset, cashCents: asset.cashCents + 100 },
        },
      },
    } as GameState;
    expect(applyPlayerCommand(cashChanged, seller, request)).toMatchObject({
      ok: false,
      code: "INVALID_ACTION",
      state: cashChanged,
      journalEntries: [],
    });
    expect(
      recurringBusinessExitQuote(cashChanged, seller)!
        .operatingEnterpriseBidCents,
    ).toBe(quote.operatingEnterpriseBidCents);
    expect(
      recurringBusinessExitQuote(cashChanged, seller)!.companyCashIncludedCents,
    ).toBe(quote.companyCashIncludedCents + 100);
    const changed = {
      ...state,
      finance: {
        ...state.finance,
        assetsById: {
          ...state.finance.assetsById,
          [id]: {
            ...asset,
            ownershipByPlayerPpm: { [seller]: 600_000, [ids[0]!]: 400_000 },
          },
        },
      },
    } as GameState;
    expect(applyPlayerCommand(changed, seller, request)).toMatchObject({
      ok: false,
      code: "INVALID_ACTION",
      state: changed,
      journalEntries: [],
    });
  });
});
