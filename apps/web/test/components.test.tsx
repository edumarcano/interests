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
  publicFocalSummary: "Alice is reviewing a Midtown Rental…",
  publicEventCard: null,
  activeAuction: null,
  activeBuyout: null,
  lastReveal: null,
  openLoanRequest: null,
  lastRoundSlip: null,
  recentLog: [
    {
      id: 1,
      round: 1,
      category: "ROUND",
      text: "Match started (3 players, 12 rounds)",
    },
    {
      id: 2,
      round: 2,
      category: "INSPECT",
      text: "Alice inspected an asset ($5k)",
    },
  ],
  deckRemaining: 42,
  discardCount: 5,
  hasTradedIndexThisTurn: false,
  players: [
    {
      id: "p1",
      name: "Alice",
      cashTier: "MID",
      deeds: [],
      frozenDeedIds: [],
      indexShares: 1,
      activeLoans: [],
      loansCollectedCount: 0,
      auctionsWonCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      secretGoalId: null,
    },
    {
      id: "p2",
      name: "Bob",
      cashTier: "LOW",
      deeds: [],
      frozenDeedIds: [],
      indexShares: 0,
      activeLoans: [],
      loansCollectedCount: 0,
      auctionsWonCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      secretGoalId: null,
    },
    {
      id: "p3",
      name: "Carol",
      cashTier: "HIGH",
      deeds: [],
      frozenDeedIds: [],
      indexShares: 0,
      activeLoans: [],
      loansCollectedCount: 0,
      auctionsWonCount: 0,
      defaultPenalties: 0,
      connected: true,
      ready: false,
      secretGoalId: null,
    },
  ],
  standings: null,
  winnerIds: null,
  myPlayerId: "p1",
  myCash: 40_000,
  myNetWorth: 50_000,
  myOfferedGoals: null,
  mySecretGoal: {
    id: "auction-shark",
    title: "Auction Shark",
    description: "Win at least 3 Sealed-Bid Auctions during the match",
    bonusAmount: 40_000,
  },
  myPrivateDeed: {
    instanceId: "rent-duplex-1",
    templateId: "rent-duplex",
    name: "Elm Street Duplex",
    kind: "RENTAL",
    neighborhood: "MIDTOWN",
    cost: 40_000,
    payouts: { BOOM: 6_000, STEADY: 4_000, RECESSION: 2_000 },
    auctionStartPrice: 20_000,
  },
  myInspectedCondition: null,
  myDeedConditions: {},
  myRoundSlip: null,
  myAuctionSubmission: null,
};

function renderFocal(snapshot: RoomSnapshot, overrides = {}) {
  return render(
    <FocalCard
      snapshot={snapshot}
      nowMs={1_700_000_000_000}
      selectedDipShares={1}
      onSelectDipShares={vi.fn()}
      selectedNeighborhood="DOWNTOWN"
      onSelectNeighborhood={vi.fn()}
      selectedRenovationDeedId={null}
      onSelectRenovationDeedId={vi.fn()}
      selectedBuyoutTarget={null}
      onSelectBuyoutTarget={vi.fn()}
      sealedBidAmount={20_000}
      onChangeSealedBid={vi.fn()}
      onSelectGoal={vi.fn()}
      onInspectDeed={vi.fn()}
      onFundLoan={vi.fn()}
      onOpenLoanSheet={vi.fn()}
      onLeave={vi.fn()}
      {...overrides}
    />,
  );
}

