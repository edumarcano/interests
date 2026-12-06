import { PUBLIC_MARKET_INSTRUMENTS } from "@interests/rules";
import type {
  AssetId,
  PlayerId,
  SelfBusinessSettlementView,
  SelfPropertySettlementView,
  SelfSettlementView,
} from "@interests/shared";
import type { GameState } from "../model/gameState";
import { assetDisplayName, loanDisplayName } from "./displayNames";

/**
 * Recipient-scoped Last Quarter Receipt. Only the recipient's own cash, market
 * lines, shares, pay and loans are copied; rival shares and balances never are.
 */
export function projectSelfSettlement(
  state: GameState,
  playerId: PlayerId,
): SelfSettlementView | null {
  const latest = state.finance.lastSettlement;
  const living = latest?.livingByPlayer[playerId];
  const cash = latest?.cashSummaryByPlayer[playerId];
  const market = latest?.marketRevaluationByPlayer[playerId];
  if (!latest || !living || !cash || !market) return null;
  const owns = (assetId: AssetId): boolean =>
    (state.finance.assetsById[assetId]?.ownershipByPlayerPpm[playerId] ?? 0) >
    0;
  const nameOf = (assetId: AssetId): string => {
    const asset = state.finance.assetsById[assetId];
    return asset ? assetDisplayName(state, asset) : "Former holding";
  };
  const businessSettlements: SelfBusinessSettlementView[] = latest.businesses
    .filter(
      (b) =>
        owns(b.assetId) ||
        Object.hasOwn(b.distributionsByPlayer, playerId) ||
        b.workCompensation?.playerId === playerId,
    )
    .map((b) => {
      const work =
        b.workCompensation?.playerId === playerId ? b.workCompensation : null;
      const ownerOfBooks =
        owns(b.assetId) || Object.hasOwn(b.distributionsByPlayer, playerId);
      return {
        assetId: b.assetId,
        displayName: nameOf(b.assetId),
        yourDistributionCents: b.distributionsByPlayer[playerId] ?? 0,
        yourWorkPayCents: work
          ? work.currentPaidCents + work.arrearsPaidCents
          : 0,
        yourWorkUnpaidCents: work ? work.closingArrearsCents : 0,
        company: ownerOfBooks
          ? {
              operatingDueCents: b.operatingDueCents,
              operatingPaidCents: b.operatingPaidCents,
              closingOperatingArrearsCents: b.closingOperatingArrearsCents,
              retainedFromSurplusCents: b.retainedFromSurplusCents,
              closingCashCents: b.closingCashCents,
            }
          : null,
      };
    });
  const propertySettlements: SelfPropertySettlementView[] =
    latest.propertySettlements
      .filter(
        (row) =>
          owns(row.assetId) ||
          Object.hasOwn(row.distributionsByPlayer, playerId),
      )
      .map((row) => ({
        assetId: row.assetId,
        displayName: nameOf(row.assetId),
        scheduledRentCents: row.scheduledRentCents,
        collectedRentCents: row.collectedRentCents,
        occupancyBps: row.occupancyBps,
        operatingExpensesCents: row.operatingExpensesCents,
        debtServicePaidCents: row.debtServicePaidCents,
        netCashFlowCents: row.netCashFlowCents,
        valueChangeCents: row.valueChangeCents,
        endingValueCents: row.endingValueCents,
        yourDistributionCents: row.distributionsByPlayer[playerId] ?? 0,
      }));
  return {
    quarter: latest.quarter,
    cashSummary: { ...cash },
    marketRevaluation: market.map((line) => ({
      ...line,
      name: PUBLIC_MARKET_INSTRUMENTS[line.instrumentId].name,
    })),
    businessSettlements,
    propertySettlements,
    livingPayment: {
      currentDueCents: living.currentDueCents,
      arrearsDueCents: living.arrearsDueCents,
      currentPaidCents: living.currentPaidCents,
      arrearsPaidCents: living.arrearsPaidCents,
      closingArrearsCents: living.closingArrearsCents,
    },
    workCompensation: latest.businesses
      .filter((b) => b.workCompensation?.playerId === playerId)
      .map((b) => ({
        assetId: b.assetId,
        dueCents:
          b.workCompensation!.currentDueCents +
          b.workCompensation!.arrearsDueCents,
        paidCents:
          b.workCompensation!.currentPaidCents +
          b.workCompensation!.arrearsPaidCents,
        unpaidCents: b.workCompensation!.closingArrearsCents,
      })),
    businessDistributions: latest.businesses
      .filter((b) => Object.hasOwn(b.distributionsByPlayer, playerId))
      .map((b) => ({
        assetId: b.assetId,
        amountCents: b.distributionsByPlayer[playerId] ?? 0,
      })),
    livingDueCents: living.currentDueCents + living.arrearsDueCents,
    livingPaidCents: living.currentPaidCents + living.arrearsPaidCents,
    livingArrearsCents: living.closingArrearsCents,
    loanPayments: latest.loanPayments
      .filter(
        (p) =>
          p.borrowerPlayerId === playerId ||
          p.lenderPlayerId === playerId ||
          (p.borrowerAssetId !== undefined && owns(p.borrowerAssetId)),
      )
      .map((p) => {
        const loan = state.finance.loansById[p.loanId];
        return {
          loanId: p.loanId,
          displayName: loan ? loanDisplayName(state, loan) : "Loan",
          role: p.borrowerAssetId
            ? loan?.kind === "asset-bank-loan"
              ? ("asset-borrower" as const)
              : ("company-borrower" as const)
            : p.borrowerPlayerId === playerId
              ? ("borrower" as const)
              : ("lender" as const),
          dueCents: p.dueCents,
          paidCents: p.paidCents,
          principalPaidCents: p.principalPaidCents,
          interestPaidCents: p.interestPaidCents,
          unpaidCents:
            p.closingPastDuePrincipalCents + p.closingUnpaidInterestCents,
        };
      }),
  };
}
