import {
  asPlayerId,
  type SharedRecurringAcquisitionTerms,
} from "@interests/shared";
import { expect, it } from "vitest";
import { calculatePlayerLoanSchedule } from "../finance/amortization";
import { bankBorrowerStrength } from "../finance/bank";
import { cents } from "../finance/money";
import { createGame } from "../game/createGame";
import { applyPlayerCommand } from "../game/playerCommand";
import { projectPlayerGameState } from "../game/playerView";
import { assertGameState } from "../invariants/assertGameState";
import { recurringCandidateWeights } from "../opportunities/recurring";
import { getRecurringAcquisitionQuotes } from "../opportunities/recurringPurchase";
import { getReservedCashCents } from "./reservations";

const players = ["player-1", "player-2", "player-3", "player-4"].map(
  asPlayerId,
);
const [lead, rival, partner, other] = players as [
  (typeof players)[number],
  (typeof players)[number],
  (typeof players)[number],
  (typeof players)[number],
];

it("discovers realistic partnership purchases independently of private rival finance", () => {
  const opening = createGame({
    gameId: "shared-recurring-discovery",
    seed: "property-acceptance",
    playerIds: players,
  });
  const templates = recurringCandidateWeights(opening, partner);
  expect(opening.finance.cashByPlayer[partner]).toBe(2_000_000);
  expect(templates.map(({ template }) => template.id)).toContain(
    "local-service-company",
  );
  const privateChange = {
    ...opening,
    finance: {
      ...opening.finance,
      cashByPlayer: { ...opening.finance.cashByPlayer, [other]: cents(0) },
    },
  };
  expect(recurringCandidateWeights(privateChange, partner)).toEqual(templates);
});

function openingRound(seed: string) {
  let state = createGame({
    gameId: "shared-recurring-close",
    seed,
    playerIds: players,
  });
  for (const player of players) {
    const result = applyPlayerCommand(state, player, {
      type: "CHOOSE_OBJECTIVE",
      objectiveId: state.players[player]!.offeredObjectiveIds[0],
    });
    if (!result.ok) throw new Error(result.code);
    state = result.state;
  }
  const begun = applyPlayerCommand(state, lead, { type: "BEGIN_ROUND" });
  if (!begun.ok) throw new Error(begun.code);
  return begun.state;
}

it("rejects a non-party's probes uniformly before revealing transaction ID or revision", () => {
  const opening = openingRound("m7-shared-recurring-64");
  const opened = applyPlayerCommand(opening, lead, {
    type: "OPEN_SHARED_RECURRING_ACQUISITION",
    terms: {
      opportunityId: opening.content.cardsByPlayer[lead]!.id,
      leadCashCents: 100_000,
      partnerPlayerId: partner,
      route: "cash",
      partnerOwnershipPpm: 600_000,
    },
  });
  if (!opened.ok) throw new Error(opened.code);
  const state = opened.state;
  const live = state.activeTransaction!;
  if (live.kind !== "shared-recurring-acquisition")
    throw new Error("Missing proposal");
  for (const [transactionId, expectedTermsRevision] of [
    [live.id, live.termsRevision],
    [`${live.id}0`, live.termsRevision],
    [live.id, live.termsRevision + 1],
  ] as const)
    expect(
      applyPlayerCommand(state, rival, {
        type: "CONFIRM_TRANSACTION",
        transactionId,
        expectedTermsRevision,
      }),
    ).toEqual({
      ok: false,
      state,
      code: "TRANSACTION_PARTICIPANT_REQUIRED",
      journalEntries: [],
    });
});

