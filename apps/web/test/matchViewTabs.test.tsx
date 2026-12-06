// @vitest-environment happy-dom

import type { CommandAckResult, PlayerCommand } from "@interests/shared";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MatchView } from "../src/components/MatchView";
import {
  makeMatch,
  makeSelf,
  makeSettlement,
  P2,
} from "./fixtures/playerMatch";

afterEach(cleanup);

const accepted: CommandAckResult = {
  ok: true,
  commandId: "c1",
  outcome: "ACCEPTED",
  revision: 6,
};

function mount(
  match = makeMatch(),
  options: {
    pauseReasons?: readonly "DISCONNECTED_MEMBER"[];
    send?: (command: PlayerCommand) => Promise<CommandAckResult>;
  } = {},
) {
  const send = options.send ?? vi.fn().mockResolvedValue(accepted);
  const view = render(
    <MatchView
      match={match}
      presence={null}
      pauseReasons={options.pauseReasons ?? []}
      isHost={true}
      onSendCommand={send}
      onResumeRoom={async () => ({ ok: true, data: {} as never })}
    />,
  );
  return { send, ...view };
}

const tabIds = ["turn", "finances", "portfolio", "objective", "table"] as const;

it("renders an accessible five-tab list with Turn & Deals selected first", () => {
  mount();
  expect(screen.getByRole("tablist")).toBeTruthy();
  const tabs = screen.getAllByRole("tab");
  expect(tabs).toHaveLength(5);
  for (const id of tabIds) {
    expect(screen.getByTestId(`player-tab-${id}`).getAttribute("role")).toBe(
      "tab",
    );
  }
  expect(
    screen.getByTestId("player-tab-turn").getAttribute("aria-selected"),
  ).toBe("true");
  expect(screen.getByRole("tabpanel").getAttribute("data-testid")).toBe(
    "player-panel-turn",
  );
  expect(screen.getByTestId("spotlight-view")).toBeTruthy();
});

it("keeps one sticky header with quarter, turn badge, cash and Pass Spotlight", async () => {
  const { send } = mount(
    makeMatch({
      self: makeSelf({
        cashCents: 5_000_000,
        reservedCashCents: 250_000,
        availableCashCents: 4_750_000,
      }),
    }),
  );
  const header = screen.getByTestId("player-sticky-header");
  expect(header.style.position).toBe("sticky");
  expect(header.style.zIndex).toBe("20");
  expect(within(header).getByTestId("header-quarter").textContent).toBe(
    "Quarter 1",
  );
  expect(within(header).getByTestId("header-turn-badge").textContent).toBe(
    "Your Turn",
  );
  expect(within(header).getByTestId("header-available-cash").textContent).toBe(
    "$47,500.00",
  );
  expect(within(header).getByTestId("header-reserved-cash").textContent).toBe(
    "$2,500.00 reserved",
  );
  expect(screen.getAllByTestId("pass-spotlight-btn")).toHaveLength(1);
  fireEvent.click(screen.getByTestId("pass-spotlight-btn"));
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({ type: "PASS_SPOTLIGHT" }),
  );
});

it("hides Pass Spotlight off-turn, while paused and during an open deal, and omits an empty reserved pill", () => {
  const offTurn = makeMatch({
    round: {
      stage: "spotlight",
      spotlightOrder: [P2, P2, P2, P2],
      activeSpotlightPlayerId: P2,
      spotlightsCompleted: 1,
    },
  });
  const { unmount } = mount(offTurn);
  expect(screen.getByTestId("header-turn-badge").textContent).toBe(
    "Bob's Turn",
  );
  expect(screen.queryByTestId("pass-spotlight-btn")).toBeNull();
  expect(screen.queryByTestId("header-reserved-cash")).toBeNull();
  unmount();

  const paused = mount(makeMatch(), { pauseReasons: ["DISCONNECTED_MEMBER"] });
  expect(screen.queryByTestId("pass-spotlight-btn")).toBeNull();
  expect(screen.getByTestId("pause-banner")).toBeTruthy();
  paused.unmount();

  mount(makeMatch({ hasActiveTransaction: true }));
  expect(screen.queryByTestId("pass-spotlight-btn")).toBeNull();
});

it("shows Round Start in the header and no header outside an active round", () => {
  const { unmount } = mount(
    makeMatch({
      round: {
        stage: "round-start",
        spotlightOrder: [P2, P2, P2, P2],
        activeSpotlightPlayerId: null,
        spotlightsCompleted: 0,
      },
    }),
  );
  expect(screen.getByTestId("header-turn-badge").textContent).toBe(
    "Round Start",
  );
  expect(screen.getByTestId("round-start-view")).toBeTruthy();
  unmount();
  mount(makeMatch({ phase: "objective-choosing", round: null }));
  expect(screen.queryByTestId("player-sticky-header")).toBeNull();
  expect(screen.getByTestId("objective-selection-view")).toBeTruthy();
});

