import { isLenderLoan, isPersonalBorrower } from "../finance/loanParties";
import { isNonNegativeCents } from "../finance/money";
import type { SettlementOutcome } from "../finance/obligations";
import type { GameState } from "../model/gameState";

function requireInteger(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    throw new Error(`Game invariant failed: ${label} must be a safe integer`);
}

function assertReceiptRecords(
  state: GameState,
  outcome: SettlementOutcome,
): void {
  const players = new Set<string>(state.playerOrder);
  const exactPlayers = (record: unknown, label: string) => {
    if (
      !record ||
      typeof record !== "object" ||
      Object.keys(record).length !== players.size ||
      !Object.keys(record).every((id) => players.has(id))
    )
      throw new Error(
        `Game invariant failed: ${label} must contain exactly the players`,
      );
  };
  exactPlayers(outcome.cashSummaryByPlayer, "cash summaries");
  exactPlayers(outcome.marketRevaluationByPlayer, "market revaluations");
  for (const id of state.playerOrder) {
    const cash = outcome.cashSummaryByPlayer[id]!;
    for (const key of [
      "openingCashCents",
      "closingCashCents",
      "workCompensationCents",
      "cashYieldCents",
      "publicMarketDividendsCents",
      "propertyDistributionsCents",
      "businessDistributionsCents",
      "loanInterestReceivedCents",
      "loanPrincipalReceivedCents",
      "livingExpensesPaidCents",
      "debtServicePaidCents",
      "newArrearsCents",
      "curedArrearsCents",
      "endingLivingArrearsCents",
    ] as const)
      requireMoney(cash[key], `cash summary ${key}`);
    requireInteger(cash.netCashChangeCents, "cash summary netCashChangeCents");
    if (
      cash.closingCashCents - cash.openingCashCents !==
        cash.netCashChangeCents ||
      cash.netCashChangeCents !==
        cash.workCompensationCents +
          cash.cashYieldCents +
          cash.publicMarketDividendsCents +
          cash.propertyDistributionsCents +
          cash.businessDistributionsCents +
          cash.loanInterestReceivedCents +
          cash.loanPrincipalReceivedCents -
          cash.livingExpensesPaidCents -
          cash.debtServicePaidCents ||
      cash.endingLivingArrearsCents !==
        outcome.livingByPlayer[id]?.closingArrearsCents
    )
      throw new Error("Game invariant failed: cash summary does not reconcile");
    const lines = outcome.marketRevaluationByPlayer[id];
    if (!Array.isArray(lines))
      throw new Error("Game invariant failed: invalid market revaluation");
    const seenInstruments = new Set<string>();
    for (const line of lines) {
      if (seenInstruments.has(line.instrumentId))
        throw new Error("Game invariant failed: duplicate market revaluation");
      seenInstruments.add(line.instrumentId);
      requireMoney(line.openingValueCents, "market opening value");
      requireMoney(line.closingValueCents, "market closing value");
      requireMoney(line.dividendCents, "market dividend");
      requireInteger(line.returnBps, "market return");
      requireInteger(line.revaluationChangeCents, "market revaluation change");
      if (
        line.closingValueCents - line.openingValueCents !==
        line.revaluationChangeCents
      )
        throw new Error(
          "Game invariant failed: market revaluation does not reconcile",
        );
    }
  }
  if (!Array.isArray(outcome.propertySettlements))
    throw new Error("Game invariant failed: invalid property settlements");
  const seenAssets = new Set<string>();
  for (const row of outcome.propertySettlements) {
    if (
      seenAssets.has(row.assetId) ||
      state.finance.assetsById[row.assetId]?.kind !== "property"
    )
      throw new Error("Game invariant failed: invalid property settlement");
    seenAssets.add(row.assetId);
    for (const key of [
      "scheduledRentCents",
      "collectedRentCents",
      "operatingExpensesCents",
      "debtServicePaidCents",
      "endingValueCents",
    ] as const)
      requireMoney(row[key], `property settlement ${key}`);
    requireInteger(row.netCashFlowCents, "property settlement net cash flow");
    requireInteger(row.valueChangeCents, "property settlement value change");
    requireInteger(row.occupancyBps, "property settlement occupancy");
    for (const [playerId, amount] of Object.entries(
      row.distributionsByPlayer,
    )) {
      if (!players.has(playerId))
        throw new Error("Game invariant failed: invalid property distributor");
      requireMoney(amount, "property distribution");
    }
  }
}

function requireMoney(value: unknown, label: string): void {
  if (!isNonNegativeCents(value))
    throw new Error(
      `Game invariant failed: ${label} must be nonnegative safe integer cents`,
    );
}

