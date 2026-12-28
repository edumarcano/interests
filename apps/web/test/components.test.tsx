// @vitest-environment happy-dom
import { PROTOCOL_VERSION, type RoomSnapshot } from "@interests/v2-protocol";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { FocalCard } from "../src/components/FocalCard";
import { EntryView, LobbyRoomView } from "../src/components/LobbyScreen";
import { SheetDrawer } from "../src/components/Sheets";

afterEach(cleanup);

const baseSnapshot: RoomSnapshot = {
  protocolVersion: PROTOCOL_VERSION,
  code: "FELT",
  phase: "TURN",
  round: 2,
  maxRounds: 12,
  economy: "STEADY",
  nextEconomyForecast: "BOOM",
  indexPrice: 10_000,
  indexDividend: 1_000,
  hostPlayerId: "p1",
  activePlayerId: "p1",
  focalCard: {
    cardKind: "DEED",
    instanceId: "rent-duplex-1",
    templateId: "rent-duplex",
    name: "Elm Street Duplex",
    kind: "RENTAL",
    neighborhood: "MIDTOWN",
    cost: 40_000,
    payouts: { BOOM: 9_000, STEADY: 7_000, CRUNCH: 6_000 },
    auctionStartPrice: 24_000,
  },
  activeAuction: null,
  activeBuyout: null,
  openLoanRequest: null,
  lastRoundSlip: null,
  recentLog: [
    { id: 1, round: 1, text: "Match started (3 players, 12 rounds)" },
    { id: 2, round: 2, text: "Bob passed on Downtown Studio" },
  ],
  turnEndsAtMs: 1_700_000_045_000,
  roundSlipEndsAtMs: null,
  deckRemaining: 42,
  discardCount: 5,
  hasTradedIndexThisTurn: false,
  players: [
    {
      id: "p1",
      name: "Alice",
      cash: 50_000,
      deeds: [],
      indexShares: 1,
      activeLoans: [],
      loansCollectedCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      netWorth: 60_000,
      secretGoalId: null,
    },
    {
      id: "p2",
      name: "Bob",
      cash: 45_000,
      deeds: [],
      indexShares: 0,
      activeLoans: [],
      loansCollectedCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      netWorth: 45_000,
      secretGoalId: null,
    },
    {
      id: "p3",
      name: "Carol",
      cash: 50_000,
      deeds: [],
      indexShares: 0,
      activeLoans: [],
      loansCollectedCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      netWorth: 50_000,
      secretGoalId: null,
    },
  ],
  standings: null,
  winnerIds: null,
  myPlayerId: "p1",
  mySecretGoal: {
    id: "landlord",
    title: "Landlord",
    description: "Own at least 3 Rental Deeds",
    bonusAmount: 40_000,
  },
};