it("switches across all five tabs and shows each section's content", () => {
  mount(
    makeMatch({
      self: makeSelf({
        lastSettlement: makeSettlement(),
        ownedAssets: [
          {
            id: "asset-1",
            displayName: "Corner Bakery",
            kind: "business",
            annualRevenueCents: 0,
            annualOperatingProfitCents: 0,
            enterpriseValueCents: 10_000_000,
            debtPrincipalCents: 0,
            ownershipPpm: 1_000_000,
            pendingExpansionCents: 500_000,
            pendingExpansionEffectiveQuarter: 3,
            pendingExpansionAnnualProfitCents: 100_000,
          },
        ],
      }),
    }),
  );
  // Turn: the active tab shows the turn card; other tab contents are not visible.
  expect(screen.queryByTestId("last-quarter-receipt")).toBeNull();

  fireEvent.click(screen.getByTestId("player-tab-finances"));
  expect(
    screen.getByTestId("player-tab-finances").getAttribute("aria-selected"),
  ).toBe("true");
  expect(screen.getByTestId("last-quarter-receipt")).toBeTruthy();
  expect(screen.getByTestId("self-finance-summary")).toBeTruthy();
  expect(screen.getByTestId("pending-expansion-asset-1").textContent).toContain(
    "Pending expansion $5,000",
  );
  // The receipt replaces the legacy settlement lines on this tab.
  expect(screen.queryByTestId("last-settlement")).toBeNull();

  fireEvent.click(screen.getByTestId("player-tab-portfolio"));
  expect(screen.getByTestId("property-panel")).toBeTruthy();
  expect(
    screen.getByTestId("portfolio-pending-expansion-asset-1").textContent,
  ).toContain("effective Q3");
  expect(screen.getByTestId("expansion-cap-hint").textContent).toContain(
    "Up to max($10,000, 25% EV) per quarter",
  );

  fireEvent.click(screen.getByTestId("player-tab-objective"));
  expect(screen.getByTestId("player-panel-objective").hidden).toBe(false);
  expect(
    screen.getByRole("heading", { name: "Your private finances" }),
  ).toBeTruthy();

  fireEvent.click(screen.getByTestId("player-tab-table"));
  expect(screen.getByTestId("spotlight-order-panel")).toBeTruthy();
  expect(screen.getByTestId("spotlight-seat-p1").textContent).toContain(
    "(You)",
  );
  expect(screen.getByTestId("active-spotlight-badge")).toBeTruthy();

  fireEvent.click(screen.getByTestId("player-tab-turn"));
  expect(screen.getByTestId("spotlight-view")).toBeTruthy();
  // Portfolio drafts stay mounted but hidden when another tab is active.
  expect(screen.getByTestId("player-panel-portfolio").hidden).toBe(true);
});

it("supports arrow-key navigation between tabs", () => {
  mount();
  fireEvent.keyDown(screen.getByTestId("player-tab-turn"), {
    key: "ArrowRight",
  });
  expect(
    screen.getByTestId("player-tab-finances").getAttribute("aria-selected"),
  ).toBe("true");
  fireEvent.keyDown(screen.getByTestId("player-tab-finances"), {
    key: "End",
  });
  expect(
    screen.getByTestId("player-tab-table").getAttribute("aria-selected"),
  ).toBe("true");
});

it("shows the Q1 empty receipt state in the Finances tab", () => {
  mount();
  fireEvent.click(screen.getByTestId("player-tab-finances"));
  expect(screen.getByTestId("receipt-empty")).toBeTruthy();
});

it("pins an open deal above the tabs so it stays visible on every tab", () => {
  mount(
    makeMatch({
      self: makeSelf({
        ownedAssets: [
          {
            id: "asset-1",
            displayName: "Corner Bakery",
            kind: "business",
            annualRevenueCents: 0,
            annualOperatingProfitCents: 0,
            enterpriseValueCents: 10_000_000,
            debtPrincipalCents: 0,
            ownershipPpm: 1_000_000,
            pendingExpansionCents: 0,
            pendingExpansionEffectiveQuarter: null,
            pendingExpansionAnnualProfitCents: 0,
          },
        ],
      }),
      businessAuction: {
        id: "auction-1",
        assetId: "asset-1",
        sellerPlayerId: P2,
        ownershipPpm: 250_000,
        minimumBidCents: 100_000,
        responsesReceived: 0,
        responsesRequired: 3,
        ownResponse: null,
      },
    }),
  );
  for (const id of tabIds) {
    fireEvent.click(screen.getByTestId(`player-tab-${id}`));
    const pinned = within(screen.getByTestId("pinned-deals"));
    expect(
      pinned.getByRole("region", { name: "Public stake auction" }),
    ).toBeTruthy();
    // It is a single instance: the Portfolio launcher yields to the pinned deal.
    expect(
      screen.getAllByRole("region", { name: "Public stake auction" }),
    ).toHaveLength(1);
  }
});