export function assertSettlementState(state: GameState): void {
  const finance = state.finance;
  if (
    !finance ||
    !finance.livingArrearsByPlayer ||
    Object.keys(finance.livingArrearsByPlayer).length !==
      state.playerOrder.length
  ) {
    throw new Error(
      "Game invariant failed: living arrears must contain exactly the players",
    );
  }
  for (const id of state.playerOrder)
    requireMoney(finance.livingArrearsByPlayer[id], "living arrears");
  for (const loan of Object.values(finance.loansById)) {
    requireMoney(loan.principalRepaidCents, "principal repaid");
    requireMoney(loan.pastDuePrincipalCents, "past-due principal");
    requireMoney(loan.unpaidInterestCents, "unpaid interest");
    if (
      loan.outstandingPrincipalCents + loan.principalRepaidCents !==
      loan.originalPrincipalCents
    ) {
      throw new Error(
        "Game invariant failed: outstanding principal and repayments do not reconcile",
      );
    }
    if (loan.pastDuePrincipalCents > loan.outstandingPrincipalCents) {
      throw new Error(
        "Game invariant failed: past-due principal exceeds outstanding principal",
      );
    }
    if (
      !Number.isSafeInteger(loan.lastProcessedQuarter) ||
      loan.lastProcessedQuarter < 0 ||
      loan.lastProcessedQuarter > state.currentQuarter
    ) {
      throw new Error(
        "Game invariant failed: invalid last processed loan quarter",
      );
    }
    if (
      isLenderLoan(loan) &&
      loan.installmentsProcessed > 0 &&
      loan.installmentsProcessed !==
        Math.min(
          loan.termQuarters,
          loan.lastProcessedQuarter - loan.originatedQuarter,
        )
    ) {
      throw new Error(
        "Game invariant failed: loan due periods do not match calendar",
      );
    }
  }
  const outcome = finance.lastSettlement;
  if (outcome === null) return;
  if (
    !outcome ||
    outcome.quarter !== state.lastSettledQuarter ||
    typeof outcome.settlementId !== "string" ||
    !outcome.livingByPlayer ||
    Object.keys(outcome.livingByPlayer).length !== state.playerOrder.length ||
    !Array.isArray(outcome.loanPayments)
  ) {
    throw new Error("Game invariant failed: invalid last settlement outcome");
  }
  for (const id of state.playerOrder) {
    const living = outcome.livingByPlayer[id];
    if (!living)
      throw new Error("Game invariant failed: missing living outcome");
    for (const key of [
      "currentDueCents",
      "arrearsDueCents",
      "currentPaidCents",
      "arrearsPaidCents",
      "closingArrearsCents",
    ] as const)
      requireMoney(living[key], key);
    if (
      living.currentPaidCents > living.currentDueCents ||
      living.arrearsPaidCents > living.arrearsDueCents ||
      living.currentDueCents -
        living.currentPaidCents +
        living.arrearsDueCents -
        living.arrearsPaidCents !==
        living.closingArrearsCents ||
      living.closingArrearsCents !== finance.livingArrearsByPlayer[id]
    ) {
      throw new Error(
        "Game invariant failed: living outcome does not reconcile",
      );
    }
  }
  assertReceiptRecords(state, outcome);
  const seen = new Set<string>();
  for (const payment of outcome.loanPayments) {
    const loan = finance.loansById[payment.loanId];
    if (
      !loan ||
      seen.has(payment.loanId) ||
      payment.borrowerPlayerId !==
        (isPersonalBorrower(loan) ? loan.borrowerPlayerId : null) ||
      payment.borrowerAssetId !==
        (loan.kind === "company-loan" || loan.kind === "asset-bank-loan"
          ? loan.borrowerAssetId
          : undefined) ||
      payment.lenderPlayerId !==
        (isLenderLoan(loan) ? loan.lenderPlayerId : null)
    ) {
      throw new Error("Game invariant failed: invalid loan outcome parties");
    }
    seen.add(payment.loanId);
    for (const key of [
      "dueCents",
      "paidCents",
      "principalPaidCents",
      "interestPaidCents",
      "closingPastDuePrincipalCents",
      "closingUnpaidInterestCents",
    ] as const)
      requireMoney(payment[key], key);
    if (
      payment.principalPaidCents + payment.interestPaidCents !==
        payment.paidCents ||
      payment.paidCents > payment.dueCents ||
      payment.dueCents - payment.paidCents !==
        payment.closingPastDuePrincipalCents +
          payment.closingUnpaidInterestCents
    ) {
      throw new Error("Game invariant failed: loan outcome does not reconcile");
    }
    if (loan.kind === "npc-loan") {
      const row = loan.interestReceipts.find(
        (item) => item.quarter === outcome.quarter,
      );
      if (
        loan.quarterlyRepaymentCapacityCents < payment.paidCents ||
        (row?.receivedCents ?? 0) !== payment.interestPaidCents
      )
        throw new Error(
          "Game invariant failed: non-player loan receipt does not reconcile",
        );
    }
  }
}