describe("Felt & Banknote web components", () => {
  it("submits Create and Join room forms cleanly", () => {
    const onCreate = vi.fn();
    const onJoin = vi.fn();

    render(
      <EntryView
        initialRoomCode=""
        initialDisplayName=""
        submitting={false}
        error={null}
        onCreate={onCreate}
        onJoin={onJoin}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Alex"), {
      target: { value: "Alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Table" }));
    expect(onCreate).toHaveBeenCalledWith("Alice");

    fireEvent.click(screen.getByRole("tab", { name: "Join Room" }));
    fireEvent.change(screen.getByPlaceholderText("ABCD"), {
      target: { value: "felt" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join Table" }));
    expect(onJoin).toHaveBeenCalledWith("FELT", "Alice");
  });

  it("enables Start Match for host when 3–6 players are in the lobby", () => {
    const onStartMatch = vi.fn();
    render(
      <LobbyRoomView
        snapshot={{ ...baseSnapshot, phase: "LOBBY" }}
        isConnected
        muted={false}
        onToggleMute={vi.fn()}
        onStartMatch={onStartMatch}
        onLeave={vi.fn()}
      />,
    );

    expect(screen.getByTestId("room-code").textContent).toBe("FELT");
    fireEvent.click(screen.getByRole("button", { name: "Start Match" }));
    expect(onStartMatch).toHaveBeenCalledOnce();
  });

  it("renders Deed focal card with price, neighborhood pill, pair hint, economy payout, and Pass/Loan actions", () => {
    const onPassTurn = vi.fn();
    const onOpenLoanSheet = vi.fn();
    const snapshotWithPair: RoomSnapshot = {
      ...baseSnapshot,
      players: baseSnapshot.players.map((p) =>
        p.id === "p1"
          ? {
              ...p,
              deeds: [
                {
                  instanceId: "rent-triplex-1",
                  templateId: "rent-triplex",
                  name: "Corner Triplex",
                  kind: "RENTAL",
                  neighborhood: "MIDTOWN",
                  cost: 50_000,
                  payouts: { BOOM: 10_000, STEADY: 8_000, CRUNCH: 7_000 },
                  auctionStartPrice: 30_000,
                },
              ],
            }
          : p,
      ),
    };
    render(
      <FocalCard
        snapshot={snapshotWithPair}
        nowMs={1_700_000_000_000}
        selectedDipShares={1}
        onSelectDipShares={vi.fn()}
        selectedNeighborhood="DOWNTOWN"
        onSelectNeighborhood={vi.fn()}
        selectedBuyoutTarget={null}
        onSelectBuyoutTarget={vi.fn()}
        onFundLoan={vi.fn()}
        onOpenLoanSheet={onOpenLoanSheet}
        onPassTurn={onPassTurn}
        onLeave={vi.fn()}
      />,
    );

    expect(screen.getByText("Elm Street Duplex")).toBeTruthy();
    expect(screen.getByText("Midtown")).toBeTruthy();
    expect(
      screen.getByText("Completes your Midtown pair (+$3k/deed/rd)"),
    ).toBeTruthy();
    expect(screen.getByText("$40k")).toBeTruthy();
    expect(screen.getByText("+$7k")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pass" }));
    expect(onPassTurn).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Loan" }));
    expect(onOpenLoanSheet).toHaveBeenCalledOnce();
  });

  it("renders Table Log sheet newest-first and Event cards cleanly", () => {
    const eventSnap: RoomSnapshot = {
      ...baseSnapshot,
      focalCard: {
        cardKind: "EVENT",
        instanceId: "evt-street-fair-1",
        eventId: "evt-street-fair",
        headline: "Street Festival",
        categoryLabel: "Table Windfall",
        description:
          "Every player collects +$6k per Business Deed owned right now.",
        interactive: false,
      },
    };
    render(
      <FocalCard
        snapshot={eventSnap}
        nowMs={1_700_000_000_000}
        selectedDipShares={1}
        onSelectDipShares={vi.fn()}
        selectedNeighborhood="DOWNTOWN"
        onSelectNeighborhood={vi.fn()}
        selectedBuyoutTarget={null}
        onSelectBuyoutTarget={vi.fn()}
        onFundLoan={vi.fn()}
        onOpenLoanSheet={vi.fn()}
        onPassTurn={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByText("Street Festival")).toBeTruthy();
    expect(screen.getByText("Table Windfall")).toBeTruthy();

    cleanup();
    render(
      <SheetDrawer
        sheet="log"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Table Log" })).toBeTruthy();
    expect(screen.getByText("Bob passed on Downtown Studio")).toBeTruthy();
    expect(
      screen.getByText("Match started (3 players, 12 rounds)"),
    ).toBeTruthy();
  });

  it("renders Hand drawer with multi-share Index stepper, Escape dismissal, and 1-tap loan presets", () => {
    const onTradeIndex = vi.fn();
    const onRequestLoan = vi.fn();
    const onClose = vi.fn();

    render(
      <SheetDrawer
        sheet="hand"
        snapshot={baseSnapshot}
        onClose={onClose}
        onTradeIndex={onTradeIndex}
        onSellDeed={vi.fn()}
        onRequestLoan={onRequestLoan}
      />,
    );

    // Starts at 1 with decrease disabled
    expect(
      (
        screen.getByRole("button", {
          name: "Decrease shares",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Step up to 3 shares (Sell disabled since player only owns 1 share)
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("3");
    expect(
      (screen.getByRole("button", { name: /Sell 3/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Buy 3/ }));
    expect(onTradeIndex).toHaveBeenCalledWith(3);
    expect(screen.getByTestId("index-qty").textContent).toBe("1");

    // Escape closes even when focus is on window/document
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /\$25k/ }));
    expect(onRequestLoan).toHaveBeenCalledWith(25_000);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("resets Index stepper when switching sheets and steps relative to clampedQty after maxQty shrinks", () => {
    const { rerender } = render(
      <SheetDrawer
        sheet="hand"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
      />,
    );

    // Increase to 4 (maxQty = 5 with cash 50_000 and indexPrice 10_000)
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("4");

    // Shrink maxQty to 2 (cash 20_000, indexShares 1) -> clampedQty shows 2
    const shrunkSnapshot: RoomSnapshot = {
      ...baseSnapshot,
      players: baseSnapshot.players.map((p) =>
        p.id === "p1" ? { ...p, cash: 20_000, indexShares: 1 } : p,
      ),
    };
    rerender(
      <SheetDrawer
        sheet="hand"
        snapshot={shrunkSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
      />,
    );
    expect(screen.getByTestId("index-qty").textContent).toBe("2");

    // Stepping down decrements from clampedQty (2 -> 1), not stale tradeQty (4 -> 3)
    fireEvent.click(screen.getByRole("button", { name: "Decrease shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("1");

    // Step back up to 2, switch sheet away and back -> resets to 1 even after cash recovers
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("2");

    rerender(
      <SheetDrawer
        sheet="table"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
      />,
    );
    rerender(
      <SheetDrawer
        sheet="hand"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
      />,
    );
    expect(screen.getByTestId("index-qty").textContent).toBe("1");
  });

  it("catches render crashes in ErrorBoundary and offers Reload and Reset Saved Room", () => {
    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const reloadSpy = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    });
    window.localStorage.setItem(
      "interests.v2.session",
      JSON.stringify({
        code: "OLD1",
        playerId: "p1",
        seatToken: "tok",
        displayName: "Alice",
      }),
    );

    function Crasher(): never {
      throw new Error("boom");
    }

    render(
      <ErrorBoundary>
        <Crasher />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset Saved Room" }));
    expect(window.localStorage.getItem("interests.v2.session")).toBeNull();
    expect(reloadSpy).toHaveBeenCalledOnce();
    consoleSpy.mockRestore();
  });
});
