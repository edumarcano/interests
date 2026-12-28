import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  AUCTION_DURATION_MS,
  BUYOUT_DURATION_MS,
  BUYOUT_PREMIUM,
  DEED_CONDITION_MODIFIERS,
  FLASH_DIP_MAX_SHARES,
  FLASH_DIP_PRICE,
  INSPECT_COST,
  LOAN_TERM_ROUNDS,
  MAX_ACTIVE_BORROWED_LOANS,
  NEIGHBORHOOD_BONUS_PER_DEED,
  NEIGHBORHOOD_LABELS,
  NEIGHBORHOODS,
  type Neighborhood,
  RENOVATION_COST,
  REVEAL_DURATION_MS,
  SECRET_GOALS,
  type SecretGoalId,
} from "@interests/v2-rules";
import {
  formatConditionLabel,
  formatCountdownSeconds,
  formatEconomyLabel,
  formatMoney,
  formatSignedMoney,
} from "../format";
import { HostMarkIcon, InspectIcon } from "./Icons";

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
  selectedRenovationDeedId: string | null;
  onSelectRenovationDeedId: (deedId: string | null) => void;
  selectedBuyoutTarget: { targetPlayerId: string; deedId: string } | null;
  onSelectBuyoutTarget: (
    target: { targetPlayerId: string; deedId: string } | null,
  ) => void;
  sealedBidAmount: number;
  onChangeSealedBid: (amount: number) => void;
  onSelectGoal: (goalId: SecretGoalId) => void;
  onInspectDeed: () => void;
  onFundLoan: (loanRequestId: string) => void;
  onOpenLoanSheet: () => void;
  onLeave: () => void;
}

