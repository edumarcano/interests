import { asAssetId, asLoanId, asPlayerId } from "@interests/shared";
import { describe, expect, it } from "vitest";
import type { AssetBankLoan, PropertyAsset } from "../model/gameState";
import { basisPoints, cents } from "./money";
import { ownershipPpm } from "./ownership";
import { planPropertySettlement } from "./propertySettlement";

const assetId = asAssetId("asset-9");

function mortgage(id: string): AssetBankLoan {
  return {
    id: asLoanId(id),
    kind: "asset-bank-loan",
    borrowerAssetId: assetId,
    leadPlayerId: asPlayerId("A"),
    purpose: "property-mortgage",
    originalPrincipalCents: cents(1_000_000),
    outstandingPrincipalCents: cents(1_000_000),
    annualRateBps: basisPoints(800),
    pricing: { kind: "fixed" },
    scheduledQuarterlyPaymentCents: cents(30_000),
    firstDueQuarter: 2,
    maturityQuarter: 121,
    termQuarters: 120,
    periodsProcessed: 0,
    interestPaidThroughQuarter: 1,
    paymentResetQuarter: 2,
    paymentBasisPrincipalCents: cents(1_000_000),
    principalRepaidCents: cents(0),
    pastDuePrincipalCents: cents(0),
    unpaidInterestCents: cents(0),
    lastProcessedQuarter: 1,
  };
}

describe("property settlement ordering", () => {
  it("services asset mortgages in UTF-16 code-unit loan ID order, independent of locale collation", () => {
    const property: PropertyAsset = {
      id: assetId,
      kind: "property",
      cashCents: cents(0),
      debtServiceReserveCents: cents(0),
      marketValueCents: cents(10_000_000),
      scheduledQuarterlyRentCents: cents(275_000),
      occupancyBps: basisPoints(9_500),
      operatingExpenseRatioBps: basisPoints(3_000),
      ownershipByPlayerPpm: { [asPlayerId("A")]: ownershipPpm(1_000_000) },
    };
    // "loan-B" < "loan-a" by code unit; locale collation orders them the other way.
    const loans = {
      [asLoanId("loan-a")]: mortgage("loan-a"),
      [asLoanId("loan-B")]: mortgage("loan-B"),
    };
    const plan = planPropertySettlement(property, property, 2, loans);
    expect(plan.loanPayments.map((payment) => payment.loanId)).toEqual([
      "loan-B",
      "loan-a",
    ]);
    expect(
      plan.postings
        .filter((posting) => posting.reason === "asset-bank-loan-payment")
        .map((posting) => posting.relatedLoanId),
    ).toEqual(["loan-B", "loan-a"]);
  });
});
