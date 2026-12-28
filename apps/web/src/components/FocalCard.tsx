import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  AUCTION_DURATION_MS,
  BUYOUT_DURATION_MS,
  BUYOUT_PREMIUM,
  FLASH_DIP_MAX_SHARES,
  FLASH_DIP_PRICE,
  LOAN_TERM_ROUNDS,
  MAX_ACTIVE_BORROWED_LOANS,
  NEIGHBORHOOD_LABELS,
  NEIGHBORHOODS,
  type Neighborhood,
  SECRET_GOALS,
} from "@interests/v2-rules";
import {
  formatCountdownSeconds,
  formatEconomyLabel,
  formatMoney,
  formatSignedMoney,
} from "../format";

export interface BuyoutTargetChoice {
  playerId: string;
  playerName: string;
  deedId: string;
  deedName: string;
  neighborhood: Neighborhood;
  offerPrice: number;
  affordable: boolean;
}

interface FocalCardProps {
  snapshot: RoomSnapshot;
  nowMs: number;
  selectedDipShares: number;
  onSelectDipShares: (shares: number) => void;
  selectedNeighborhood: Neighborhood;
  onSelectNeighborhood: (neighborhood: Neighborhood) => void;
  selectedBuyoutTarget: { targetPlayerId: string; deedId: string } | null;
  onSelectBuyoutTarget: (
    target: { targetPlayerId: string; deedId: string } | null,
  ) => void;
  onFundLoan: (loanRequestId: string) => void;
  onOpenLoanSheet: () => void;
  onPassTurn: () => void;
  onLeave: () => void;
}

function getNeighborhoodHint(
  ownedInNeighborhood: number,
  neighborhood: Neighborhood,
): string | null {
  const label = NEIGHBORHOOD_LABELS[neighborhood];
  if (ownedInNeighborhood === 1) {
    return `Completes your ${label} pair (+$3k/deed/rd)`;
  }
  if (ownedInNeighborhood >= 2) {
    return `Expands your ${label} set (+$3k/deed/rd)`;
  }
  return null;
}

export function getBuyoutTargetChoices(
  snapshot: RoomSnapshot,
  attackerCash: number,
): BuyoutTargetChoice[] {
  const choices: BuyoutTargetChoice[] = [];
  for (const player of snapshot.players) {
    if (player.id === snapshot.myPlayerId) continue;
    for (const deed of player.deeds) {
      const offerPrice = deed.cost + BUYOUT_PREMIUM;
      choices.push({
        playerId: player.id,
        playerName: player.name,
        deedId: deed.instanceId,
        deedName: deed.name,
        neighborhood: deed.neighborhood,
        offerPrice,
        affordable: attackerCash >= offerPrice,
      });
    }
  }
  return choices;
}

