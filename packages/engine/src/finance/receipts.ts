import type { PublicMarketInstrumentId } from "@interests/rules";
import { PUBLIC_MARKET_INSTRUMENT_IDS } from "@interests/rules";
import type { PlayerId } from "@interests/shared";
import type { PublicMarketPortfolio } from "../model/gameState";
import { type Cents, cents } from "./money";
import type {
  LivingPaymentOutcome,
  PlayerMarketRevaluationLine,
  PlayerQuarterCashSummary,
} from "./obligations";
import type { CashPostingRequest } from "./posting";

const WORK_REASONS = new Set([
  "recurring-personal-income",
  "business-work-compensation",
  "business-work-compensation-arrears",
]);
const LIVING_REASONS = new Set([
  "recurring-living-expense",
  "living-expense-arrears-payment",
]);

/**
 * Derive each player's exact cash receipt from the very postings that will be
 * journaled, so line items can never drift from the ledger. Any player-facing
 * posting that is not classified is a programming error and fails the quarter.
 */
export function summarizeSettlementCash(input: {
  readonly playerIds: readonly PlayerId[];
  readonly postings: readonly CashPostingRequest[];
  readonly openingCashByPlayer: Readonly<Record<PlayerId, Cents>>;
  readonly closingCashByPlayer: Readonly<Record<PlayerId, Cents>>;
  readonly livingByPlayer: Readonly<Record<PlayerId, LivingPaymentOutcome>>;
}): Record<PlayerId, PlayerQuarterCashSummary> {
  const result = {} as Record<PlayerId, PlayerQuarterCashSummary>;
  for (const playerId of input.playerIds) {
    let work = 0;
    let yieldCents = 0;
    let dividends = 0;
    let propertyDistributions = 0;
    let businessDistributions = 0;
    let interestReceived = 0;
    let principalReceived = 0;
    let living = 0;
    let debtService = 0;
    for (const posting of input.postings) {
      if (
        posting.destination.kind === "player" &&
        posting.destination.playerId === playerId
      ) {
        if (posting.loanPayment) {
          interestReceived += posting.loanPayment.interestCents;
          principalReceived += posting.loanPayment.principalCents;
        } else if (posting.reason === "cash-yield") {
          yieldCents += posting.amountCents;
        } else if (posting.reason === "public-market-dividend") {
          dividends += posting.amountCents;
        } else if (WORK_REASONS.has(posting.reason)) {
          work += posting.amountCents;
        } else if (posting.reason === "property-operating-distribution") {
          propertyDistributions += posting.amountCents;
        } else if (posting.reason === "business-distribution") {
          businessDistributions += posting.amountCents;
        } else {
          throw new Error(`Unclassified settlement inflow: ${posting.reason}`);
        }
      }
      if (
        posting.source.kind === "player" &&
        posting.source.playerId === playerId
      ) {
        if (posting.loanPayment) debtService += posting.amountCents;
        else if (LIVING_REASONS.has(posting.reason))
          living += posting.amountCents;
        else
          throw new Error(`Unclassified settlement outflow: ${posting.reason}`);
      }
    }
    const opening = input.openingCashByPlayer[playerId];
    const closing = input.closingCashByPlayer[playerId];
    const livingOutcome = input.livingByPlayer[playerId];
    if (opening === undefined || closing === undefined || !livingOutcome)
      throw new Error("Missing authoritative settlement receipt input");
    result[playerId] = {
      openingCashCents: opening,
      closingCashCents: closing,
      netCashChangeCents: closing - opening,
      workCompensationCents: cents(work),
      cashYieldCents: cents(yieldCents),
      publicMarketDividendsCents: cents(dividends),
      propertyDistributionsCents: cents(propertyDistributions),
      businessDistributionsCents: cents(businessDistributions),
      loanInterestReceivedCents: cents(interestReceived),
      loanPrincipalReceivedCents: cents(principalReceived),
      livingExpensesPaidCents: cents(living),
      debtServicePaidCents: cents(debtService),
      newArrearsCents: cents(
        livingOutcome.currentDueCents - livingOutcome.currentPaidCents,
      ),
      curedArrearsCents: livingOutcome.arrearsPaidCents,
      endingLivingArrearsCents: livingOutcome.closingArrearsCents,
    };
  }
  return result;
}

export function summarizeMarketRevaluation(input: {
  readonly playerId: PlayerId;
  readonly postings: readonly CashPostingRequest[];
  readonly opening: PublicMarketPortfolio;
  readonly closing: PublicMarketPortfolio;
  readonly returnBpsByInstrument: Readonly<
    Record<PublicMarketInstrumentId, number>
  >;
}): PlayerMarketRevaluationLine[] {
  return PUBLIC_MARKET_INSTRUMENT_IDS.map((instrumentId) => {
    const dividend = input.postings
      .filter(
        (posting) =>
          posting.reason === "public-market-dividend" &&
          posting.relatedMarketInstrumentId === instrumentId &&
          posting.destination.kind === "player" &&
          posting.destination.playerId === input.playerId,
      )
      .reduce((total, posting) => total + posting.amountCents, 0);
    return {
      instrumentId,
      openingValueCents: input.opening[instrumentId],
      returnBps: input.returnBpsByInstrument[instrumentId],
      revaluationChangeCents:
        input.closing[instrumentId] - input.opening[instrumentId],
      dividendCents: cents(dividend),
      closingValueCents: input.closing[instrumentId],
    };
  });
}