function getNeighborhoodHint(
  ownedInNeighborhood: number,
  neighborhood: Neighborhood,
): string | null {
  const label = NEIGHBORHOOD_LABELS[neighborhood];
  const bonus = formatMoney(NEIGHBORHOOD_BONUS_PER_DEED);
  if (ownedInNeighborhood === 1) {
    return `Completes your ${label} pair (+${bonus}/asset/rd)`;
  }
  if (ownedInNeighborhood >= 2) {
    return `Expands your ${label} set (+${bonus}/asset/rd)`;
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
  selectedRenovationDeedId,
  onSelectRenovationDeedId,
  selectedBuyoutTarget,
  onSelectBuyoutTarget,
  sealedBidAmount,
  onChangeSealedBid,
  onSelectGoal,
  onInspectDeed,
  onFundLoan,
  onOpenLoanSheet,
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
    snapshot.myCash >= openLoan.principal;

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

  if (snapshot.phase === "GOAL_SELECT") {
    const lockedCount = snapshot.players.filter((p) => p.ready).length;
    if (snapshot.mySecretGoal) {
      return (
        <section className="ivory-card" data-testid="focal-card">
          <div className="card-eyebrow-row">
            <span className="type-badge rental">Goal Locked</span>
            <span className="card-meta mono">
              {lockedCount}/{snapshot.players.length} ready
            </span>
          </div>
          <h2 className="card-title">{snapshot.mySecretGoal.title}</h2>
          <p className="event-desc">{snapshot.mySecretGoal.description}</p>
          <div className="card-footer-row">
            <span className="card-meta">Private +$40k Bonus</span>
            <span className="card-meta">Waiting for table…</span>
          </div>
        </section>
      );
    }

    const offered = snapshot.myOfferedGoals ?? [];
    return (
      <section className="ivory-card" data-testid="focal-card">
        <div className="card-eyebrow-row">
          <span className="type-badge event">Setup · Secret Goal</span>
          <span className="card-meta mono">
            {lockedCount}/{snapshot.players.length} ready
          </span>
        </div>
        <h2 className="card-title">Pick 1 of 2 Goals</h2>
        <p className="card-meta" style={{ margin: 0 }}>
          Private +$40k Net Worth bonus at game end.
        </p>
        <div className="goal-choice-list">
          {offered.map((goal) => (
            <button
              key={goal.id}
              type="button"
              className="goal-choice-btn"
              data-testid={`goal-option-${goal.id}`}
              onClick={() => onSelectGoal(goal.id)}
            >
              <span className="goal-choice-title">{goal.title}</span>
              <span className="goal-choice-desc">{goal.description}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (snapshot.phase === "TURN") {
    const eventCard = snapshot.publicEventCard;
    if (eventCard) {
      const buyoutChoices =
        eventCard.eventId === "evt-buyout-offer"
          ? getBuyoutTargetChoices(snapshot, snapshot.myCash)
          : [];
      const upgradeableAssets =
        eventCard.eventId === "evt-renovation" && me
          ? me.deeds.filter(
              (d) =>
                (snapshot.myDeedConditions[d.instanceId] ?? "STANDARD") !==
                "GEM",
            )
          : [];

      return (
        <>
          {loanBanner}
          <section className="ivory-card event-card" data-testid="focal-card">
            <div className="card-eyebrow-row">
              <span className="type-badge event">
                {eventCard.categoryLabel}
              </span>
              <span className="card-meta">
                {isMyTurn
                  ? "Your turn"
                  : `${activePlayer?.name ?? "Player"}'s turn`}
              </span>
            </div>

            <h2 className="card-title">{eventCard.headline}</h2>
            <p className="event-desc">{eventCard.description}</p>

            {isMyTurn && eventCard.eventId === "evt-flash-dip" && (
              <div className="event-choice-row">
                {Array.from(
                  { length: FLASH_DIP_MAX_SHARES },
                  (_, idx) => idx + 1,
                ).map((shares) => {
                  const cost = shares * FLASH_DIP_PRICE;
                  const affordable = snapshot.myCash >= cost;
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

            {isMyTurn && eventCard.eventId === "evt-district-grant" && (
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

            {isMyTurn && eventCard.eventId === "evt-renovation" && (
              <div className="buyout-target-list">
                {upgradeableAssets.length === 0 ? (
                  <div className="card-meta">
                    No upgradeable Assets — skip for +$4k.
                  </div>
                ) : (
                  upgradeableAssets.map((deed) => {
                    const cond =
                      snapshot.myDeedConditions[deed.instanceId] ?? "STANDARD";
                    const selected =
                      selectedRenovationDeedId === deed.instanceId;
                    const canAfford = snapshot.myCash >= RENOVATION_COST;
                    return (
                      <button
                        key={deed.instanceId}
                        type="button"
                        className={`buyout-target-btn ${selected ? "selected" : ""}`}
                        disabled={!canAfford}
                        onClick={() =>
                          onSelectRenovationDeedId(
                            selected ? null : deed.instanceId,
                          )
                        }
                      >
                        <span style={{ fontWeight: 600 }}>{deed.name}</span>
                        <span className="mono">
                          {formatConditionLabel(cond)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {isMyTurn && eventCard.eventId === "evt-buyout-offer" && (
              <div className="buyout-target-list">
                {buyoutChoices.length === 0 ? (
                  <div className="card-meta">
                    No rival Assets yet — skip for +$8k Finder&apos;s Fee.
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

            {canRequestLoan && eventCard.interactive && (
              <div className="card-footer-row">
                <span className="card-meta">Public Event</span>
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

    const privateDeed = snapshot.myPrivateDeed;
    if (isMyTurn && privateDeed) {
      const inspected = snapshot.myInspectedCondition;
      const condMod = inspected ? DEED_CONDITION_MODIFIERS[inspected] : 0;
      const ownedInNeighborhood =
        me?.deeds.filter((d) => d.neighborhood === privateDeed.neighborhood)
          .length ?? 0;
      const setHint = getNeighborhoodHint(
        ownedInNeighborhood,
        privateDeed.neighborhood,
      );

      return (
        <>
          {loanBanner}
          <section className="ivory-card" data-testid="focal-card">
            <div className="card-eyebrow-row">
              <div className="badge-group">
                <span
                  className={`type-badge ${privateDeed.kind === "RENTAL" ? "rental" : "business"}`}
                >
                  {privateDeed.kind === "RENTAL" ? "Rental" : "Business"}
                </span>
                <span
                  className={`type-badge neighborhood ${privateDeed.neighborhood.toLowerCase()}`}
                >
                  {NEIGHBORHOOD_LABELS[privateDeed.neighborhood]}
                </span>
              </div>
              <span className="card-meta">Private · Your turn</span>
            </div>

            <h2 className="card-title">{privateDeed.name}</h2>

            <div className="card-band">
              <div className="stat-block">
                <span className="stat-label">Price</span>
                <span className="stat-value">
                  {formatMoney(privateDeed.cost)}
                </span>
              </div>
              <div className="stat-block">
                <span className="stat-label">
                  {formatEconomyLabel(snapshot.economy)} / Rd
                </span>
                <span
                  className={`stat-value ${privateDeed.payouts[snapshot.economy] + condMod < 0 ? "negative" : "positive"}`}
                >
                  {formatSignedMoney(
                    privateDeed.payouts[snapshot.economy] + condMod,
                  )}
                </span>
              </div>
            </div>

            <div className="economy-mini-row">
              <span className={snapshot.economy === "BOOM" ? "active" : ""}>
                Boom {formatSignedMoney(privateDeed.payouts.BOOM)}
              </span>
              <span className={snapshot.economy === "STEADY" ? "active" : ""}>
                Steady {formatSignedMoney(privateDeed.payouts.STEADY)}
              </span>
              <span
                className={snapshot.economy === "RECESSION" ? "active neg" : ""}
              >
                Rec {formatSignedMoney(privateDeed.payouts.RECESSION)}
              </span>
            </div>

            {setHint && (
              <div
                className="neighborhood-hint"
                data-testid="neighborhood-hint"
              >
                {setHint}
              </div>
            )}

            {inspected ? (
              <div
                className={`inspect-stamp ${inspected.toLowerCase()}`}
                data-testid="inspect-result"
              >
                <InspectIcon size={13} />
                <span>
                  {formatConditionLabel(inspected)} (
                  {formatSignedMoney(condMod)}/rd)
                </span>
              </div>
            ) : (
              <button
                type="button"
                className="inspect-btn"
                data-testid="inspect-btn"
                disabled={snapshot.myCash < INSPECT_COST}
                onClick={onInspectDeed}
              >
                <InspectIcon size={13} />
                <span>Inspect privately ({formatMoney(INSPECT_COST)})</span>
              </button>
            )}

            <div className="card-footer-row">
              <span className="card-meta mono">
                Min bid {formatMoney(privateDeed.auctionStartPrice)}
              </span>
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
          </section>
        </>
      );
    }

    if (!isMyTurn && snapshot.publicFocalSummary) {
      return (
        <>
          {loanBanner}
          <section className="ivory-card" data-testid="focal-card">
            <div className="card-eyebrow-row">
              <span className="type-badge">Private Turn</span>
              <span className="card-meta">
                {activePlayer?.name ?? "Player"}&apos;s turn
              </span>
            </div>
            <h2 className="card-title" style={{ fontSize: 22 }}>
              {snapshot.publicFocalSummary}
            </h2>
            <p className="card-meta" style={{ margin: 0 }}>
              They can privately Inspect, Buy, or send it to a 20s Sealed
              Auction.
            </p>
            {canRequestLoan && (
              <div className="card-footer-row">
                <span className="card-meta">Need cash?</span>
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
          <h2 className="card-title">All Assets are held</h2>
          <p className="card-meta" style={{ margin: 0 }}>
            Trade Index shares or sell an Asset from Hand, then pass.
          </p>
        </section>
      </>
    );
  }

  if (snapshot.phase === "AUCTION" && snapshot.activeAuction) {
    const auction = snapshot.activeAuction;
    const seller = snapshot.players.find(
      (p) => p.id === auction.sellerPlayerId,
    );
    const eligibleRivals = snapshot.players.filter(
      (p) => p.id !== auction.sellerPlayerId,
    );
    const secondsLeft = formatCountdownSeconds(auction.endsAtMs, nowMs);
    const urgent = secondsLeft <= 4;
    const pct = Math.max(
      0,
      Math.min(100, ((auction.endsAtMs - nowMs) / AUCTION_DURATION_MS) * 100),
    );
    const isSeller = auction.sellerPlayerId === me?.id;
    const mySubmission = snapshot.myAuctionSubmission;
    const myMaxBid =
      me !== null
        ? Math.floor(
            (snapshot.myCash + me.indexShares * snapshot.indexPrice) / 1_000,
          ) * 1_000
        : 0;
    const clampedBid = Math.max(
      auction.minBid,
      Math.min(sealedBidAmount, Math.max(auction.minBid, myMaxBid)),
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
              <span className="type-badge recession">Sealed Auction</span>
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
              <span className="stat-label">Min Bid (50%)</span>
              <span className="stat-value">{formatMoney(auction.minBid)}</span>
            </div>
            <div className="stat-block">
              <span className="stat-label">
                {formatEconomyLabel(snapshot.economy)} / Rd
              </span>
              <span
                className={`stat-value ${auction.deed.payouts[snapshot.economy] < 0 ? "negative" : "positive"}`}
              >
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

          <div className="lock-status-row">
            {eligibleRivals.map((rival) => {
              const locked = auction.lockedPlayerIds.includes(rival.id);
              return (
                <span
                  key={rival.id}
                  className={`lock-pip ${locked ? "locked" : ""}`}
                >
                  {rival.name}: {locked ? "Locked" : "Waiting"}
                </span>
              );
            })}
          </div>

          {!isSeller && !mySubmission && myMaxBid >= auction.minBid && (
            <div className="bid-controls">
              <div className="bid-stepper">
                <button
                  type="button"
                  className="inline-btn"
                  aria-label="Decrease bid"
                  disabled={clampedBid <= auction.minBid}
                  onClick={() =>
                    onChangeSealedBid(
                      Math.max(auction.minBid, clampedBid - 1_000),
                    )
                  }
                >
                  −$1k
                </button>
                <span className="mono bid-readout" data-testid="sealed-bid-val">
                  {formatMoney(clampedBid)}
                </span>
                <button
                  type="button"
                  className="inline-btn"
                  aria-label="Increase bid"
                  disabled={clampedBid + 1_000 > myMaxBid}
                  onClick={() =>
                    onChangeSealedBid(Math.min(myMaxBid, clampedBid + 1_000))
                  }
                >
                  +$1k
                </button>
              </div>
              <div className="event-choice-row">
                <button
                  type="button"
                  className="inline-btn"
                  onClick={() => onChangeSealedBid(auction.minBid)}
                >
                  Min
                </button>
                <button
                  type="button"
                  className="inline-btn"
                  disabled={clampedBid + 5_000 > myMaxBid}
                  onClick={() =>
                    onChangeSealedBid(Math.min(myMaxBid, clampedBid + 5_000))
                  }
                >
                  +$5k
                </button>
                <button
                  type="button"
                  className="inline-btn"
                  disabled={clampedBid + 10_000 > myMaxBid}
                  onClick={() =>
                    onChangeSealedBid(Math.min(myMaxBid, clampedBid + 10_000))
                  }
                >
                  +$10k
                </button>
              </div>
            </div>
          )}

          {canRequestLoan && (
            <div className="card-footer-row">
              <span className="card-meta mono">
                Max bid {formatMoney(myMaxBid)}
              </span>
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

  if (snapshot.phase === "BUYOUT" && snapshot.activeBuyout) {
    const buyout = snapshot.activeBuyout;
    const attacker = snapshot.players.find((p) => p.id === buyout.attackerId);
    const target = snapshot.players.find((p) => p.id === buyout.targetPlayerId);
    const secondsLeft = formatCountdownSeconds(buyout.endsAtMs, nowMs);
    const urgent = secondsLeft <= 4;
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
            <span className="type-badge recession">Hostile Buyout</span>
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

  if (snapshot.phase === "REVEAL" && snapshot.lastReveal) {
    const reveal = snapshot.lastReveal;
    const secondsLeft = formatCountdownSeconds(reveal.endsAtMs, nowMs);
    const pct = Math.max(
      0,
      Math.min(100, ((reveal.endsAtMs - nowMs) / REVEAL_DURATION_MS) * 100),
    );

    return (
      <section className="ivory-card" data-testid="focal-card">
        <div className="card-eyebrow-row">
          <span className="type-badge event">
            {reveal.kind === "AUCTION"
              ? "Auction Reveal"
              : reveal.kind === "BUYOUT"
                ? "Buyout Result"
                : "Event Result"}
          </span>
          <span className="card-meta mono">{secondsLeft}s</span>
        </div>

        <h2 className="card-title">{reveal.headline}</h2>
        <p className="event-desc">{reveal.summary}</p>

        {reveal.entries.length > 0 && (
          <div className="slip-lines">
            {reveal.entries.map((entry) => (
              <div key={`${entry.label}:${entry.value}`} className="slip-line">
                <span>{entry.label}</span>
                <span
                  className={`mono ${entry.tone === "positive" ? "tone-pos" : entry.tone === "negative" ? "tone-neg" : ""}`}
                >
                  {entry.value}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="timer-track">
          <div className="timer-fill" style={{ width: `${pct}%` }} />
        </div>
      </section>
    );
  }

  if (snapshot.phase === "ROUND_SLIP" && snapshot.lastRoundSlip) {
    const slip = snapshot.lastRoundSlip;
    const myEntry = snapshot.myRoundSlip;
    const readyCount = snapshot.players.filter((p) => p.ready).length;

    return (
      <section className="ivory-card" data-testid="focal-card">
        <div className="card-eyebrow-row">
          <span className="type-badge">
            Round {slip.round} Slip · {formatEconomyLabel(slip.economy)}
          </span>
          <span className="card-meta mono">
            {readyCount}/{snapshot.players.length} ready
          </span>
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
              <span
                className={`mono ${myEntry.rentalPayout + myEntry.businessPayout + myEntry.indexDividend < 0 ? "tone-neg" : ""}`}
              >
                {formatSignedMoney(
                  myEntry.rentalPayout +
                    myEntry.businessPayout +
                    myEntry.indexDividend,
                )}
              </span>
            </div>
            {myEntry.conditionAdjustment !== 0 && (
              <div className="slip-line">
                <span>Asset Conditions</span>
                <span
                  className={`mono ${myEntry.conditionAdjustment > 0 ? "tone-pos" : "tone-neg"}`}
                >
                  {formatSignedMoney(myEntry.conditionAdjustment)}
                </span>
              </div>
            )}
            {myEntry.neighborhoodBonus > 0 && (
              <div className="slip-line tone-pos">
                <span>Neighborhood Bonus</span>
                <span className="mono">
                  {formatSignedMoney(myEntry.neighborhoodBonus)}
                </span>
              </div>
            )}
            {myEntry.frozenDeedNames.length > 0 && (
              <div className="slip-line tone-neg">
                <span>Frozen</span>
                <span>{myEntry.frozenDeedNames.join(", ")}</span>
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
              <div className="slip-line tone-neg">
                <span>
                  Forced Sale ({myEntry.sharesLiquidated} sh,{" "}
                  {myEntry.deedsForceSold.length}{" "}
                  {myEntry.deedsForceSold.length === 1 ? "asset" : "assets"})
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
              <div className="slip-line tone-neg">
                <span>Default Penalty</span>
                <span className="mono">
                  {formatSignedMoney(-myEntry.defaultPenaltyApplied)}
                </span>
              </div>
            )}
            <div className="slip-line total">
              <span>Net Change</span>
              <span
                className={`mono ${myEntry.netCashDelta > 0 ? "tone-pos" : myEntry.netCashDelta < 0 ? "tone-neg" : ""}`}
              >
                {formatSignedMoney(myEntry.netCashDelta)}
              </span>
            </div>
          </div>
        )}

        <div className="card-footer-row">
          <span className="card-meta">Waiting for all players</span>
          <span className="card-meta mono">
            Ending cash {formatMoney(myEntry?.endingCash ?? snapshot.myCash)}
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
                      {row.isWinner && (
                        <HostMarkIcon size={11} className="host-mark" />
                      )}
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