export function FocalCard({
  snapshot,
  nowMs,
  selectedDipShares,
  onSelectDipShares,
  selectedNeighborhood,
  onSelectNeighborhood,
  selectedBuyoutTarget,
  onSelectBuyoutTarget,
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
    const card = snapshot.focalCard;
    if (!card) {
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

    if (card.cardKind === "EVENT") {
      const buyoutChoices =
        card.eventId === "evt-buyout-offer"
          ? getBuyoutTargetChoices(snapshot, me?.cash ?? 0)
          : [];

      return (
        <>
          {loanBanner}
          <section className="ivory-card event-card" data-testid="focal-card">
            <div className="card-eyebrow-row">
              <span className="type-badge event">{card.categoryLabel}</span>
              <span className="card-meta">
                {isMyTurn
                  ? "Your turn"
                  : `${activePlayer?.name ?? "Player"}'s turn`}
              </span>
            </div>

            <h2 className="card-title">{card.headline}</h2>
            <p className="event-desc">{card.description}</p>

            {isMyTurn && card.eventId === "evt-flash-dip" && (
              <div className="event-choice-row">
                {Array.from(
                  { length: FLASH_DIP_MAX_SHARES },
                  (_, idx) => idx + 1,
                ).map((shares) => {
                  const cost = shares * FLASH_DIP_PRICE;
                  const affordable = (me?.cash ?? 0) >= cost;
                  return (
                    <button
                      key={shares}
                      type="button"
                      className={`inline-btn ${selectedDipShares === shares ? "accent" : ""}`}
                      disabled={!affordable}
                      onClick={() => onSelectDipShares(shares)}
                    >
                      {shares} sh · {formatMoney(cost)}
                    </button>
                  );
                })}
              </div>
            )}

            {isMyTurn && card.eventId === "evt-district-grant" && (
              <div className="event-choice-row">
                {NEIGHBORHOODS.map((n) => {
                  const owned =
                    me?.deeds.filter((d) => d.neighborhood === n).length ?? 0;
                  return (
                    <button
                      key={n}
                      type="button"
                      className={`inline-btn ${selectedNeighborhood === n ? "accent" : ""}`}
                      onClick={() => onSelectNeighborhood(n)}
                    >
                      {NEIGHBORHOOD_LABELS[n]} ({owned})
                    </button>
                  );
                })}
              </div>
            )}

            {isMyTurn && card.eventId === "evt-buyout-offer" && (
              <div className="buyout-target-list">
                {buyoutChoices.length === 0 ? (
                  <div className="card-meta">
                    No rival deeds yet — skip for +$10k Finder&apos;s Fee.
                  </div>
                ) : (
                  buyoutChoices.map((choice) => {
                    const isSelected =
                      selectedBuyoutTarget?.targetPlayerId ===
                        choice.playerId &&
                      selectedBuyoutTarget?.deedId === choice.deedId;
                    return (
                      <button
                        key={`${choice.playerId}-${choice.deedId}`}
                        type="button"
                        className={`buyout-target-btn ${isSelected ? "selected" : ""}`}
                        disabled={!choice.affordable}
                        onClick={() =>
                          onSelectBuyoutTarget(
                            isSelected
                              ? null
                              : {
                                  targetPlayerId: choice.playerId,
                                  deedId: choice.deedId,
                                },
                          )
                        }
                      >
                        <span style={{ fontWeight: 600 }}>
                          {choice.playerName} · {choice.deedName}
                        </span>
                        <span className="mono">
                          {formatMoney(choice.offerPrice)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {canRequestLoan && card.interactive && (
              <div className="card-footer-row">
                <span className="card-meta">Event card</span>
                <button
                  type="button"
                  className="quiet-link-btn"
                  onClick={onOpenLoanSheet}
                >
                  Loan
                </button>
              </div>
            )}
          </section>
        </>
      );
    }

    const deed = card;
    const payout = deed.payouts[snapshot.economy];
    const ownedInNeighborhood =
      me?.deeds.filter((d) => d.neighborhood === deed.neighborhood).length ?? 0;
    const setHint = getNeighborhoodHint(ownedInNeighborhood, deed.neighborhood);

    return (
      <>
        {loanBanner}
        <section className="ivory-card" data-testid="focal-card">
          <div className="card-eyebrow-row">
            <div className="badge-group">
              <span
                className={`type-badge ${deed.kind === "RENTAL" ? "rental" : "business"}`}
              >
                {deed.kind === "RENTAL" ? "Rental" : "Business"}
              </span>
              <span
                className={`type-badge neighborhood ${deed.neighborhood.toLowerCase()}`}
              >
                {NEIGHBORHOOD_LABELS[deed.neighborhood]}
              </span>
            </div>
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

          {setHint && (
            <div className="neighborhood-hint" data-testid="neighborhood-hint">
              {setHint}
            </div>
          )}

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

  if (snapshot.phase === "BUYOUT" && snapshot.activeBuyout) {
    const buyout = snapshot.activeBuyout;
    const attacker = snapshot.players.find((p) => p.id === buyout.attackerId);
    const target = snapshot.players.find((p) => p.id === buyout.targetPlayerId);
    const secondsLeft = formatCountdownSeconds(buyout.endsAtMs, nowMs);
    const urgent = secondsLeft <= 3;
    const pct = Math.max(
      0,
      Math.min(100, ((buyout.endsAtMs - nowMs) / BUYOUT_DURATION_MS) * 100),
    );

    return (
      <section
        className={`ivory-card ${urgent ? "auction-urgent" : ""}`}
        data-testid="focal-card"
      >
        <div className="card-eyebrow-row">
          <div className="badge-group">
            <span className="type-badge crunch">Hostile Buyout</span>
            <span
              className={`type-badge neighborhood ${buyout.deed.neighborhood.toLowerCase()}`}
            >
              {NEIGHBORHOOD_LABELS[buyout.deed.neighborhood]}
            </span>
          </div>
          <span className="card-meta">
            {attacker?.name ?? "Rival"} → {target?.name ?? "Owner"}
          </span>
        </div>

        <h2 className="card-title">{buyout.deed.name}</h2>

        <div className="card-band">
          <div className="stat-block">
            <span className="stat-label">Buyout Offer</span>
            <span className="stat-value positive">
              {formatMoney(buyout.offerPrice)}
            </span>
          </div>
          <div className="stat-block">
            <span className="stat-label">Defend Cost</span>
            <span className="stat-value negative">
              {formatMoney(buyout.defenseCost)}
            </span>
          </div>
        </div>

        <div className="auction-timer-wrap">
          <div className="auction-timer-row">
            <span className="stat-label">Time Left</span>
            <span
              className={`auction-seconds ${urgent ? "urgent" : ""}`}
              data-testid="buyout-seconds"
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
          <span className="card-meta">
            Timeout auto-defends if cash covers{" "}
            {formatMoney(buyout.defenseCost)}.
          </span>
        </div>
      </section>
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
            <div className="badge-group">
              <span className="type-badge crunch">Live Auction</span>
              <span
                className={`type-badge neighborhood ${auction.deed.neighborhood.toLowerCase()}`}
              >
                {NEIGHBORHOOD_LABELS[auction.deed.neighborhood]}
              </span>
            </div>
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
            {myEntry.neighborhoodBonus > 0 && (
              <div
                className="slip-line"
                style={{ color: "var(--status-boom)" }}
              >
                <span>Neighborhood Bonus</span>
                <span className="mono">
                  {formatSignedMoney(myEntry.neighborhoodBonus)}
                </span>
              </div>
            )}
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
