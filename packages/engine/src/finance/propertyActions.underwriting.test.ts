import { asPlayerId } from "@interests/shared";
import { describe, expect, it, vi } from "vitest";
import { createGame } from "../game/createGame";
import { applyPlayerCommand } from "../game/playerCommand";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";
import { cents } from "./money";
import { propertyOffers } from "./propertyActions";

const { ODD_CENT_VALUE } = vi.hoisted(() => ({ ODD_CENT_VALUE: 10_000_001 }));

vi.mock("@interests/rules", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@interests/rules")>();
  const [first, ...rest] = actual.PROPERTY_CATALOGUE;
  return {
    ...actual,
    PROPERTY_CATALOGUE: Object.freeze([
      Object.freeze({
        ...first!,
        marketValueCents: ODD_CENT_VALUE,
        scheduledQuarterlyRentCents: 600_000,
      }),
      ...rest,
    ]),
  };
});

const ids = ["A", "B", "C", "D"].map(asPlayerId);
const actor = ids[0]!;

function ready(): GameState {
  let state = createGame({
    gameId: "odd-cent-ltv",
    seed: "property-acceptance",
    playerIds: ids,
  });
  for (const id of ids) {
    const result = applyPlayerCommand(state, id, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId: state.players[id]!.offeredObjectiveIds[0],
    });
    if (!result.ok) throw new Error(result.code);
    state = result.state;
  }
  state = {
    ...state,
    finance: {
      ...state.finance,
      cashByPlayer: {
        ...state.finance.cashByPlayer,
        [actor]: cents(100_000_000),
      },
    },
  };
  const begun = applyPlayerCommand(state, actor, { type: "BEGIN_ROUND" });
  if (!begun.ok) throw new Error(begun.code);
  return begun.state;
}

describe("catalogue mortgage offers on odd-cent prices", () => {
  it("caps the offered principal at the exact LTV floor so the maximum quote closes", () => {
    const state = ready();
    const offer = propertyOffers(state, actor)[0]!;
    expect(offer.askingPriceCents).toBe(ODD_CENT_VALUE);
    const bank = offer.quotes.filter((quote) => quote.principalCents > 0);
    expect(bank.map((quote) => quote.rateKind)).toEqual(["fixed", "variable"]);
    for (const quote of bank) {
      expect(quote.principalCents).toBe(
        Math.floor((ODD_CENT_VALUE * quote.maximumLtvBps) / 10_000),
      );
      expect(quote.canClose).toBe(true);
    }
    const result = applyPlayerCommand(state, actor, {
      type: "BUY_PROPERTY",
      catalogueId: offer.catalogueId,
      principalCents: bank[0]!.principalCents,
      rateKind: "fixed",
    });
    expect(result.ok, result.ok ? undefined : result.code).toBe(true);
    if (!result.ok) throw new Error(result.code);
    assertGameState(result.state);
  });
});
