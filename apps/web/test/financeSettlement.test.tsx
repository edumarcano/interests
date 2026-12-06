// @vitest-environment happy-dom

import type { MatchSelfView, PlayerId } from "@interests/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SelfFinanceSummary } from "../src/components/SelfFinanceSummary";

afterEach(cleanup);
const self: MatchSelfView = {
  playerId: "self" as PlayerId,
  profileId: "small-business-owner",
  offeredObjectiveIds: ["founder", "independent"],
  selectedObjectiveId: "founder",
  cashCents: 0,
  reservedCashCents: 0,
  availableCashCents: 0,
  livingExpenseArrearsCents: 12_345,
  loans: [
    {
      id: "loan-1",
      kind: "player-loan",
      role: "borrower",
      counterpartyNickname: "Lender",
      originalPrincipalCents: 100_000,
      outstandingPrincipalCents: 100_000,
      annualRateBps: 1_000,
      status: "in-arrears",
      amountDueCents: 102_500,
      pastDuePrincipalCents: 50_000,
      unpaidInterestCents: 2_500,
    },
  ],
  lastSettlement: {
    quarter: 3,
    livingDueCents: 40_000,
    livingPaidCents: 27_655,
    livingArrearsCents: 12_345,
    loanPayments: [
      {
        loanId: "loan-1",
        role: "borrower",
        dueCents: 52_500,
        paidCents: 0,
        principalPaidCents: 0,
        interestPaidCents: 0,
        unpaidCents: 52_500,
      },
    ],
  },
};
it("explains a zero payment and unpaid living costs while showing that the quarter advanced", () => {
  render(<SelfFinanceSummary self={self} />);
  expect(screen.getByTestId("last-settlement").textContent).toContain(
    "Q3 settled",
  );
  expect(screen.getByRole("status").textContent).toContain("$123.45");
  expect(screen.getByTestId("settled-loan-loan-1").textContent).toContain(
    "paid $0 of $525 due; $525 remains overdue",
  );
  expect(screen.getByTestId("last-settlement").textContent).toContain(
    "Play continues",
  );
  expect(screen.getByTestId("loan-loan-1").textContent).toContain(
    "Due this quarter: $1,025",
  );
});
it("describes the lender's own missed receipt without showing the debtor's living budget", () => {
  render(
    <SelfFinanceSummary
      self={{
        ...self,
        livingExpenseArrearsCents: 0,
        loans: [],
        lastSettlement: {
          quarter: 3,
          livingDueCents: 0,
          livingPaidCents: 0,
          livingArrearsCents: 0,
          loanPayments: [
            {
              loanId: "loan-1",
              role: "lender",
              dueCents: 52_500,
              paidCents: 0,
              principalPaidCents: 0,
              interestPaidCents: 0,
              unpaidCents: 52_500,
            },
          ],
        },
      }}
    />,
  );
  expect(screen.getByTestId("settled-loan-loan-1").textContent).toContain(
    "received $0 of $525 due",
  );
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByTestId("last-settlement").textContent).not.toContain(
    "$123.45",
  );
});

it("separates work pay, ownership payouts and unpaid company compensation", () => {
  render(
    <SelfFinanceSummary
      self={{
        ...self,
        ownedAssets: [
          {
            id: "company",
            kind: "business",
            annualRevenueCents: 30_000_000,
            annualOperatingProfitCents: 3_000_000,
            enterpriseValueCents: 15_000_000,
            debtPrincipalCents: 6_000_000,
            ownershipPpm: 1_000_000,
            incomeTreatment: "work-and-ownership",
            companyCashCents: 0,
            equityValueCents: 8_100_000,
            payoutQuarter: 2,
            expectedWorkPayCents: 900_000,
            expectedPayoutCents: 0,
            workCompensationArrearsCents: 900_000,
          },
        ],
        lastSettlement: {
          ...self.lastSettlement!,
          workCompensation: [
            {
              assetId: "company",
              dueCents: 900_000,
              paidCents: 0,
              unpaidCents: 900_000,
            },
          ],
        },
      }}
    />,
  );
  expect(screen.getByTestId("owned-asset-company").textContent).toContain(
    "Expected work pay Q2: $9,000",
  );
  expect(screen.getByTestId("owned-asset-company").textContent).toContain(
    "Expected payout Q2: $0",
  );
  expect(screen.getByTestId("work-pay-company").textContent).toContain(
    "received $0 of $9,000 due; $9,000 remains due",
  );
});

it("shows the player's profile and objective by name, never by raw id", () => {
  render(
    <SelfFinanceSummary
      self={{
        ...self,
        profile: { id: "small-business-owner", name: "Small Business Owner" },
        selectedObjective: {
          id: "founder",
          name: "Founder",
          family: "business",
        },
      }}
    />,
  );
  expect(screen.getByTestId("self-profile-id").textContent).toBe(
    "(Small Business Owner)",
  );
  expect(screen.getByTestId("self-selected-objective").textContent).toBe(
    "Objective: Founder",
  );
});

it("falls back to a readable label when names are missing from the view", () => {
  render(<SelfFinanceSummary self={self} />);
  expect(screen.getByTestId("self-profile-id").textContent).toBe(
    "(Small Business Owner)",
  );
  expect(screen.getByTestId("self-selected-objective").textContent).toBe(
    "Objective: Founder",
  );
});

it("renders negative balances with the sign before the dollar sign", () => {
  render(
    <SelfFinanceSummary
      self={{
        ...self,
        cashCents: -50_000,
        availableCashCents: -1_250,
        reservedCashCents: 0,
      }}
    />,
  );
  expect(screen.getByTestId("self-total-cash").textContent).toBe("-$500");
  expect(screen.getByTestId("self-available-cash").textContent).toBe("-$12.50");
});
