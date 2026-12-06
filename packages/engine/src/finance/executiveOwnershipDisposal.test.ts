import { asPlayerId, type PlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import { getCareerOffers } from "../game/career";
import { createGame } from "../game/createGame";
import {
  applyPlayerCommand,
  type WirePlayerCommand,
} from "../game/playerCommand";
import { getActiveSpotlightPlayerId } from "../game/round";
import { assertGameState } from "../invariants/assertGameState";
import type { BusinessAsset, GameState } from "../model/gameState";
import {
  authorRecurringBusinessBuyer,
  recurringBusinessExitQuote,
  sellRecurringBusiness,
} from "../opportunities/recurringBusinessExit";
import { cents } from "./money";
import { ownershipPpm } from "./ownership";
import { recordBusinessPurchaseBasis } from "./progress";

const seats = ["a", "b", "c", "d"].map(asPlayerId);

function send(state: GameState, actor: PlayerId, command: WirePlayerCommand) {
  const result = applyPlayerCommand(state, actor, command);
  if (
    !result.ok &&
    (result.code === "CAPITAL_ALREADY_CONFIRMED" ||
      result.code === "PROPERTY_ALREADY_CONFIRMED")
  )
    return { ok: true as const, state, journalEntries: [] as const };
  if (!result.ok) throw new Error(`${command.type}: ${result.code}`);
  assertGameState(result.state);
  return result;
}

function advanceTo(state: GameState, actor: PlayerId, quarter: number) {
  while (
    state.currentQuarter < quarter ||
    getActiveSpotlightPlayerId(state) !== actor
  ) {
    const active = getActiveSpotlightPlayerId(state);
    state = active
      ? send(state, active, { type: "PASS_SPOTLIGHT" }).state
      : send(state, seats[0]!, { type: "BEGIN_ROUND" }).state;
  }
  return state;
}

function expectReleasedPosition(state: GameState, actor: PlayerId) {
  const labor = state.progress.byPlayer[actor]!.labor;
  expect(labor).toStrictEqual({ kind: "employment", role: "executive" });
  expect(Object.hasOwn(labor, "ownershipPositionAssetId")).toBe(false);
}

/** Ordinary executive purchase; only the purchaser's opening liquidity is synthetic. */
function executivePosition() {
  for (let seed = 0; seed < 100; seed++) {
    let state = createGame({
      gameId: "career",
      seed: `career-${seed}`,
      playerIds: seats,
    });
    const actor = seats.find(
      (id) => state.players[id]!.profileId === "high-income-professional",
    );
    if (!actor) continue;
    for (const id of seats)
      state = send(state, id, {
        type: "CHOOSE_OBJECTIVE",
        objectiveId: state.players[id]!.offeredObjectiveIds[0],
      }).state;
    state = advanceTo(
      send(state, seats[0]!, { type: "BEGIN_ROUND" }).state,
      actor,
      1,
    );
    state = {
      ...state,
      finance: {
        ...state.finance,
        cashByPlayer: {
          ...state.finance.cashByPlayer,
          [actor]: cents(20_000_000),
        },
      },
    };
    const offer = getCareerOffers(state, actor).find(
      (candidate) => candidate.ownershipCostCents > 0 && candidate.affordable,
    );
    if (!offer) continue;
    const purchasedQuarter = state.currentQuarter;
    state = send(state, actor, {
      type: "ACCEPT_CAREER_OFFER",
      offerId: offer.id,
    }).state;
    const labor = state.progress.byPlayer[actor]!.labor;
    if (labor.kind !== "employment" || !labor.ownershipPositionAssetId)
      throw new Error("Missing executive ownership position");
    const assetId = labor.ownershipPositionAssetId;
    state = advanceTo(state, actor, purchasedQuarter + 1);
    const buyer = seats.find(
      (id) => id !== actor && state.finance.cashByPlayer[id]! >= 1_020_000,
    );
    if (!buyer) continue;
    return { state, actor, buyer, assetId };
  }
  throw new Error("Missing executive ownership fixture");
}

function binding(state: GameState) {
  const tx = state.activeTransaction;
  if (tx?.kind !== "business-capital")
    throw new Error("Expected capital proposal");
  return { transactionId: tx.id, expectedTermsRevision: tx.termsRevision };
}

function sellStake(
  state: GameState,
  actor: PlayerId,
  buyer: PlayerId,
  assetId: BusinessAsset["id"],
  ownershipPpm: number,
) {
  let current = send(state, actor, {
    type: "OPEN_BUSINESS_CAPITAL",
    assetId,
    terms: {
      kind: "secondary-stake-sale",
      sellerPlayerId: actor,
      buyerPlayerId: buyer,
      ownershipPpm,
      priceCents: 500_000,
    },
  }).state;
  const terms = binding(current);
  for (const participant of [buyer, actor])
    current = send(current, participant, {
      type: "CONFIRM_TRANSACTION",
      ...terms,
    }).state;
  return send(current, actor, { type: "CLOSE_TRANSACTION", ...terms });
}

function sellerFeeCents(
  journalEntries: ReturnType<typeof send>["journalEntries"],
) {
  return journalEntries
    .filter((entry) => entry.reason === "business-stake-sale-fee")
    .reduce((sum, entry) => sum + entry.amountCents, 0);
}

/** Ordinary executive purchase, seasoned for two quarters, with an authored matched-buyer card. */
function executiveBeforeExit() {
  const { state: seasoned, actor, assetId } = executivePosition();
  let state = advanceTo(seasoned, actor, seasoned.currentQuarter + 1);
  const opportunityId = state.content.cardsByPlayer[actor]!.id;
  const businessBuyer = authorRecurringBusinessBuyer(
    state,
    actor,
    opportunityId,
    0,
    0,
  );
  expect(businessBuyer.assetId).toBe(assetId);
  state = {
    ...state,
    content: {
      ...state.content,
      cardsByPlayer: {
        ...state.content.cardsByPlayer,
        [actor]: {
          ...state.content.cardsByPlayer[actor]!,
          businessBuyer,
          templateId: "independent-business-buyer",
          category: "business",
          status: "available",
          askingPriceCents: cents(businessBuyer.operatingEnterpriseBidCents),
          investigationFeeCents: cents(0),
          investigated: false,
          facts: null,
        },
      },
    },
  };
  assertGameState(state);
  const quote = recurringBusinessExitQuote(state, actor);
  if (!quote) throw new Error("Expected a matched exit quote");
  return {
    state,
    winner: actor,
    assetId,
    opportunityId,
    quoteId: quote.id,
    action: {
      type: "SELL_RECURRING_BUSINESS" as const,
      opportunityId,
      quoteId: quote.id,
    },
  };
}
describe("disposing of a whole executive ownership position", () => {
  it("releases the position after a one-step 100% secondary stake sale and books the realized gain", () => {
    const { state, actor, buyer, assetId } = executivePosition();
    const basis = state.progress.byPlayer[actor]!.assetsById[assetId]!;
    const sold = sellStake(state, actor, buyer, assetId, 1_000_000);
    expect(
      sold.state.finance.assetsById[assetId]!.ownershipByPlayerPpm,
    ).toEqual({ [buyer]: 1_000_000 });
    expect(
      sold.state.progress.byPlayer[actor]!.assetsById[assetId],
    ).toBeUndefined();
    expectReleasedPosition(sold.state, actor);
    expect(
      sold.state.progress.byPlayer[actor]!.disposalEvidence?.at(-1),
    ).toMatchObject({
      proceedsCents: 500_000,
      saleFeesCents: sellerFeeCents(sold.journalEntries),
      acquisitionBasisCents: basis.costCents,
    });
  });

  it("keeps the position through a partial sale and releases it when the remaining stake is sold", () => {
    const { state, actor, buyer, assetId } = executivePosition();
    const basis = state.progress.byPlayer[actor]!.assetsById[assetId]!;
    const half = sellStake(state, actor, buyer, assetId, 500_000);
    expect(half.state.progress.byPlayer[actor]!.labor).toStrictEqual({
      kind: "employment",
      role: "executive",
      ownershipPositionAssetId: assetId,
    });
    const next = advanceTo(half.state, actor, half.state.currentQuarter + 1);
    const rest = sellStake(next, actor, buyer, assetId, 500_000);
    expect(
      rest.state.finance.assetsById[assetId]!.ownershipByPlayerPpm,
    ).toEqual({ [buyer]: 1_000_000 });
    expectReleasedPosition(rest.state, actor);
    const records = rest.state.progress.byPlayer[actor]!.disposalEvidence ?? [];
    expect(
      records.reduce(
        (sum, record) =>
          sum +
          record.proceedsCents -
          record.saleFeesCents -
          record.acquisitionBasisCents,
        0,
      ),
    ).toBe(
      1_000_000 -
        sellerFeeCents(half.journalEntries) -
        sellerFeeCents(rest.journalEntries) -
        basis.costCents,
    );
  });

  it("releases the position when a sealed auction for the whole stake closes on the winning bid", () => {
    const { state, actor, buyer, assetId } = executivePosition();
    const basis = state.progress.byPlayer[actor]!.assetsById[assetId]!;
    let current = send(state, actor, {
      type: "OPEN_BUSINESS_AUCTION",
      assetId,
      ownershipPpm: 1_000_000,
      minimumBidCents: 400_000,
    }).state;
    const tx = current.activeTransaction;
    if (tx?.kind !== "business-auction")
      throw new Error("Expected sealed auction");
    let closed: ReturnType<typeof send> | undefined;
    for (const bidder of tx.eligiblePlayerIds) {
      closed = send(current, bidder, {
        type: "RESPOND_BUSINESS_AUCTION",
        transactionId: tx.id,
        bidCents: bidder === buyer ? 500_000 : null,
      });
      current = closed.state;
    }
    expect(current.activeTransaction).toBeNull();
    expect(current.finance.assetsById[assetId]!.ownershipByPlayerPpm).toEqual({
      [buyer]: 1_000_000,
    });
    expectReleasedPosition(current, actor);
    const auctionRecord =
      current.progress.byPlayer[actor]!.disposalEvidence?.at(-1);
    expect(auctionRecord?.proceedsCents).toBe(500_000);
    expect(auctionRecord?.saleFeesCents).toBe(
      sellerFeeCents(closed!.journalEntries),
    );
    expect(auctionRecord?.acquisitionBasisCents).toBe(basis.costCents);
  });

  it("releases the position after an ordinary matched recurring business exit", () => {
    const { state, winner, action, assetId } = executiveBeforeExit();
    const sold = send(state, winner, action).state;
    expect(sold.phase).toBe("ready-for-first-round");
    expect(
      (sold.finance.assetsById[assetId] as BusinessAsset).npcSale,
    ).toBeDefined();
    expectReleasedPosition(sold, winner);
  });

  it("releases the position when the matched exit closes through an owning finalizer", () => {
    const { state, winner, assetId, opportunityId, quoteId } =
      executiveBeforeExit();
    let observed: GameState | undefined;
    const finished = sellRecurringBusiness(
      state,
      winner,
      opportunityId,
      quoteId,
      ({ draft }) => {
        observed = draft;
        return { ok: true, state: draft, journalEntries: [] };
      },
    );
    expect(finished.ok).toBe(true);
    expect(observed).toBeDefined();
    expect(
      (observed!.finance.assetsById[assetId] as BusinessAsset).npcSale,
    ).toBeDefined();
    expectReleasedPosition(observed!, winner);
  });
  it("releases the position when a whole company basis transfers through a negotiated cash purchase", () => {
    const { state, actor, buyer, assetId } = executivePosition();
    const asset = state.finance.assetsById[assetId] as BusinessAsset;
    const progress = recordBusinessPurchaseBasis(
      state.progress,
      actor,
      buyer,
      { ...asset, ownershipByPlayerPpm: { [buyer]: ownershipPpm(1_000_000) } },
      cents(500_000),
      state.currentQuarter,
    );
    expect(progress.byPlayer[actor]!.labor).toStrictEqual({
      kind: "employment",
      role: "executive",
    });
    expect(progress.byPlayer[buyer]!.labor).toEqual(
      state.progress.byPlayer[buyer]!.labor,
    );
  });
});