it.each(["ownership", "player-loan"] as const)(
  "sizes a smaller closable bank loan when the lead's cash exceeds the maximum-LTV down payment (%s partner)",
  (mode) => {
    const opening = openingRound("m7-shared-recurring-64");
    // Synthetic lead liquidity: enough to fund the whole maximum-LTV down payment alone.
    let state = {
      ...opening,
      finance: {
        ...opening.finance,
        cashByPlayer: {
          ...opening.finance.cashByPlayer,
          [lead]: cents(100_000_000),
        },
      },
    };
    assertGameState(state);
    const card = state.content.cardsByPlayer[lead]!;
    expect(card.templateId).toBe("local-service-company");
    const solo = getRecurringAcquisitionQuotes(state, lead, card.id).find(
      (quote) => quote.route === "bank-fixed",
    )!;
    expect(solo.canClose).toBe(true);
    const terms: SharedRecurringAcquisitionTerms = {
      opportunityId: card.id,
      leadCashCents: solo.cashRequiredCents + 100_000,
      partnerPlayerId: partner,
      route: "bank-fixed",
      ...(mode === "ownership"
        ? { partnerOwnershipPpm: 400_000 }
        : { playerLoan: { annualRateBps: 611, termQuarters: 5 } }),
    } as SharedRecurringAcquisitionTerms;
    const quote = getRecurringAcquisitionQuotes(state, lead, card.id, {
      leadCashCents: terms.leadCashCents,
      partner: terms.playerLoan
        ? { playerId: partner, playerLoan: terms.playerLoan }
        : { playerId: partner, ownershipPpm: terms.partnerOwnershipPpm! },
    }).find((item) => item.route === "bank-fixed")!;
    expect(quote.canClose).toBe(true);
    expect(quote.principalCents).toBeGreaterThan(0);
    expect(quote.principalCents).toBeLessThan(solo.principalCents);
    expect(quote.cashRequiredCents).toBeGreaterThan(terms.leadCashCents);
    const send = (
      player: typeof lead,
      command: Parameters<typeof applyPlayerCommand>[2],
    ) => {
      const result = applyPlayerCommand(state, player, command);
      if (!result.ok && result.code === "PROPERTY_ALREADY_CONFIRMED")
        return { ok: true as const, state, journalEntries: [] as const };
      if (!result.ok) throw new Error(result.code);
      assertGameState(result.state);
      state = result.state;
      return result;
    };
    send(lead, { type: "OPEN_SHARED_RECURRING_ACQUISITION", terms });
    const tx = state.activeTransaction;
    if (tx?.kind !== "shared-recurring-acquisition")
      throw new Error("Missing proposal");
    expect(tx.quote.principalCents).toBe(quote.principalCents);
    const binding = { transactionId: tx.id, expectedTermsRevision: 1 };
    for (const player of [lead, partner])
      send(player, {
        type: "CONFIRM_TRANSACTION",
        ...binding,
      });
    const receipt = send(lead, {
      type: "CLOSE_TRANSACTION",
      ...binding,
    });
    const assetId = state.content.cardsByPlayer[lead]!.acquiredAssetId!;
    expect(
      Object.values(state.finance.loansById).find(
        (loan) =>
          loan.kind === "asset-bank-loan" && loan.borrowerAssetId === assetId,
      )?.originalPrincipalCents,
    ).toBe(quote.principalCents);
    expect(
      receipt.journalEntries
        .filter((entry) => entry.reason === "recurring-acquisition-equity")
        .reduce((sum, entry) => sum + entry.amountCents, 0),
    ).toBe(quote.cashRequiredCents);
  },
);

