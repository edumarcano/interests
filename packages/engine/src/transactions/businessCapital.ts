import {
  type AssetId,
  asAssetId,
  type BusinessCapitalCommand,
  type ConsentTransactionCommand,
  type PlayerId,
} from "@interests/shared";
import { postBusinessCapitalConsideration } from "../finance/businessCapitalAccounting";
import {
  applyCompanyExpansion,
  type BusinessExpansionRealizedFacts,
} from "../finance/businessExpansion";
import { type Cents, cents } from "../finance/money";
import type { ActionErrorCode, ActionResult } from "../game/actions";
import { nextDeterministicId } from "../game/deterministicIds";
import type { EconomicActionFinalizer } from "../game/finalization";
import {
  cancelActiveTransactionAndAdvanceSpotlight,
  getActiveSpotlightPlayerId,
  resolveTerminalTransactionAndAdvanceSpotlight,
} from "../game/round";
import { assertGameState } from "../invariants/assertGameState";
import type { GameState } from "../model/gameState";
import {
  type BusinessCapitalPlan,
  planBusinessCapital,
} from "./businessCapitalTerms";
import {
  canOfferBusinessEquity,
  equityRequests,
  isEquitySelection,
  reservedBusinessEquityCash,
  validEquityOffer,
} from "./businessEquityOffers";
import {
  borrowerHasArrears,
  canOfferBusinessLoan,
  fundBusinessSaleWithPlayerLoans,
  loanRequests,
  reservedBusinessLoanCash,
  validateBusinessLoanOffer,
} from "./businessLoanOffers";
import {
  allParticipantsConfirmed,
  gateConsent,
  initiatorConfirmed,
  isInitiator,
  recordConfirmation,
  removeConfirmation,
} from "./consent";
import type { BusinessCapitalTransaction } from "./model";

function borrowerWouldBeOverdue(
  state: GameState,
  actor: PlayerId,
  terms: BusinessCapitalTransaction["terms"],
) {
  return (
    terms.kind === "secondary-stake-sale" &&
    terms.buyerPlayerId === actor &&
    !!terms.loanRequests?.length &&
    borrowerHasArrears(state, actor)
  );
}

/**
 * The initiator is recorded only when a confirmation would be legal.
 * Open loan or equity slots leave the plan unready, and any confirmation in
 * that state would violate the active-transaction invariant and would reserve
 * cash for terms that are not final. Selecting or withdrawing a chosen offer
 * advances the revision and re-applies this rule, so the initiator stays
 * confirmed across their own financing changes once the plan is ready.
 * They may still withdraw and confirm again. Counterparty withdrawal does not
 * remove them.
 */
function capitalInitiatorConfirmable(
  state: GameState,
  tx: BusinessCapitalTransaction,
  plan: BusinessCapitalPlan,
): boolean {
  const actor = tx.initiatorPlayerId;
  if (!plan.ready || !plan.participants.includes(actor)) return false;
  if (borrowerWouldBeOverdue(state, actor, tx.terms)) return false;
  return (
    (state.finance.cashByPlayer[actor] ?? 0) >=
    (plan.cashContributions.get(actor) ?? 0)
  );
}

