// @vitest-environment happy-dom

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LastQuarterReceipt } from "../src/components/LastQuarterReceipt";
import { makeSelf, makeSettlement } from "./fixtures/playerMatch";

afterEach(cleanup);

it("explains that nothing has settled before Quarter 1 ends", () => {
  render(<LastQuarterReceipt self={makeSelf({ lastSettlement: null })} />);
  expect(screen.getByTestId("last-quarter-receipt")).toBeTruthy();
  expect(screen.getByTestId("receipt-empty").textContent).toBe(
    "No quarter has settled yet. Complete Quarter 1 to see your itemized cash receipt.",
  );
  expect(screen.queryByTestId("receipt-cash-bridge")).toBeNull();
});

it("shows the cash bridge with signed net change and only non-zero categories", () => {
  render(
    <LastQuarterReceipt
      self={makeSelf({ lastSettlement: makeSettlement() })}
    />,
  );
  expect(screen.getByTestId("receipt-opening-cash").textContent).toBe(
    "$10,000.00",
  );
  const net = screen.getByTestId("receipt-net-change");
  expect(net.textContent).toBe("+$2,345.00");
  expect(net.className).toContain("amount-in");
  expect(screen.getByTestId("receipt-closing-cash").textContent).toBe(
    "$12,345.00",
  );
  const lines = within(screen.getByTestId("receipt-cash-lines"));
  expect(lines.getByText("Employment and work pay")).toBeTruthy();
  expect(lines.getByText("Fund dividends")).toBeTruthy();
  expect(lines.getByText("Living expenses paid")).toBeTruthy();
  expect(lines.getByText("Loan payments made")).toBeTruthy();
  expect(lines.queryByText("Property distributions")).toBeNull();
  expect(lines.queryByText("Business distributions")).toBeNull();
});

it("colors a negative net change as a loss", () => {
  const base = makeSettlement();
  render(
    <LastQuarterReceipt
      self={makeSelf({
        lastSettlement: {
          ...base,
          cashSummary: { ...base.cashSummary, netCashChangeCents: -50_000 },
        },
      })}
    />,
  );
  const net = screen.getByTestId("receipt-net-change");
  expect(net.textContent).toBe("-$500.00");
  expect(net.className).toContain("amount-out");
});

it("itemizes public-market revaluation per fund", () => {
  render(
    <LastQuarterReceipt
      self={makeSelf({
        lastSettlement: makeSettlement({
          marketRevaluation: [
            {
              instrumentId: "broad-market-fund",
              name: "Broad Market Fund",
              openingValueCents: 1_000_000,
              returnBps: 250,
              revaluationChangeCents: 25_000,
              dividendCents: 5_000,
              closingValueCents: 1_030_000,
            },
          ],
        }),
      })}
    />,
  );
  const row = screen.getByTestId("receipt-market-broad-market-fund");
  expect(row.textContent).toContain("Broad Market Fund");
  expect(row.textContent).toContain("Opening $10,000");
  expect(row.textContent).toContain("+2.50%");
  expect(row.textContent).toContain("+$250.00");
  expect(row.textContent).toContain("Dividend paid $50.00");
  expect(row.textContent).toContain("Closing $10,300");
});

it("uses human names for businesses, properties and loans and highlights unpaid amounts", () => {
  render(
    <LastQuarterReceipt
      self={makeSelf({
        lastSettlement: makeSettlement({
          livingArrearsCents: 12_345,
          businessSettlements: [
            {
              assetId: "asset-1",
              displayName: "Corner Bakery",
              yourDistributionCents: 50_000,
              yourWorkPayCents: 20_000,
              yourWorkUnpaidCents: 5_000,
              company: {
                operatingDueCents: 100_000,
                operatingPaidCents: 80_000,
                closingOperatingArrearsCents: 20_000,
                retainedFromSurplusCents: 10_000,
                closingCashCents: 90_000,
              },
            },
          ],
          propertySettlements: [
            {
              assetId: "asset-2",
              displayName: "Maple Street Duplex",
              scheduledRentCents: 600_000,
              collectedRentCents: 570_000,
              occupancyBps: 9_500,
              operatingExpensesCents: 150_000,
              debtServicePaidCents: 200_000,
              netCashFlowCents: 220_000,
              valueChangeCents: 10_000,
              endingValueCents: 9_000_000,
              yourDistributionCents: 110_000,
            },
          ],
          loanPayments: [
            {
              loanId: "loan-1",
              displayName: "Bank mortgage — Maple Street Duplex",
              role: "asset-borrower",
              dueCents: 200_000,
              paidCents: 150_000,
              principalPaidCents: 100_000,
              interestPaidCents: 50_000,
              unpaidCents: 50_000,
            },
          ],
        }),
      })}
    />,
  );
  const business = screen.getByTestId("receipt-business-asset-1");
  expect(business.textContent).toContain("Corner Bakery");
  expect(business.textContent).toContain("Your distribution $500.00");
  expect(business.textContent).toContain("Operating shortfall $200.00");
  expect(business.textContent).toContain("Unpaid work pay $50.00");
  const property = screen.getByTestId("receipt-property-asset-2");
  expect(property.textContent).toContain("Maple Street Duplex");
  expect(property.textContent).toContain("Rent collected $5,700.00");
  const loan = screen.getByTestId("receipt-loan-loan-1");
  expect(loan.textContent).toContain("Bank mortgage — Maple Street Duplex");
  expect(loan.textContent).toContain("Scheduled payment $2,000.00");
  expect(loan.textContent).toContain("Paid $1,500.00");
  expect(screen.getByTestId("receipt-overdue-loan-1").textContent).toContain(
    "$500.00 unpaid",
  );
  expect(screen.getByTestId("receipt-living-arrears").textContent).toContain(
    "$123.45",
  );
  // Raw ids never reach the player.
  expect(screen.getByTestId("last-quarter-receipt").textContent).not.toMatch(
    /asset-\d|loan-\d/,
  );
});
