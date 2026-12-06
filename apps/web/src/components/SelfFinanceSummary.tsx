import type { MatchSelfView } from "@interests/shared";
import type React from "react";
import {
  formatBps,
  formatCentsCompact,
  formatOwnershipPpm,
  objectiveLabel,
  profileLabel,
} from "../format";
import { PendingExpansionBadge } from "./BusinessExpansionInfo";

interface Props {
  self: MatchSelfView;
  isFinal?: boolean;
  /** Hide the legacy settlement lines when an itemized receipt is shown instead. */
  showSettlement?: boolean;
}

export const SelfFinanceSummary: React.FC<Props> = ({
  self,
  isFinal = false,
  showSettlement = true,
}) => {
  return (
    <div
      style={{
        background: "var(--bg-surface)",
        borderRadius: "var(--radius-md)",
        padding: "1rem",
        border: "1px solid var(--border-subtle)",
        marginBottom: "1.5rem",
        width: "100%",
      }}
      data-testid="self-finance-summary"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "0.75rem",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <div
          style={{
            fontSize: "0.8rem",
            fontWeight: 700,
            color: "var(--text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          Your Financial Position
          {self.profileId && (
            <span
              style={{
                marginLeft: "0.5rem",
                color: "var(--accent-gold)",
                fontWeight: 600,
                textTransform: "none",
              }}
              data-testid="self-profile-id"
            >
              ({profileLabel(self)})
            </span>
          )}
        </div>
        {self.selectedObjectiveId && (
          <div
            style={{
              fontSize: "0.8rem",
              background: "var(--bg-surface-elevated)",
              padding: "0.2rem 0.5rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
            data-testid="self-selected-objective"
          >
            Objective:{" "}
            <strong>{objectiveLabel(self, self.selectedObjectiveId)}</strong>
          </div>
        )}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
          gap: "0.75rem",
        }}
        data-testid="cash-summary-grid"
      >
        <div>
          <div style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
            Total Cash
          </div>
          <div
            style={{
              fontSize: "1.1rem",
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
            data-testid="self-total-cash"
          >
            {formatCentsCompact(self.cashCents)}
          </div>
        </div>

        <div>
          <div style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
            Reserved Cash
          </div>
          <div
            style={{
              fontSize: "1.1rem",
              fontWeight: 700,
              color:
                self.reservedCashCents > 0
                  ? "var(--accent-gold)"
                  : "var(--text-muted)",
            }}
            data-testid="self-reserved-cash"
          >
            {formatCentsCompact(self.reservedCashCents)}
          </div>
        </div>

        <div>
          <div style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
            Available Cash
          </div>
          <div
            style={{
              fontSize: "1.1rem",
              fontWeight: 700,
              color: "var(--accent-green, #10b981)",
            }}
            data-testid="self-available-cash"
          >
            {formatCentsCompact(self.availableCashCents)}
          </div>
        </div>
      </div>

      {/* Owned Business Assets */}
      {self.ownedAssets && self.ownedAssets.length > 0 && (
        <div
          style={{
            marginTop: "1rem",
            paddingTop: "0.75rem",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              color: "var(--text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginBottom: "0.5rem",
            }}
          >
            Owned Business Assets
          </div>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
            data-testid="self-owned-assets-list"
          >
            {self.ownedAssets.map((asset) => (
              <div
                key={asset.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  overflowWrap: "anywhere",
                  fontSize: "0.85rem",
                  background: "var(--bg-surface-elevated)",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                }}
                data-testid={`owned-asset-${asset.id}`}
              >
                <span>
                  <strong>{asset.displayName ?? `Business ${asset.id}`}</strong>{" "}
                  ({formatOwnershipPpm(asset.ownershipPpm)} ownership)
                  <PendingExpansionBadge
                    asset={asset}
                    testId={`pending-expansion-${asset.id}`}
                  />
                </span>
                <span style={{ color: "var(--text-secondary)" }}>
                  EV: {formatCentsCompact(asset.enterpriseValueCents)}
                  {asset.companyCashCents !== undefined && (
                    <>
                      <br />
                      Company cash: {formatCentsCompact(asset.companyCashCents)}
                    </>
                  )}
                  {asset.equityValueCents !== undefined && (
                    <>
                      <br />
                      Company equity:{" "}
                      {formatCentsCompact(asset.equityValueCents)}
                    </>
                  )}
                  {asset.incomeTreatment === "work-and-ownership" &&
                  asset.payoutQuarter != null ? (
                    <>
                      <br />
                      Expected work pay Q{asset.payoutQuarter}:{" "}
                      {asset.expectedWorkPayCents == null
                        ? "unavailable"
                        : formatCentsCompact(asset.expectedWorkPayCents)}
                      <br />
                      Expected payout Q{asset.payoutQuarter}:{" "}
                      {asset.expectedPayoutCents == null
                        ? "unavailable"
                        : formatCentsCompact(asset.expectedPayoutCents)}
                    </>
                  ) : (
                    asset.payoutQuarter != null && (
                      <>
                        <br />
                        Expected payout Q{asset.payoutQuarter}:{" "}
                        {asset.expectedPayoutCents == null
                          ? "unavailable"
                          : formatCentsCompact(asset.expectedPayoutCents)}
                      </>
                    )
                  )}
                  {(asset.annualManagementCostCents ?? 0) > 0 && (
                    <>
                      <br />
                      External management:{" "}
                      {formatCentsCompact(asset.annualManagementCostCents ?? 0)}{" "}
                      per year
                    </>
                  )}
                  {(asset.workCompensationArrearsCents ?? 0) > 0 && (
                    <>
                      <br />
                      Unpaid work compensation:{" "}
                      {formatCentsCompact(
                        asset.workCompensationArrearsCents ?? 0,
                      )}
                    </>
                  )}
                  {(asset.operatingArrearsCents ?? 0) > 0 && (
                    <>
                      <br />
                      Company operating arrears:{" "}
                      {formatCentsCompact(asset.operatingArrearsCents ?? 0)}
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showSettlement && self.lastSettlement && (
        <section
          aria-label="Last quarter settlement"
          data-testid="last-settlement"
          style={{ marginTop: "1rem", overflowWrap: "anywhere" }}
        >
          <strong>Q{self.lastSettlement.quarter} settled</strong>
          {self.lastSettlement.workCompensation?.map((payment) => (
            <div
              key={payment.assetId}
              data-testid={`work-pay-${payment.assetId}`}
            >
              Company work pay: received {formatCentsCompact(payment.paidCents)}{" "}
              of {formatCentsCompact(payment.dueCents)} due
              {payment.unpaidCents > 0
                ? `; ${formatCentsCompact(payment.unpaidCents)} remains due`
                : ""}
              .
            </div>
          ))}
          {self.lastSettlement.businessDistributions?.map((payment) => (
            <div
              key={payment.assetId}
              data-testid={`business-payout-${payment.assetId}`}
            >
              Business {payment.assetId}: received{" "}
              {formatCentsCompact(payment.amountCents)}.
            </div>
          ))}
          <div>
            Living costs:{" "}
            {formatCentsCompact(self.lastSettlement.livingPaidCents)} paid of{" "}
            {formatCentsCompact(self.lastSettlement.livingDueCents)} due.
          </div>
          {(self.livingExpenseArrearsCents ?? 0) > 0 && (
            <div role="status">
              Unpaid living costs:{" "}
              {formatCentsCompact(self.livingExpenseArrearsCents ?? 0)}. They
              remain due in later quarters.
            </div>
          )}
          {self.lastSettlement.loanPayments.map((payment) => (
            <div
              key={payment.loanId}
              data-testid={`settled-loan-${payment.loanId}`}
            >
              {payment.displayName ??
                `${
                  payment.role === "asset-borrower"
                    ? "Asset loan"
                    : payment.role === "company-borrower"
                      ? "Company loan"
                      : "Loan"
                } ${payment.loanId}`}
              : {payment.role === "lender" ? "received" : "paid"}{" "}
              {formatCentsCompact(payment.paidCents)} of{" "}
              {formatCentsCompact(payment.dueCents)} due
              {payment.unpaidCents > 0 && (
                <>; {formatCentsCompact(payment.unpaidCents)} remains overdue</>
              )}
              .
            </div>
          ))}
          <small>
            {isFinal
              ? "Unpaid claims remain recorded in the final accounts."
              : "Missed payments remain due. Play continues and later settlements collect affordable amounts."}
          </small>
        </section>
      )}

      {/* Active Loans */}
      {self.loans && self.loans.length > 0 && (
        <div
          style={{
            marginTop: "1rem",
            paddingTop: "0.75rem",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              color: "var(--text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginBottom: "0.5rem",
            }}
          >
            Loan Positions
          </div>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
            data-testid="self-loans-list"
          >
            {self.loans.map((loan) => (
              <div
                key={loan.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  overflowWrap: "anywhere",
                  fontSize: "0.85rem",
                  background: "var(--bg-surface-elevated)",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                }}
                data-testid={`loan-${loan.id}`}
              >
                <span>
                  <strong style={{ textTransform: "capitalize" }}>
                    {loan.role === "asset-borrower"
                      ? "Asset borrower"
                      : loan.role === "company-borrower"
                        ? "Company borrower"
                        : loan.role}
                  </strong>{" "}
                  ({loan.counterpartyNickname})
                  {loan.displayName ? ` · ${loan.displayName}` : ""}
                </span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {formatCentsCompact(loan.outstandingPrincipalCents)} @{" "}
                  {formatBps(loan.annualRateBps)}
                  {!isFinal && loan.amountDueCents !== undefined && (
                    <>
                      <br />
                      Due this quarter:{" "}
                      {formatCentsCompact(loan.amountDueCents)}
                    </>
                  )}
                  {loan.status === "in-arrears" && (
                    <>
                      <br />
                      Overdue principal:{" "}
                      {formatCentsCompact(loan.pastDuePrincipalCents ?? 0)};
                      unpaid interest:{" "}
                      {formatCentsCompact(loan.unpaidInterestCents ?? 0)}
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