export function applyBusinessCapitalCommand(
  state: GameState,
  actor: PlayerId,
  command: BusinessCapitalCommand,
): ActionResult {
  const reject = (code: ActionErrorCode): ActionResult => ({
    ok: false,
    state,
    code,
    journalEntries: [],
  });
  if (!Object.hasOwn(state.players, actor)) return reject("UNKNOWN_PLAYER");
  if (state.phase !== "ready-for-first-round") return reject("WRONG_PHASE");
  if (state.round?.stage !== "spotlight") return reject("WRONG_ROUND_STAGE");
  if (state.revision >= Number.MAX_SAFE_INTEGER)
    return reject("COUNTER_EXHAUSTED");
  const save = (
    activeTransaction: BusinessCapitalTransaction,
    counters = state.counters,
  ) => {
    const next = {
      ...state,
      revision: state.revision + 1,
      activeTransaction,
      counters,
    };
    assertGameState(next);
    return { ok: true, state: next, journalEntries: [] } as const;
  };
  const actorWouldBorrowWhileOverdue = (
    terms: BusinessCapitalTransaction["terms"],
  ) => borrowerWouldBeOverdue(state, actor, terms);
  if (command.type === "OPEN_BUSINESS_CAPITAL") {
    if (getActiveSpotlightPlayerId(state) !== actor)
      return reject("NOT_ACTIVE_SPOTLIGHT");
    if (state.activeTransaction) return reject("ACTIVE_TRANSACTION");
    if (typeof command.assetId !== "string") return reject("UNKNOWN_ASSET");
    const asset = state.finance.assetsById[asAssetId(command.assetId)];
    if (asset?.kind !== "business") return reject("UNKNOWN_ASSET");
    const proposal = {
      terms: command.terms,
      initiatorPlayerId: actor,
    };
    const plan = planBusinessCapital(state, asset, proposal);
    if (!plan) return reject("INVALID_CAPITAL_CONSIDERATION");
    if (actorWouldBorrowWhileOverdue(proposal.terms))
      return reject("FINANCING_NOT_READY");
    if (state.counters.transaction >= Number.MAX_SAFE_INTEGER)
      return reject("TRANSACTION_ID_EXHAUSTED");
    const { id, counters } = nextDeterministicId("transaction", state.counters);
    const opened: BusinessCapitalTransaction = {
      ...proposal,
      terms: plan.terms,
      kind: "business-capital",
      id,
      assetId: asset.id,
      createdQuarter: state.currentQuarter,
      termsRevision: 1,
      confirmedPlayerIds: [],
    };
    return save(
      {
        ...opened,
        confirmedPlayerIds: initiatorConfirmed(
          actor,
          capitalInitiatorConfirmable(state, opened, plan),
        ),
      },
      counters,
    );
  }
  const tx = state.activeTransaction;
  if (!tx) return reject("NO_ACTIVE_TRANSACTION");
  if (tx.kind !== "business-capital")
    return reject("CAPITAL_PARTICIPANT_REQUIRED");
  const asset = state.finance.assetsById[tx.assetId];
  const plan =
    asset?.kind === "business" ? planBusinessCapital(state, asset, tx) : null;
  if (
    actor !== tx.initiatorPlayerId &&
    !plan?.participants.includes(actor) &&
    !equityRequests(tx).some((_, slot) =>
      canOfferBusinessEquity(tx, actor, slot),
    ) &&
    !loanRequests(tx).some((_, slot) => canOfferBusinessLoan(tx, actor, slot))
  )
    return reject("CAPITAL_PARTICIPANT_REQUIRED");
  if (tx.id !== command.transactionId) return reject("TRANSACTION_ID_MISMATCH");
  if (asset?.kind !== "business") return reject("UNKNOWN_ASSET");
  if (!plan) return reject("INVALID_CAPITAL_CONSIDERATION");
  if (command.expectedTermsRevision !== tx.termsRevision)
    return reject("STALE_TERMS_REVISION");
  const requests = loanRequests(tx);
  const offers = tx.loanOffers ?? [];
  const selected = tx.selectedLoans ?? [];
  const financingChange = (
    changes: Partial<
      Pick<
        BusinessCapitalTransaction,
        "loanOffers" | "selectedLoans" | "equityOffers" | "selectedEquity"
      >
    >,
  ) => {
    if (tx.termsRevision >= Number.MAX_SAFE_INTEGER)
      return reject("COUNTER_EXHAUSTED");
    const drafted: BusinessCapitalTransaction = {
      ...tx,
      ...changes,
      termsRevision: tx.termsRevision + 1,
      confirmedPlayerIds: [],
    };
    const nextPlan = planBusinessCapital(state, asset, drafted);
    if (!nextPlan) return reject("INVALID_CAPITAL_CONSIDERATION");
    return save({
      ...drafted,
      confirmedPlayerIds: initiatorConfirmed(
        tx.initiatorPlayerId,
        capitalInitiatorConfirmable(state, drafted, nextPlan),
      ),
    });
  };
  if (command.type === "OFFER_BUSINESS_EQUITY") {
    const offer = {
      investorPlayerId: actor,
      slot: command.slot,
      postMoneyOwnershipPpm: command.postMoneyOwnershipPpm,
    };
    if (!canOfferBusinessEquity(tx, actor, command.slot))
      return reject("CAPITAL_PARTICIPANT_REQUIRED");
    if (!validEquityOffer(tx, offer))
      return reject("INVALID_CAPITAL_CONSIDERATION");
    const offers = tx.equityOffers ?? [];
    if (
      offers.some(
        (row) => row.investorPlayerId === actor && row.slot === command.slot,
      )
    )
      return reject("OFFER_ALREADY_EXISTS");
    if (
      (equityRequests(tx)[command.slot]?.amountCents ?? 0) >
      (state.finance.cashByPlayer[actor] ?? 0) -
        reservedBusinessEquityCash(tx, actor)
    )
      return reject("INSUFFICIENT_AVAILABLE_CASH");
    return save({ ...tx, equityOffers: [...offers, offer] });
  }
  if (command.type === "WITHDRAW_BUSINESS_EQUITY") {
    if (command.investorPlayerId !== actor)
      return reject("CAPITAL_PARTICIPANT_REQUIRED");
    const offer = tx.equityOffers?.find(
      (row) => row.slot === command.slot && row.investorPlayerId === actor,
    );
    if (!offer) return reject("NO_OFFER");
    const remaining = tx.equityOffers?.filter((row) => row !== offer) ?? [];
    return isEquitySelection(tx, offer)
      ? financingChange({
          equityOffers: remaining,
          selectedEquity:
            tx.selectedEquity?.filter((row) => row.slot !== command.slot) ?? [],
        })
      : save({ ...tx, equityOffers: remaining });
  }
  if (command.type === "SELECT_BUSINESS_EQUITY") {
    if (tx.initiatorPlayerId !== actor || tx.terms.kind !== "request-equity")
      return reject("CAPITAL_PARTICIPANT_REQUIRED");
    const offer = tx.equityOffers?.find(
      (row) =>
        row.slot === command.slot &&
        row.investorPlayerId === command.investorPlayerId,
    );
    if (!offer) return reject("NO_OFFER");
    if (isEquitySelection(tx, offer)) return reject("OFFER_ALREADY_ACCEPTED");
    return financingChange({
      selectedEquity: [
        ...(tx.selectedEquity ?? []).filter((row) => row.slot !== offer.slot),
        { slot: offer.slot, investorPlayerId: offer.investorPlayerId },
      ],
    });
  }
  if (command.type === "OFFER_BUSINESS_LOAN") {
    if (
      tx.terms.kind !== "secondary-stake-sale" ||
      !canOfferBusinessLoan(tx, actor, command.slot)
    )
      return reject("CAPITAL_PARTICIPANT_REQUIRED");
    const offer = {
      lenderPlayerId: actor,
      slot: command.slot,
      annualRateBps: command.annualRateBps,
      termQuarters: command.termQuarters,
    };
    if (!validateBusinessLoanOffer(tx, offer))
      return reject("UNSUPPORTED_TERMS");
    if (
      offers.some(
        (row) => row.lenderPlayerId === actor && row.slot === command.slot,
      )
    )
      return reject("OFFER_ALREADY_EXISTS");
    if (
      (requests[command.slot]?.principalCents ?? 0) >
      (state.finance.cashByPlayer[actor] ?? 0) -
        reservedBusinessLoanCash(tx, actor)
    )
      return reject("INSUFFICIENT_AVAILABLE_CASH");
    return save({ ...tx, loanOffers: [...offers, offer] });
  }
  if (command.type === "WITHDRAW_BUSINESS_LOAN") {
    if (command.lenderPlayerId !== actor)
      return reject("CAPITAL_PARTICIPANT_REQUIRED");
    const remaining = offers.filter(
      (row) => row.lenderPlayerId !== actor || row.slot !== command.slot,
    );
    if (remaining.length === offers.length) return reject("NO_OFFER");
    const retained = selected.filter(
      (row) => row.lenderPlayerId !== actor || row.slot !== command.slot,
    );
    if (retained.length < selected.length)
      return financingChange({
        loanOffers: remaining,
        selectedLoans: retained,
      });
    return save({ ...tx, loanOffers: remaining });
  }
  if (command.type === "SELECT_BUSINESS_LOAN") {
    if (
      tx.terms.kind !== "secondary-stake-sale" ||
      tx.terms.buyerPlayerId !== actor
    )
      return reject("UNAUTHORIZED_BUYER");
    if (actorWouldBorrowWhileOverdue(tx.terms))
      return reject("FINANCING_NOT_READY");
    const winner = offers.find(
      (row) =>
        row.slot === command.slot &&
        row.lenderPlayerId === command.lenderPlayerId,
    );
    if (!winner) return reject("NO_OFFER");
    if (
      selected.some(
        (row) =>
          row.slot === winner.slot &&
          row.lenderPlayerId === winner.lenderPlayerId,
      )
    )
      return reject("OFFER_ALREADY_ACCEPTED");
    return financingChange({
      loanOffers: offers,
      selectedLoans: [
        ...selected.filter((row) => row.slot !== winner.slot),
        { slot: winner.slot, lenderPlayerId: winner.lenderPlayerId },
      ],
    });
  }
  if (!plan.participants.includes(actor))
    return reject("CAPITAL_PARTICIPANT_REQUIRED");
  switch (command.type) {
    case "REVISE_BUSINESS_CAPITAL": {
      if (tx.initiatorPlayerId !== actor) return reject("NOT_ACTIVE_SPOTLIGHT");
      if (tx.termsRevision >= Number.MAX_SAFE_INTEGER)
        return reject("COUNTER_EXHAUSTED");
      const revised: BusinessCapitalTransaction = {
        ...tx,
        terms: command.terms,
        termsRevision: tx.termsRevision + 1,
        confirmedPlayerIds: [],
        loanOffers: [],
        selectedLoans: [],
        equityOffers: [],
        selectedEquity: [],
      };
      const next = planBusinessCapital(state, asset, revised);
      if (!next) return reject("INVALID_CAPITAL_CONSIDERATION");
      if (actorWouldBorrowWhileOverdue(revised.terms))
        return reject("FINANCING_NOT_READY");
      const canonical = { ...revised, terms: next.terms };
      return save({
        ...canonical,
        confirmedPlayerIds: initiatorConfirmed(
          actor,
          capitalInitiatorConfirmable(state, canonical, next),
        ),
      });
    }
  }
}