it.each(["cash", "bank-fixed", "player-loan", "bank-and-player-loan"] as const)(
  "closes a genuine ordinary card with named partners using %s only after both confirm the same terms",
  (route) => {
    let state = createGame({
      gameId: "shared-recurring-close",
      seed: "m7-shared-recurring-64",
      playerIds: players,
    });
    function send(
      player: typeof lead,
      command: Parameters<typeof applyPlayerCommand>[2],
    ) {
      const result = applyPlayerCommand(state, player, command);
      if (!result.ok && result.code === "PROPERTY_ALREADY_CONFIRMED")
        return { ok: true as const, state, journalEntries: [] as const };
      if (!result.ok) throw new Error(result.code);
      assertGameState(result.state);
      state = result.state;
      return result;
    }
    for (const player of players)
      send(player, {
        type: "CHOOSE_OBJECTIVE",
        objectiveId: state.players[player]!.offeredObjectiveIds[0],
      });
    send(lead, { type: "BEGIN_ROUND" });
    const card = state.content.cardsByPlayer[lead]!;
    expect(card.templateId).toBe("local-service-company");
    const playerLending =
      route === "player-loan" || route === "bank-and-player-loan";
    const venue =
      route === "player-loan"
        ? "cash"
        : route === "bank-and-player-loan"
          ? "bank-fixed"
          : route;
    const solo = getRecurringAcquisitionQuotes(state, lead, card.id).find(
      (quote) => quote.route === venue,
    )!;
    expect(solo.canClose).toBe(false);
    const common = {
      opportunityId: card.id,
      leadCashCents: 100_000,
      partnerPlayerId: partner,
    };
    const terms: SharedRecurringAcquisitionTerms = playerLending
      ? {
          ...common,
          route: venue,
          playerLoan: { annualRateBps: 611, termQuarters: 5 },
        }
      : { ...common, route: venue, partnerOwnershipPpm: 600_000 };
    send(lead, { type: "OPEN_SHARED_RECURRING_ACQUISITION", terms });
    const original = state.activeTransaction;
    expect(original?.kind).toBe("shared-recurring-acquisition");
    expect(
      applyPlayerCommand(state, lead, {
        type: "INVESTIGATE_OPPORTUNITY",
        opportunityId: card.id,
      }),
    ).toMatchObject({
      ok: false,
      code: "ACTIVE_TRANSACTION",
      state,
      journalEntries: [],
    });

    if (original?.kind !== "shared-recurring-acquisition")
      throw new Error("Missing proposal");
    const firstBinding = {
      transactionId: original.id,
      expectedTermsRevision: 1,
    };
    const confirm = {
      type: "CONFIRM_TRANSACTION",
      ...firstBinding,
    } as const;
    expect(
      projectPlayerGameState(state, rival).sharedRecurringAcquisition,
    ).toBeNull();
    expect(
      projectPlayerGameState(state, partner).sharedRecurringAcquisition,
    ).toMatchObject({
      name: "Local service company",
      terms,
      confirmedPlayerIds: [lead],
    });
    expect(
      projectPlayerGameState(state, partner).sharedRecurringAcquisition?.quote,
    ).not.toHaveProperty("personalReserveCents");
    expect(applyPlayerCommand(state, rival, confirm)).toMatchObject({
      ok: false,
      state,
      journalEntries: [],
    });
    send(lead, confirm);
    send(partner, confirm);
    expect(getReservedCashCents(state, partner)).toBe(
      original.quote.cashRequiredCents - terms.leadCashCents,
    );
    send(lead, {
      type: "REVISE_SHARED_RECURRING_ACQUISITION",
      ...firstBinding,
      terms: terms.playerLoan
        ? { ...terms, playerLoan: { annualRateBps: 612, termQuarters: 5 } }
        : { ...terms, partnerOwnershipPpm: 700_000 },
    });
    expect(getReservedCashCents(state, lead)).toBe(terms.leadCashCents);
    expect(getReservedCashCents(state, partner)).toBe(0);
    expect(applyPlayerCommand(state, partner, confirm)).toMatchObject({
      ok: false,
      code: "STALE_TERMS_REVISION",
      state,
    });
    const binding = { ...firstBinding, expectedTermsRevision: 2 };
    const close = {
      type: "CLOSE_TRANSACTION",
      ...binding,
    } as const;
    send(lead, { ...confirm, ...binding });
    expect(applyPlayerCommand(state, lead, close)).toMatchObject({
      ok: false,
      code: "PROPERTY_CONFIRMATIONS_REQUIRED",
      state,
    });
    send(partner, { ...confirm, ...binding });
    send(partner, {
      type: "WITHDRAW_TRANSACTION",
      ...binding,
    });
    expect(getReservedCashCents(state, partner)).toBe(0);
    send(partner, { ...confirm, ...binding });
    state = JSON.parse(JSON.stringify(state)) as typeof state;
    assertGameState(state);
    const before = state;
    const receipt = send(lead, close);
    const assetId = state.content.cardsByPlayer[lead]!.acquiredAssetId!;
    const acquired = state.finance.assetsById[assetId]!;
    const partnerCash = original.quote.cashRequiredCents - terms.leadCashCents;
    if (route === "bank-and-player-loan") {
      const nextInstallment = calculatePlayerLoanSchedule({
        principalCents: partnerCash,
        annualRateBps: 611,
        termQuarters: 5,
      })[0]!.paymentCents;
      const baseReserve = bankBorrowerStrength(
        before,
        lead,
      ).personalQuarterlyObligationsCents;
      expect(original.quote.personalReserveCents).toBe(
        baseReserve + nextInstallment,
      );
    }

    expect(acquired.ownershipByPlayerPpm).toEqual(
      playerLending
        ? { [lead]: 1_000_000 }
        : { [lead]: 300_000, [partner]: 700_000 },
    );
    expect(acquired.cashCents).toBe(original.quote.assetReserveCents);
    expect(state.finance.cashByPlayer[lead]).toBe(
      before.finance.cashByPlayer[lead]! - terms.leadCashCents,
    );
    expect(state.finance.cashByPlayer[partner]).toBe(
      before.finance.cashByPlayer[partner]! - partnerCash,
    );
    if (playerLending) {
      expect(state.progress.byPlayer[lead]!.assetsById[assetId]).toMatchObject({
        costCents: original.quote.cashRequiredCents,
        acquisition: { transactionId: original.id },
      });
      expect(
        state.progress.byPlayer[partner]!.assetsById[assetId],
      ).toBeUndefined();
      expect(Object.values(state.finance.loansById)).toContainEqual(
        expect.objectContaining({
          kind: "player-loan",
          lenderPlayerId: partner,
          borrowerPlayerId: lead,
          originalPrincipalCents: partnerCash,
          annualRateBps: 612,
          termQuarters: 5,
          fundedTransactionId: original.id,
        }),
      );
      expect(
        receipt.journalEntries.filter(
          (entry) => entry.reason === "loan-origination",
        ),
      ).toHaveLength(1);
    } else {
      expect(state.progress.byPlayer[lead]!.assetsById[assetId]).toMatchObject({
        costCents: terms.leadCashCents,
        acquisition: {
          transactionId: original.id,
          buyerCashByPlayer: {
            [lead]: terms.leadCashCents,
            [partner]: partnerCash,
          },
        },
      });
      expect(
        state.progress.byPlayer[partner]!.assetsById[assetId]?.costCents,
      ).toBe(partnerCash);
    }
    expect(
      receipt.journalEntries
        .filter((entry) => entry.reason === "recurring-acquisition-equity")
        .map((entry) => entry.amountCents),
    ).toEqual(
      playerLending
        ? [original.quote.cashRequiredCents]
        : [terms.leadCashCents, partnerCash],
    );
    expect(
      receipt.journalEntries.filter(
        (entry) => entry.reason === "asset-bank-loan-origination",
      ),
    ).toHaveLength(venue === "bank-fixed" ? 1 : 0);
    expect(state.revision).toBe(before.revision + 1);
    expect(applyPlayerCommand(state, lead, close)).toMatchObject({
      ok: false,
      state,
      journalEntries: [],
    });
  },
);
