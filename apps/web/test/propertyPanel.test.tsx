// @vitest-environment happy-dom

import type { MatchPlayerView } from "@interests/shared";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PropertyPanel } from "../src/components/PropertyPanel";

afterEach(cleanup);
it("reviews authoritative terms, cancels locally and submits the exact selected mortgage without client calculations", async () => {
  const match = {
    round: { activeSpotlightPlayerId: "A" },
    activeTransaction: null,
    self: {
      playerId: "A",
      availableCashCents: 4_000_000,
      propertyManagement: [],
      financialDetails: { properties: [] },
      propertyOffers: [
        {
          catalogueId: "residential-duplex",
          name: "Residential duplex",
          askingPriceCents: 10_000_000,
          scheduledQuarterlyRentCents: 275_000,
          occupancyBps: 9500,
          operatingExpenseRatioBps: 3000,
          quotes: [
            {
              termQuarters: 120,
              creditGrade: "good",
              creditEnvironment: "normal",
              maximumLtvBps: 7500,
              minimumDscrBps: 12000,
              principalCents: 7_500_000,
              rateKind: "variable",
              annualRateBps: 675,
              quarterlyPaymentCents: 145_916,
              feeCents: 200_000,
              assetReserveCents: 145_916,
              personalReserveCents: 700_000,
              cashRequiredCents: 2_845_916,
              canClose: true,
            },
          ],
        },
      ],
    },
  } as unknown as MatchPlayerView;
  const onSendCommand = vi.fn().mockResolvedValue({ ok: true });
  render(
    <PropertyPanel
      match={match}
      isPaused={false}
      onSendCommand={onSendCommand}
    />,
  );
  fireEvent.click(screen.getByText("View cash and mortgage terms"));
  const button = screen.getAllByRole("button", {
    name: "Review variable purchase",
  })[0]!;
  fireEvent.click(button);
  expect(
    screen.getByRole("region", { name: "Review property action" }).textContent,
  ).toContain("Cash required");
  fireEvent.click(screen.getByRole("button", { name: "Cancel review" }));
  expect(onSendCommand).not.toHaveBeenCalled();
  fireEvent.click(button);
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm property action" }),
  );
  const quote = match.self.propertyOffers![0]!.quotes.find(
    (item) => item.rateKind === "variable",
  )!;
  await waitFor(() =>
    expect(onSendCommand).toHaveBeenCalledWith({
      type: "BUY_PROPERTY",
      catalogueId: "residential-duplex",
      principalCents: quote.principalCents,
      rateKind: "variable",
    }),
  );
});

function finaleView(objectiveId: string, status: "eligible" | "ineligible") {
  const base = {
    players: [],
    round: { activeSpotlightPlayerId: "A" },
    activeTransaction: null,
    self: {
      playerId: "A",
      selectedObjectiveId: objectiveId,
      availableCashCents: 4_000_000,
      propertyManagement: [
        {
          assetId: "prop-1",
          displayName: "Duplex",
          cashCents: 0,
          reserveTargetCents: 0,
          payoffCents: 0,
          saleFeeCents: 0,
          netSaleProceedsCents: 5_000_000,
          canSell: true,
          canRenovate: false,
          renovated: false,
          renovationCostCents: 0,
          refinancingQuotes: [],
        },
      ],
      financialDetails: {
        properties: [],
        objectiveEvaluation: { objectiveId, status, checks: [] },
      },
      propertyOffers: [
        {
          catalogueId: "residential-duplex",
          name: "Residential duplex",
          askingPriceCents: 10_000_000,
          scheduledQuarterlyRentCents: 275_000,
          occupancyBps: 9500,
          operatingExpenseRatioBps: 3000,
          quotes: [
            {
              termQuarters: 0,
              creditGrade: "good",
              creditEnvironment: "normal",
              maximumLtvBps: 0,
              minimumDscrBps: 0,
              principalCents: 0,
              rateKind: "fixed",
              annualRateBps: 0,
              quarterlyPaymentCents: 0,
              feeCents: 1,
              assetReserveCents: 1,
              personalReserveCents: 1,
              cashRequiredCents: 1,
              canClose: true,
            },
          ],
        },
      ],
    },
  };
  return base as unknown as MatchPlayerView;
}

function openBuy() {
  fireEvent.click(screen.getByText("View cash and mortgage terms"));
  fireEvent.click(screen.getByRole("button", { name: "Review cash purchase" }));
}

it.each(["property-magnate", "deal-maker"])(
  "offers %s an explicit BUY_PROPERTY finale confirmation beside the ordinary one",
  async (objectiveId) => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    render(
      <PropertyPanel
        match={finaleView(objectiveId, "eligible")}
        isPaused={false}
        onSendCommand={send}
      />,
    );
    openBuy();
    expect(
      screen.getByRole("button", { name: "Confirm property action" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm purchase as Finale" }),
    );
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "PURSUE_FINALE",
        action: {
          type: "BUY_PROPERTY",
          catalogueId: "residential-duplex",
          principalCents: 0,
          rateKind: "fixed",
        },
      }),
    );
  },
);

it("offers only deal-maker a SELL_PROPERTY finale confirmation", async () => {
  const send = vi.fn().mockResolvedValue({ ok: true });
  const { unmount } = render(
    <PropertyPanel
      match={finaleView("deal-maker", "eligible")}
      isPaused={false}
      onSendCommand={send}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Review sale" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm sale as Finale" }),
  );
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({
      type: "PURSUE_FINALE",
      action: { type: "SELL_PROPERTY", assetId: "prop-1" },
    }),
  );
  unmount();
  render(
    <PropertyPanel
      match={finaleView("property-magnate", "eligible")}
      isPaused={false}
      onSendCommand={send}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Review sale" }));
  expect(screen.queryByRole("button", { name: /as Finale/ })).toBeNull();
});

it.each([
  ["property-magnate", "ineligible"],
  ["deal-maker", "ineligible"],
  ["founder", "eligible"],
  ["capital-allocator", "eligible"],
] as const)(
  "hides property finale buttons for %s when %s",
  (objectiveId, status) => {
    render(
      <PropertyPanel
        match={finaleView(objectiveId, status)}
        isPaused={false}
        onSendCommand={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Review sale" }));
    expect(screen.queryByRole("button", { name: /as Finale/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel review" }));
    openBuy();
    expect(screen.queryByRole("button", { name: /as Finale/ })).toBeNull();
  },
);