/** Realized facts of a business-capital close that may complete an objective finale. */
export type BusinessCapitalRealizedFacts =
  | BusinessExpansionRealizedFacts
  | {
      readonly kind: "business-stake-sale";
      readonly assetId: AssetId;
      readonly sellerPlayerId: PlayerId;
      readonly considerationCents: Cents;
    };

export function applyBusinessCapitalConsent(
  state: GameState,
  actor: PlayerId,
  command: ConsentTransactionCommand,
  finalize?: EconomicActionFinalizer<BusinessCapitalRealizedFacts>,
): ActionResult {
  const reject = (code: ActionErrorCode): ActionResult => ({
    ok: false,
    state,
    code,
    journalEntries: [],
  });
  if (!Object.hasOwn(state.players, actor)) return reject("UNKNOWN_PLAYER");
  if (state.phase !== "ready-for-first-round") return reject("WRONG_PHASE");
  if (state.round?.stage !== "spotlight") return reject("WRONG_ROUND_STAGE");
  if (state.revision >= Number.MAX_SAFE_INTEGER)
    return reject("COUNTER_EXHAUSTED");
  const tx = state.activeTransaction;
  if (tx?.kind !== "business-capital")
    return reject("TRANSACTION_PARTICIPANT_REQUIRED");
  const asset = state.finance.assetsById[tx.assetId];
  const plan =
    asset?.kind === "business" ? planBusinessCapital(state, asset, tx) : null;
  const gate = gateConsent(
    actor === tx.initiatorPlayerId || !!plan?.participants.includes(actor),
    tx,
    command,
    command.type !== "CANCEL_TRANSACTION",
  );
  if (gate) return reject(gate);
  if (asset?.kind !== "business" || !plan)
    return reject("INVALID_CAPITAL_CONSIDERATION");
  if (!plan.participants.includes(actor))
    return reject("CAPITAL_PARTICIPANT_REQUIRED");
  const save = (activeTransaction: BusinessCapitalTransaction) => {
    const next = {
      ...state,
      revision: state.revision + 1,
      activeTransaction,
    };
    assertGameState(next);
    return { ok: true, state: next, journalEntries: [] } as const;
  };
  switch (command.type) {
    case "CONFIRM_TRANSACTION": {
      if (!plan.ready || borrowerWouldBeOverdue(state, actor, tx.terms))
        return reject("FINANCING_NOT_READY");
      const confirmedPlayerIds = recordConfirmation(
        tx.confirmedPlayerIds,
        actor,
      );
      if (!confirmedPlayerIds) return reject("CAPITAL_ALREADY_CONFIRMED");
      if (
        (state.finance.cashByPlayer[actor] ?? 0) <
        (plan.cashContributions.get(actor) ?? 0)
      )
        return reject("INSUFFICIENT_AVAILABLE_CASH");
      return save({ ...tx, confirmedPlayerIds });
    }
    case "WITHDRAW_TRANSACTION": {
      const confirmedPlayerIds = removeConfirmation(
        tx.confirmedPlayerIds,
        actor,
      );
      if (!confirmedPlayerIds) return reject("CAPITAL_NOT_CONFIRMED");
      return save({ ...tx, confirmedPlayerIds });
    }
    case "CANCEL_TRANSACTION":
      if (!isInitiator(actor, tx.initiatorPlayerId))
        return reject("NOT_ACTIVE_SPOTLIGHT");
      return cancelActiveTransactionAndAdvanceSpotlight(state, actor, tx.id);
    case "CLOSE_TRANSACTION": {
      if (!isInitiator(actor, tx.initiatorPlayerId))
        return reject("NOT_ACTIVE_SPOTLIGHT");
      if (!plan.ready) return reject("FINANCING_NOT_READY");
      if (!allParticipantsConfirmed(plan.participants, tx.confirmedPlayerIds))
        return reject("CAPITAL_CONFIRMATIONS_REQUIRED");
      const draftClose = () => {
        const funded = fundBusinessSaleWithPlayerLoans(state, tx);
        if (!funded.ok) return funded;
        const result =
          plan.action.kind === "company-expansion"
            ? applyCompanyExpansion(
                funded.state,
                tx.assetId,
                plan.action.investmentCents,
                tx.id,
              )
            : postBusinessCapitalConsideration(
                funded.state,
                tx.assetId,
                tx.id,
                plan.action,
              );
        if (!result.ok) return result;
        return {
          ...result,
          journalEntries: [...funded.journalEntries, ...result.journalEntries],
          state: { ...result.state, activeTransaction: null },
        };
      };
      if (finalize) {
        const action = plan.action;
        if (
          action.kind !== "company-expansion" &&
          action.kind !== "secondary-stake-sale"
        )
          return reject("FINALE_ACTION_UNAVAILABLE");
        const drafted = draftClose();
        if (!drafted.ok)
          return { ok: false, state, code: drafted.code, journalEntries: [] };
        return finalize({
          before: state,
          draft: drafted.state,
          actorPlayerId: actor,
          journalEntries: drafted.journalEntries,
          facts:
            action.kind === "company-expansion"
              ? {
                  kind: "business-expansion",
                  assetId: tx.assetId,
                  totalInvestmentCents: cents(action.investmentCents),
                  ownerContributionCents: cents(0),
                }
              : {
                  kind: "business-stake-sale",
                  assetId: tx.assetId,
                  sellerPlayerId: action.sellerPlayerId,
                  considerationCents: cents(action.priceCents),
                },
        });
      }
      return resolveTerminalTransactionAndAdvanceSpotlight(
        state,
        actor,
        draftClose,
      );
    }
  }
}