describe("Felt & Banknote v0.1.0 web components", () => {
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

  it("renders Lobby How to Play card with zero emojis and enables Start Match", () => {
    const onStartMatch = vi.fn();
    const { container } = render(
      <LobbyRoomView
        snapshot={{ ...baseSnapshot, phase: "LOBBY" }}
        isConnected
        muted={false}
        onToggleMute={vi.fn()}
        onStartMatch={onStartMatch}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByText("How to Play")).toBeTruthy();
    expect(screen.getByTestId("room-code").textContent).toBe("FELT");
    expect(
      /\p{Extended_Pictographic}|[\u2600-\u27BF]/u.test(
        container.textContent ?? "",
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Start Match" }));
    expect(onStartMatch).toHaveBeenCalledOnce();
  });

  it("renders private Asset card with $5k Inspect button, Hidden Gem stamp, and neighborhood pair hint", () => {
    const onInspectDeed = vi.fn();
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
                  payouts: { BOOM: 7_000, STEADY: 5_000, RECESSION: 3_000 },
                  auctionStartPrice: 25_000,
                },
              ],
            }
          : p,
      ),
    };
    const { rerender } = renderFocal(snapshotWithPair, { onInspectDeed });
    expect(screen.getByText("Elm Street Duplex")).toBeTruthy();
    expect(
      screen.getByText("Completes your Midtown pair (+$2k/asset/rd)"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("inspect-btn"));
    expect(onInspectDeed).toHaveBeenCalledOnce();

    rerender(
      <FocalCard
        snapshot={{ ...snapshotWithPair, myInspectedCondition: "GEM" }}
        nowMs={1_700_000_000_000}
        selectedDipShares={1}
        onSelectDipShares={vi.fn()}
        selectedNeighborhood="DOWNTOWN"
        onSelectNeighborhood={vi.fn()}
        selectedRenovationDeedId={null}
        onSelectRenovationDeedId={vi.fn()}
        selectedBuyoutTarget={null}
        onSelectBuyoutTarget={vi.fn()}
        sealedBidAmount={20_000}
        onChangeSealedBid={vi.fn()}
        onSelectGoal={vi.fn()}
        onInspectDeed={vi.fn()}
        onFundLoan={vi.fn()}
        onOpenLoanSheet={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByTestId("inspect-result").textContent).toContain(
      "Hidden Gem",
    );
  });

  it("renders rival private-turn status card without leaking asset name", () => {
    renderFocal({
      ...baseSnapshot,
      myPlayerId: "p2",
      myPrivateDeed: null,
      activePlayerId: "p1",
    });
    expect(
      screen.getByText("Alice is reviewing a Midtown Rental…"),
    ).toBeTruthy();
    expect(screen.queryByText("Elm Street Duplex")).toBeNull();
  });

  it("renders GOAL_SELECT card and lets player pick 1 of 2 goals", () => {
    const onSelectGoal = vi.fn();
    renderFocal(
      {
        ...baseSnapshot,
        phase: "GOAL_SELECT",
        mySecretGoal: null,
        myOfferedGoals: [
          {
            id: "district-mogul",
            title: "District Mogul",
            description: "Own strictly more Assets in any Neighborhood",
            bonusAmount: 40_000,
          },
          {
            id: "cash-king",
            title: "Cash King",
            description: "Most liquid Cash and $0 debt",
            bonusAmount: 40_000,
          },
        ],
      },
      { onSelectGoal },
    );
    fireEvent.click(screen.getByTestId("goal-option-cash-king"));
    expect(onSelectGoal).toHaveBeenCalledWith("cash-king");
  });

  it("renders grouped Table Log, Table cash tiers (hiding rival cash), and Rules sheet", () => {
    const { rerender } = render(
      <SheetDrawer
        sheet="log"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
      />,
    );
    expect(screen.getByText("— Round 2 —")).toBeTruthy();
    expect(screen.getByText("— Round 1 —")).toBeTruthy();

    rerender(
      <SheetDrawer
        sheet="table"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
      />,
    );
    expect(screen.getByText("Cash $40k · 0 assets · 1 sh")).toBeTruthy();
    expect(screen.getAllByText("Low").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("High").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("button", { name: "Skip Active Turn" }),
    ).toBeTruthy();

    rerender(
      <SheetDrawer
        sheet="rules"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
      />,
    );
    expect(screen.getByText("The 6 Secret Goals (+$40k)")).toBeTruthy();
  });

  it("resets Index stepper when switching sheets and steps relative to clampedQty", () => {
    const { rerender } = render(
      <SheetDrawer
        sheet="hand"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("4");

    rerender(
      <SheetDrawer
        sheet="hand"
        snapshot={{ ...baseSnapshot, myCash: 20_000 }}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
      />,
    );
    expect(screen.getByTestId("index-qty").textContent).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Decrease shares" }));
    expect(screen.getByTestId("index-qty").textContent).toBe("1");

    rerender(
      <SheetDrawer
        sheet="table"
        snapshot={baseSnapshot}
        onClose={vi.fn()}
        onTradeIndex={vi.fn()}
        onSellDeed={vi.fn()}
        onRequestLoan={vi.fn()}
        onHostForceAdvance={vi.fn()}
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
        onHostForceAdvance={vi.fn()}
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
