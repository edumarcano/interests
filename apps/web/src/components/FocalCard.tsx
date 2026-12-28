import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  AUCTION_DURATION_MS,
  LOAN_TERM_ROUNDS,
  MAX_ACTIVE_BORROWED_LOANS,
  SECRET_GOALS,
} from "@interests/v2-rules";
import {
  formatCountdownSeconds,
  formatEconomyLabel,
  formatMoney,
  formatSignedMoney,
} from "../format";

interface FocalCardProps {
  snapshot: RoomSnapshot;
  nowMs: number;
  onFundLoan: (loanRequestId: string) => void;
  onOpenLoanSheet: () => void;
  onPassTurn: () => void;
  onLeave: () => void;
}

export function FocalCard({
  snapshot,
  nowMs,
  onFundLoan,
  onOpenLoanSheet,
  onPassTurn,
  onLeave,
}: FocalCardProps) {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null;
  const activePlayer =
    snapshot.players.find((p) => p.id === snapshot.activePlayerId) ?? null;
  const isMyTurn = snapshot.activePlayerId === snapshot.myPlayerId;
  const canRequestLoan =
    (snapshot.phase === "TURN" || snapshot.phase === "AUCTION") &&
    snapshot.openLoanRequest === null &&
    snapshot.round + LOAN_TERM_ROUNDS <= snapshot.maxRounds &&
    (me?.activeLoans.filter((l) => l.borrowerId === me.id).length ?? 0) <
      MAX_ACTIVE_BORROWED_LOANS;

  const openLoan = snapshot.openLoanRequest;
  const loanBorrower = openLoan
    ? snapshot.players.find((p) => p.id === openLoan.borrowerId)
    : null;
  const canFundOpenLoan =
    openLoan !== null &&
    me !== null &&
    openLoan.borrowerId !== me.id &&
    me.cash >= openLoan.principal;

  const loanBanner = openLoan ? (
    <div className="loan-ping" data-testid="loan-ping">
      <div className="loan-ping-text">
        <strong>{loanBorrower?.name ?? "Player"}</strong> asks{" "}
        <span className="mono">{formatMoney(openLoan.principal)}</span> → pay{" "}
        <span className="mono">{formatMoney(openLoan.totalDue)}</span> (R
        {openLoan.dueRound})
      </div>
      {openLoan.borrowerId !== me?.id && (
        <button
          type="button"
          className="loan-ping-btn"
          disabled={!canFundOpenLoan}
          onClick={() => onFundLoan(openLoan.id)}
        >
          Fund {formatMoney(openLoan.principal)}
        </button>
      )}
    </div>
  ) : null;

  if (snapshot.phase === "TURN") {
    const deed = snapshot.focalCard;
    if (!deed) {
      return (
        <>
          {loanBanner}
          <section className="ivory-card" data-testid="focal-card">
            <div className="card-eyebrow-row">
              <span className="type-badge">Deck Empty</span>
              <span className="card-meta">
                {isMyTurn
                  ? "Your turn"
                  : `${activePlayer?.name ?? "Player"}'s turn`}
              </span>
            </div>
            <h2 className="card-title">All deeds are held</h2>
            <p className="card-meta" style={{ margin: 0 }}>
              Trade Index shares or sell a deed from Hand, then pass.
            </p>
          </section>
        </>
      );
    }

    const payout = deed.payouts[snapshot.economy];
    return (
      <>
        {loanBanner}
        <section className="ivory-card" data-testid="focal-card">
          <div className="card-eyebrow-row">
            <span
              className={`type-badge ${deed.kind === "RENTAL" ? "rental" : "business"}`}
            >
              {deed.kind === "RENTAL" ? "Rental Deed" : "Business Deed"}
            </span>
            <span className="card-meta">
              {isMyTurn
                ? "Your turn"
                : `${activePlayer?.name ?? "Player"}'s turn`}
            </span>
          </div>

          <h2 className="card-title">{deed.name}</h2>

          <div className="card-band">
            <div className="stat-block">
              <span className="stat-label">Price</span>
              <span className="stat-value">{formatMoney(deed.cost)}</span>
            </div>
            <div className="stat-block">
              <span className="stat-label">
                {formatEconomyLabel(snapshot.economy)} / Round
              </span>
              <span className="stat-value positive">
                {formatSignedMoney(payout)}
              </span>
            </div>
          </div>

          <div className="card-footer-row">
            <span className="card-meta mono">
              Auction {formatMoney(deed.auctionStartPrice)}
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {isMyTurn && (
                <button
                  type="button"
                  className="quiet-link-btn"
                  onClick={onPassTurn}
                >
                  Pass
                </button>
              )}
              {canRequestLoan && (
                <button
                  type="button"
                  className="quiet-link-btn"
                  onClick={onOpenLoanSheet}
                >
                  Loan
                </button>
              )}
            </div>
          </div>
        </section>
      </>
    );
  }

  if (snapshot.phase === "AUCTION" && snapshot.activeAuction) {
    const auction = snapshot.activeAuction;
    const seller = snapshot.players.find(
      (p) => p.id === auction.sellerPlayerId,
    );
    const highBidder = auction.highBidderId
      ? snapshot.players.find((p) => p.id === auction.highBidderId)
      : null;
    const secondsLeft = formatCountdownSeconds(auction.endsAtMs, nowMs);
    const urgent = secondsLeft <= 3;
    const pct = Math.max(
      0,
      Math.min(100, ((auction.endsAtMs - nowMs) / AUCTION_DURATION_MS) * 100),
    );

    return (
      <>
        {loanBanner}
        <section
          className={`ivory-card ${urgent ? "auction-urgent" : ""}`}
          data-testid="focal-card"
        >
          <div className="card-eyebrow-row">
            <span className="type-badge crunch">Live Auction</span>
            <span className="card-meta">From {seller?.name ?? "Seller"}</span>
          </div>

          <h2 className="card-title">{auction.deed.name}</h2>

          <div className="card-band">
            <div className="stat-block">
              <span className="stat-label">
                {highBidder ? highBidder.name : "Opening Bid"}
              </span>
              <span className="stat-value">
                {formatMoney(auction.currentBid ?? auction.startingBid)}
              </span>
            </div>
            <div className="stat-block">
              <span className="stat-label">
                {formatEconomyLabel(snapshot.economy)} / Round
              </span>
              <span className="stat-value positive">
                {formatSignedMoney(auction.deed.payouts[snapshot.economy])}
              </span>
            </div>
          </div>

          <div className="auction-timer-wrap">
            <div className="auction-timer-row">
              <span className="stat-label">Time Left</span>
              <span
                className={`auction-seconds ${urgent ? "urgent" : ""}`}
                data-testid="auction-seconds"
              >
                {secondsLeft}s
              </span>
            </div>
            <div className="timer-track">
              <div
                className={`timer-fill ${urgent ? "urgent" : ""}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="card-footer-row">
            <span className="card-meta mono">
              Next bid {formatMoney(auction.nextBid)}
            </span>
            {canRequestLoan && (
              <button
                type="button"
                className="quiet-link-btn"
                onClick={onOpenLoanSheet}
              >
                Request Loan
              </button>
            )}
          </div>
        </section>
      </>
    );
  }

  if (snapshot.phase === "ROUND_SLIP" && snapshot.lastRoundSlip) {
    const slip = snapshot.lastRoundSlip;
    const myEntry =
      slip.entries.find((e) => e.playerId === snapshot.myPlayerId) ??
      slip.entries[0];
    const secondsLeft = formatCountdownSeconds(
      snapshot.roundSlipEndsAtMs,
      nowMs,
    );
    const readyCount = snapshot.players.filter((p) => p.ready).length;

    return (
      <section className="ivory-card" data-testid="focal-card">
        <div className="card-eyebrow-row">
          <span className="type-badge">
            Round {slip.round} Slip · {formatEconomyLabel(slip.economy)}
          </span>
          <span className="card-meta mono">{secondsLeft}s</span>
        </div>

        <h2 className="card-title">Payday</h2>

        {myEntry && (
          <div className="slip-lines">
            <div className="slip-line">
              <span>Salary</span>
              <span className="mono">{formatSignedMoney(myEntry.salary)}</span>
            </div>
            <div className="slip-line">
              <span>Asset Payouts</span>
              <span className="mono">
                {formatSignedMoney(
                  myEntry.rentalPayout +
                    myEntry.businessPayout +
                    myEntry.indexDividend,
                )}
              </span>
            </div>
            <div className="slip-line">
              <span>Living Expenses</span>
              <span className="mono">
                {formatSignedMoney(-myEntry.livingCost)}
              </span>
            </div>
            {(myEntry.loansPaid > 0 || myEntry.loansReceived > 0) && (
              <div className="slip-line">
                <span>Loans</span>
                <span className="mono">
                  {formatSignedMoney(myEntry.loansReceived - myEntry.loansPaid)}
                </span>
              </div>
            )}
            {(myEntry.sharesLiquidated > 0 ||
              myEntry.deedsForceSold.length > 0) && (
              <div
                className="slip-line"
                style={{ color: "var(--status-crunch)" }}
              >
                <span>
                  Forced Sale ({myEntry.sharesLiquidated} sh,{" "}
                  {myEntry.deedsForceSold.length}{" "}
                  {myEntry.deedsForceSold.length === 1 ? "deed" : "deeds"})
                </span>
                <span className="mono">
                  {formatSignedMoney(
                    myEntry.shareLiquidationProceeds +
                      myEntry.deedsForceSold.reduce(
                        (sum, item) => sum + item.proceeds,
                        0,
                      ),
                  )}
                </span>
              </div>
            )}
            {myEntry.defaultPenaltyApplied > 0 && (
              <div
                className="slip-line"
                style={{ color: "var(--status-crunch)" }}
              >
                <span>Default Penalty</span>
                <span className="mono">
                  {formatSignedMoney(-myEntry.defaultPenaltyApplied)}
                </span>
              </div>
            )}
            <div className="slip-line total">
              <span>Net Change</span>
              <span className="mono">
                {formatSignedMoney(myEntry.netCashDelta)}
              </span>
            </div>
          </div>
        )}

        <div className="card-footer-row">
          <span className="card-meta">
            Ready {readyCount}/{snapshot.players.length}
          </span>
          <span className="card-meta mono">
            Ending cash {formatMoney(myEntry?.endingCash ?? 0)}
          </span>
        </div>
      </section>
    );
  }

  if (snapshot.phase === "FINISHED" && snapshot.standings) {
    return (
      <section className="ivory-card" data-testid="focal-card">
        <div className="card-eyebrow-row">
          <span className="type-badge rental">Match Complete</span>
          <span className="card-meta">{snapshot.maxRounds} rounds</span>
        </div>

        <h2 className="card-title">Final Podium</h2>

        <div className="podium-list">
          {snapshot.standings.map((row) => {
            const goal = SECRET_GOALS[row.secretGoalId];
            return (
              <div
                key={row.playerId}
                className={`podium-row ${row.isWinner ? "winner" : ""}`}
              >
                <div className="podium-left">
                  <span className="rank-badge">{row.rank}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="podium-name">
                      {row.name}
                      {row.isWinner ? " ★" : ""}
                    </div>
                    <div className="podium-sub">
                      {goal.title}
                      {row.secretGoalAchieved ? " (+$40k)" : " (missed)"}
                    </div>
                  </div>
                </div>
                <span
                  className="mono"
                  style={{ fontWeight: 700, fontSize: 14 }}
                >
                  {formatMoney(row.finalNetWorth)}
                </span>
              </div>
            );
          })}
        </div>

        <button type="button" className="btn-primary" onClick={onLeave}>
          New Room
        </button>
      </section>
    );
  }

  return null;
}
