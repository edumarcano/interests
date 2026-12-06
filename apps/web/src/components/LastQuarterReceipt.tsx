import type { MatchSelfView } from "@interests/shared";
import {
  formatBps,
  formatCents,
  formatCentsCompact,
  fundShortLabel,
} from "../format";

type Direction = "in" | "out";

function Line({
  label,
  cents,
  direction,
  testId,
}: {
  label: string;
  cents: number;
  direction: Direction;
  testId?: string;
}) {
  return (
    <div className="receipt-line" data-testid={testId}>
      <dt>{label}</dt>
      <dd className={direction === "in" ? "amount-in" : "amount-out"}>
        {formatCents(cents)}
      </dd>
    </div>
  );
}

/**
 * Itemized receipt for the viewer's last settled quarter. Every value is the
 * server-projected amount; nothing here is calculated in the browser.
 */
export function LastQuarterReceipt({ self }: { self: MatchSelfView }) {
  const settlement = self.lastSettlement;
  if (!settlement) {
    return (
      <section
        className="card receipt"
        aria-label="Last quarter receipt"
        data-testid="last-quarter-receipt"
      >
        <h3>Last quarter receipt</h3>
        <p data-testid="receipt-empty">
          No quarter has settled yet. Complete Quarter 1 to see your itemized
          cash receipt.
        </p>
      </section>
    );
  }
  const cash = settlement.cashSummary;
  const markets = settlement.marketRevaluation ?? [];
  const businesses = settlement.businessSettlements ?? [];
  const properties = settlement.propertySettlements ?? [];
  const loans = settlement.loanPayments ?? [];
  const overdueLoans = loans.filter((payment) => payment.unpaidCents > 0);
  const livingArrears = settlement.livingArrearsCents;

  return (
    <section
      className="card receipt"
      aria-label="Last quarter receipt"
      data-testid="last-quarter-receipt"
    >
      <h3>Quarter {settlement.quarter} receipt</h3>

      {cash && (
        <div data-testid="receipt-cash-bridge">
          <div className="receipt-bridge">
            <div>
              <span className="stat-label">Opening cash</span>
              <strong data-testid="receipt-opening-cash">
                {formatCents(cash.openingCashCents)}
              </strong>
            </div>
            <div>
              <span className="stat-label">Net change</span>
              <strong
                className={
                  cash.netCashChangeCents < 0 ? "amount-out" : "amount-in"
                }
                data-testid="receipt-net-change"
              >
                {formatCents(cash.netCashChangeCents, { signed: true })}
              </strong>
            </div>
            <div>
              <span className="stat-label">Closing cash</span>
              <strong data-testid="receipt-closing-cash">
                {formatCents(cash.closingCashCents)}
              </strong>
            </div>
          </div>
          <dl className="receipt-lines" data-testid="receipt-cash-lines">
            {cash.workCompensationCents !== 0 && (
              <Line
                label="Employment and work pay"
                cents={cash.workCompensationCents}
                direction="in"
              />
            )}
            {cash.cashYieldCents !== 0 && (
              <Line
                label="Cash yield"
                cents={cash.cashYieldCents}
                direction="in"
              />
            )}
            {cash.publicMarketDividendsCents !== 0 && (
              <Line
                label="Fund dividends"
                cents={cash.publicMarketDividendsCents}
                direction="in"
              />
            )}
            {cash.businessDistributionsCents !== 0 && (
              <Line
                label="Business distributions"
                cents={cash.businessDistributionsCents}
                direction="in"
              />
            )}
            {cash.propertyDistributionsCents !== 0 && (
              <Line
                label="Property distributions"
                cents={cash.propertyDistributionsCents}
                direction="in"
              />
            )}
            {cash.loanInterestReceivedCents !== 0 && (
              <Line
                label="Loan interest received"
                cents={cash.loanInterestReceivedCents}
                direction="in"
              />
            )}
            {cash.loanPrincipalReceivedCents !== 0 && (
              <Line
                label="Loan principal received"
                cents={cash.loanPrincipalReceivedCents}
                direction="in"
              />
            )}
            {cash.livingExpensesPaidCents !== 0 && (
              <Line
                label="Living expenses paid"
                cents={cash.livingExpensesPaidCents}
                direction="out"
              />
            )}
            {cash.debtServicePaidCents !== 0 && (
              <Line
                label="Loan payments made"
                cents={cash.debtServicePaidCents}
                direction="out"
              />
            )}
          </dl>
        </div>
      )}

      {markets.length > 0 && (
        <div data-testid="receipt-markets">
          <h4>Public markets revaluation</h4>
          <div className="receipt-cards">
            {markets.map((line) => (
              <div
                key={line.instrumentId}
                className="receipt-row"
                data-testid={`receipt-market-${line.instrumentId}`}
              >
                <strong>
                  {line.name || fundShortLabel(line.instrumentId)}
                </strong>
                <span>
                  Opening {formatCentsCompact(line.openingValueCents)} · Return{" "}
                  {formatBps(line.returnBps, { signed: true })}
                </span>
                <span>
                  Price change{" "}
                  {formatCents(line.revaluationChangeCents, { signed: true })} ·
                  Dividend paid {formatCents(line.dividendCents)}
                </span>
                <span>
                  Closing {formatCentsCompact(line.closingValueCents)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(businesses.length > 0 || properties.length > 0) && (
        <div data-testid="receipt-assets">
          <h4>Businesses and properties</h4>
          <div className="receipt-cards">
            {businesses.map((business) => (
              <div
                key={business.assetId}
                className="receipt-row"
                data-testid={`receipt-business-${business.assetId}`}
              >
                <strong>{business.displayName}</strong>
                <span>
                  Your distribution{" "}
                  {formatCents(business.yourDistributionCents)}
                  {business.yourWorkPayCents > 0 &&
                    ` · Work pay ${formatCents(business.yourWorkPayCents)}`}
                </span>
                {business.yourWorkUnpaidCents > 0 && (
                  <span className="amount-out">
                    Unpaid work pay {formatCents(business.yourWorkUnpaidCents)}
                  </span>
                )}
                {business.company && (
                  <span>
                    Company retained{" "}
                    {formatCents(business.company.retainedFromSurplusCents)} ·
                    Closing cash{" "}
                    {formatCents(business.company.closingCashCents)}
                  </span>
                )}
                {business.company &&
                  business.company.closingOperatingArrearsCents > 0 && (
                    <span className="amount-out">
                      Operating shortfall{" "}
                      {formatCents(
                        business.company.closingOperatingArrearsCents,
                      )}{" "}
                      (paid {formatCents(business.company.operatingPaidCents)}{" "}
                      of {formatCents(business.company.operatingDueCents)} due)
                    </span>
                  )}
              </div>
            ))}
            {properties.map((property) => (
              <div
                key={property.assetId}
                className="receipt-row"
                data-testid={`receipt-property-${property.assetId}`}
              >
                <strong>{property.displayName}</strong>
                <span>
                  Rent collected {formatCents(property.collectedRentCents)} of{" "}
                  {formatCents(property.scheduledRentCents)} scheduled ·
                  Occupancy {formatBps(property.occupancyBps, { trim: true })}
                </span>
                <span>
                  Operating costs {formatCents(property.operatingExpensesCents)}{" "}
                  · Debt service {formatCents(property.debtServicePaidCents)} ·
                  Net {formatCents(property.netCashFlowCents, { signed: true })}
                </span>
                <span>
                  Your distribution{" "}
                  {formatCents(property.yourDistributionCents)} · Value change{" "}
                  {formatCents(property.valueChangeCents, { signed: true })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(loans.length > 0 || livingArrears > 0) && (
        <div data-testid="receipt-loans">
          <h4>Loans and arrears</h4>
          <div className="receipt-cards">
            {loans.map((payment) => (
              <div
                key={payment.loanId}
                className="receipt-row"
                data-testid={`receipt-loan-${payment.loanId}`}
              >
                <strong>{payment.displayName}</strong>
                <span>
                  {payment.role === "lender"
                    ? "Scheduled"
                    : "Scheduled payment"}{" "}
                  {formatCents(payment.dueCents)} ·{" "}
                  {payment.role === "lender" ? "Received" : "Paid"}{" "}
                  {formatCents(payment.paidCents)}
                </span>
              </div>
            ))}
          </div>
          {overdueLoans.map((payment) => (
            <p
              key={payment.loanId}
              className="receipt-alert"
              role="status"
              data-testid={`receipt-overdue-${payment.loanId}`}
            >
              {payment.displayName}:{" "}
              {payment.role === "lender"
                ? `${formatCents(payment.unpaidCents)} was not received and is still owed to you.`
                : `${formatCents(payment.unpaidCents)} unpaid and still due. Overdue amounts carry into later quarters.`}
            </p>
          ))}
          {livingArrears > 0 && (
            <p
              className="receipt-alert"
              role="status"
              data-testid="receipt-living-arrears"
            >
              Unpaid living costs: {formatCents(livingArrears)}. They remain due
              in later quarters.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
