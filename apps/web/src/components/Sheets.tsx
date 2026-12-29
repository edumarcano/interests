import type { RoomSnapshot, TableLogEntry } from "@interests/v2-protocol";
import {
  CASH_TIER_HIGH_THRESHOLD,
  CASH_TIER_LOW_LIMIT,
  DEED_CONDITION_MODIFIERS,
  ECONOMY_CONFIG,
  ECONOMY_STATES,
  getCashTier,
  getLoanTotalDue,
  getNeighborhoodCounts,
  getVoluntaryDeedSalePct,
  LOAN_PRESETS,
  LOAN_TERM_ROUNDS,
  type LoanPrincipal,
  MAX_ACTIVE_BORROWED_LOANS,
  NEIGHBORHOOD_BONUS_PER_DEED,
  NEIGHBORHOOD_LABELS,
  NEIGHBORHOOD_SET_MIN_DEEDS,
  NEIGHBORHOODS,
  SECRET_GOAL_IDS,
  SECRET_GOALS,
} from "@interests/v2-rules";
import { Fragment, useEffect } from "react";
import {
  formatCashTier,
  formatConditionLabel,
  formatEconomyLabel,
  formatEconomyShort,
  formatMoney,
  formatSignedMoney,
} from "../format";
import {
  getGoalProgress,
  getLoanOverlapDue,
  getProjectedRoundCashFlow,
  getSellDeedImpact,
  isDeedRelevantToGoal,
} from "../previews";
import { FeedCategoryIcon } from "./Icons";

export type SheetId =
  | "hand"
  | "goal"
  | "table"
  | "economy"
  | "log"
  | "rules"
  | null;

export type HandTab = "assets" | "loans";

interface SheetDrawerProps {
  sheet: SheetId;
  handTab: HandTab;
  onChangeHandTab: (tab: HandTab) => void;
  tradeQty: number;
  onChangeTradeQty: (qty: number) => void;
  snapshot: RoomSnapshot;
  onClose: () => void;
  onTradeIndex: (deltaShares: number) => void;
  onSellDeed: (deedId: string) => void;
  onRequestLoan: (principal: LoanPrincipal) => void;
  onHostForceAdvance: () => void;
}

export function renderStyledLogText(text: string) {
  const parts = text.split(/([+−-]\$[\d.]+k?|\$[\d.]+k?)/g);
  let cursor = 0;
  return parts.map((part) => {
    const start = cursor;
    cursor += part.length;
    const key = `seg-${start}-${part.length}`;
    if (/^\+\$[\d.]+k?$/.test(part)) {
      return (
        <span key={key} className="mono tone-pos">
          {part}
        </span>
      );
    }
    if (/^[−-]\$[\d.]+k?$/.test(part)) {
      return (
        <span key={key} className="mono tone-neg">
          {part}
        </span>
      );
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function groupLogByRound(
  entries: readonly TableLogEntry[],
): Array<{ round: number; items: TableLogEntry[] }> {
  const groups: Array<{ round: number; items: TableLogEntry[] }> = [];
  for (const entry of [...entries].reverse()) {
    const last = groups[groups.length - 1];
    if (last && last.round === entry.round) {
      last.items.push(entry);
    } else {
      groups.push({ round: entry.round, items: [entry] });
    }
  }
  return groups;
}

export function SheetDrawer({
  sheet,
  handTab,
  onChangeHandTab,
  tradeQty,
  onChangeTradeQty,
  snapshot,
  onClose,
  onTradeIndex,
  onSellDeed,
  onRequestLoan,
  onHostForceAdvance,
}: SheetDrawerProps) {
  useEffect(() => {
    if (!sheet) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheet, onClose]);

  if (!sheet) return null;

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null;
  const isHost = snapshot.myPlayerId === snapshot.hostPlayerId;
  const isMyTurn =
    snapshot.phase === "TURN" &&
    snapshot.activePlayerId === snapshot.myPlayerId;
  const canTradeIndex = isMyTurn && !snapshot.hasTradedIndexThisTurn;
  const maxBuy = me ? Math.floor(snapshot.myCash / snapshot.indexPrice) : 0;
  const maxSell = me ? me.indexShares : 0;
  const maxQty = Math.max(1, maxBuy, maxSell);
  const clampedQty = Math.min(Math.max(1, tradeQty), maxQty);

  const borrowedLoans =
    me?.activeLoans.filter((l) => l.borrowerId === me.id) ?? [];
  const lentLoans = me?.activeLoans.filter((l) => l.lenderId === me.id) ?? [];
  const borrowedCount = borrowedLoans.length;
  const loanOverlap = getLoanOverlapDue(snapshot);
  const loanFitsInMatch = loanOverlap.dueRound <= snapshot.maxRounds;
  const canRequestLoan =
    (snapshot.phase === "TURN" || snapshot.phase === "AUCTION") &&
    snapshot.openLoanRequest === null &&
    loanFitsInMatch &&
    borrowedCount < MAX_ACTIVE_BORROWED_LOANS;

  const estNow = getProjectedRoundCashFlow(
    snapshot,
    snapshot.economy,
    snapshot.round,
  );
  const estNext = snapshot.nextEconomyForecast
    ? getProjectedRoundCashFlow(
        snapshot,
        snapshot.nextEconomyForecast,
        snapshot.round + 1,
      )
    : null;

  const goalProgress = getGoalProgress(snapshot);

  const canHostAdvance =
    isHost &&
    (snapshot.phase === "GOAL_SELECT" ||
      snapshot.phase === "TURN" ||
      snapshot.phase === "REVEAL" ||
      snapshot.phase === "ROUND_SLIP");

  const hostAdvanceLabel =
    snapshot.phase === "GOAL_SELECT"
      ? "Force Start Round 1"
      : snapshot.phase === "ROUND_SLIP"
        ? "Force Next Round"
        : snapshot.phase === "REVEAL"
          ? "Continue Reveal"
          : "Skip Active Turn";

  const titles: Record<Exclude<SheetId, null>, string> = {
    hand: "Your Hand",
    goal: "Secret Goal",
    table: "Table",
    economy: "Economy",
    log: "Table Log",
    rules: "How to Play",
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={titles[sheet]}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="sheet-panel">
        <div className="sheet-header">
          <h3 className="sheet-title">{titles[sheet]}</h3>
          <button type="button" className="sheet-close" onClick={onClose}>
            Done
          </button>
        </div>

        <div className="sheet-body">
          {sheet === "hand" && me && (
            <>
              <div className="payday-forecast-strip">
                <span className="card-meta">Est. Payday:</span>
                <span className="mono">
                  <strong className={estNow < 0 ? "tone-neg" : "tone-pos"}>
                    {formatSignedMoney(estNow)}
                  </strong>{" "}
                  now
                  {estNext !== null && snapshot.nextEconomyForecast && (
                    <>
                      {" "}
                      ·{" "}
                      <strong className={estNext < 0 ? "tone-neg" : "tone-pos"}>
                        {formatSignedMoney(estNext)}
                      </strong>{" "}
                      {formatEconomyShort(snapshot.nextEconomyForecast)}
                    </>
                  )}
                </span>
              </div>

              <div className="hand-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={handTab === "assets"}
                  className={`mode-tab ${handTab === "assets" ? "active" : ""}`}
                  onClick={() => onChangeHandTab("assets")}
                >
                  Assets &amp; Index
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={handTab === "loans"}
                  className={`mode-tab ${handTab === "loans" ? "active" : ""}`}
                  onClick={() => onChangeHandTab("loans")}
                >
                  Loans ({borrowedCount}/{MAX_ACTIVE_BORROWED_LOANS})
                </button>
              </div>

              {handTab === "assets" && (
                <>
                  <div className="sheet-section">
                    <div className="sheet-section-title">
                      Index Fund · {formatMoney(snapshot.indexPrice)} / sh (
                      {formatSignedMoney(snapshot.indexDividend)} div)
                    </div>
                    <div className="deed-row">
                      <span>
                        <strong className="mono">{me.indexShares}</strong>{" "}
                        {me.indexShares === 1 ? "share" : "shares"} (
                        <span className="mono">
                          {formatMoney(me.indexShares * snapshot.indexPrice)}
                        </span>
                        )
                      </span>
                      <div className="share-stepper">
                        <button
                          type="button"
                          className="inline-btn stepper-btn"
                          aria-label="Decrease shares"
                          disabled={!canTradeIndex || clampedQty <= 1}
                          onClick={() =>
                            onChangeTradeQty(Math.max(1, clampedQty - 1))
                          }
                        >
                          −
                        </button>
                        <span
                          className="mono stepper-qty"
                          data-testid="index-qty"
                        >
                          {clampedQty}
                        </span>
                        <button
                          type="button"
                          className="inline-btn stepper-btn"
                          aria-label="Increase shares"
                          disabled={!canTradeIndex || clampedQty >= maxQty}
                          onClick={() =>
                            onChangeTradeQty(Math.min(maxQty, clampedQty + 1))
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="btn-row-2">
                      <button
                        type="button"
                        className="inline-btn action-inline-btn"
                        disabled={!canTradeIndex || maxSell < clampedQty}
                        onClick={() => {
                          onTradeIndex(-clampedQty);
                          onChangeTradeQty(1);
                        }}
                      >
                        <span>Sell {clampedQty}</span>
                        <span className="mono inline-sub">
                          →{" "}
                          {formatMoney(
                            snapshot.myCash + clampedQty * snapshot.indexPrice,
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="inline-btn accent action-inline-btn"
                        disabled={!canTradeIndex || maxBuy < clampedQty}
                        onClick={() => {
                          onTradeIndex(clampedQty);
                          onChangeTradeQty(1);
                        }}
                      >
                        <span>Buy {clampedQty}</span>
                        <span className="mono inline-sub">
                          →{" "}
                          {formatMoney(
                            Math.max(
                              0,
                              snapshot.myCash -
                                clampedQty * snapshot.indexPrice,
                            ),
                          )}
                        </span>
                      </button>
                    </div>
                    {!isMyTurn ? (
                      <span className="card-meta">
                        Trades available on your turn.
                      </span>
                    ) : snapshot.hasTradedIndexThisTurn ? (
                      <span className="card-meta">
                        Index trade used this turn.
                      </span>
                    ) : null}
                  </div>

                  <div className="sheet-section">
                    <div className="sheet-section-title">
                      Assets ({me.deeds.length}) · Bank buys at{" "}
                      {getVoluntaryDeedSalePct(snapshot.economy)}%
                    </div>
                    {(() => {
                      const counts = getNeighborhoodCounts(me.deeds);
                      const activeSets = NEIGHBORHOODS.filter(
                        (n) => counts[n] >= NEIGHBORHOOD_SET_MIN_DEEDS,
                      );
                      if (activeSets.length === 0) return null;
                      return (
                        <div className="neighborhood-hint">
                          Active sets:{" "}
                          {activeSets
                            .map(
                              (n) =>
                                `${NEIGHBORHOOD_LABELS[n]} (${counts[n]}: +${formatMoney(counts[n] * NEIGHBORHOOD_BONUS_PER_DEED)}/rd)`,
                            )
                            .join(" · ")}
                        </div>
                      );
                    })()}
                    {me.deeds.length === 0 ? (
                      <span className="card-meta">No Assets owned yet.</span>
                    ) : (
                      me.deeds.map((deed) => {
                        const sellImpact = getSellDeedImpact(snapshot, deed);
                        const cond =
                          snapshot.myDeedConditions[deed.instanceId] ??
                          "STANDARD";
                        const condMod = DEED_CONDITION_MODIFIERS[cond];
                        const frozen = me.frozenDeedIds.includes(
                          deed.instanceId,
                        );
                        const netPayout =
                          deed.payouts[snapshot.economy] + condMod;
                        const goalRelevant = isDeedRelevantToGoal(
                          snapshot,
                          deed,
                        );
                        return (
                          <div key={deed.instanceId} className="deed-item">
                            <div className="deed-row">
                              <div style={{ minWidth: 0 }}>
                                <div className="deed-name-line">
                                  <span style={{ fontWeight: 600 }}>
                                    {deed.name}
                                  </span>
                                  {goalRelevant && (
                                    <span className="goal-tag">Goal</span>
                                  )}
                                </div>
                                <div className="deed-badges-line">
                                  <span
                                    className={`type-badge neighborhood ${deed.neighborhood.toLowerCase()}`}
                                  >
                                    {NEIGHBORHOOD_LABELS[deed.neighborhood]}
                                  </span>
                                  <span
                                    className={`cond-pill ${cond.toLowerCase()}`}
                                  >
                                    {formatConditionLabel(cond)}
                                  </span>
                                  {frozen && (
                                    <span className="cond-pill flawed">
                                      Frozen
                                    </span>
                                  )}
                                </div>
                                <div className="card-meta mono">
                                  {frozen
                                    ? "$0 this rd"
                                    : `${formatSignedMoney(netPayout)}/rd`}{" "}
                                  · {formatMoney(deed.cost)}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="inline-btn action-inline-btn"
                                disabled={!isMyTurn}
                                onClick={() => onSellDeed(deed.instanceId)}
                              >
                                <span>
                                  Sell {formatMoney(sellImpact.salePrice)}
                                </span>
                                <span className="mono inline-sub">
                                  → {formatMoney(sellImpact.cashAfter)}
                                </span>
                              </button>
                            </div>
                            {sellImpact.breaksSetBonus && (
                              <span className="trap-banner">
                                Selling breaks{" "}
                                {NEIGHBORHOOD_LABELS[deed.neighborhood]} set (−
                                {formatMoney(sellImpact.lostSetBonusPerRound)}
                                /rd)
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                    {me.deeds.length > 0 && !isMyTurn && (
                      <span className="card-meta">
                        Asset sales available on your turn.
                      </span>
                    )}
                  </div>
                </>
              )}

              {handTab === "loans" && (
                <>
                  <div className="sheet-section">
                    <div className="sheet-section-title">
                      Request Loan ({borrowedCount}/{MAX_ACTIVE_BORROWED_LOANS}{" "}
                      active)
                    </div>
                    <div className="card-meta">
                      Flat +20% fee, due in {LOAN_TERM_ROUNDS} rounds
                      {loanFitsInMatch ? ` (R${loanOverlap.dueRound})` : ""}.
                    </div>
                    {loanFitsInMatch && loanOverlap.existingDue > 0 && (
                      <span className="trap-banner">
                        Already owe {formatMoney(loanOverlap.existingDue)} on
                        Round {loanOverlap.dueRound}
                      </span>
                    )}
                    <div className="btn-row-3">
                      {LOAN_PRESETS.map((principal) => (
                        <button
                          key={principal}
                          type="button"
                          className="inline-btn accent action-inline-btn"
                          disabled={!canRequestLoan}
                          onClick={() => {
                            onRequestLoan(principal);
                            onClose();
                          }}
                        >
                          <span>{formatMoney(principal)}</span>
                          <span className="mono inline-sub">
                            → {formatMoney(snapshot.myCash + principal)}
                          </span>
                          <span className="mono inline-sub">
                            owe {formatMoney(getLoanTotalDue(principal))}
                          </span>
                        </button>
                      ))}
                    </div>
                    {!loanFitsInMatch ? (
                      <span className="card-meta">
                        Too late in the match for a {LOAN_TERM_ROUNDS}-round
                        loan.
                      </span>
                    ) : snapshot.openLoanRequest !== null ? (
                      <span className="card-meta">
                        Resolve the open loan request first.
                      </span>
                    ) : snapshot.phase !== "TURN" &&
                      snapshot.phase !== "AUCTION" ? (
                      <span className="card-meta">
                        Loans can be requested during turns or auctions.
                      </span>
                    ) : null}
                  </div>

                  <div className="sheet-section">
                    <div className="sheet-section-title">Active Loans</div>
                    {borrowedLoans.length === 0 && lentLoans.length === 0 ? (
                      <span className="card-meta">No active loans.</span>
                    ) : (
                      <>
                        {borrowedLoans.map((loan) => {
                          const lender = snapshot.players.find(
                            (p) => p.id === loan.lenderId,
                          );
                          const dueSoon = loan.dueRound <= snapshot.round;
                          return (
                            <div key={loan.id} className="deed-row">
                              <div>
                                <div style={{ fontWeight: 600 }}>
                                  You owe {lender?.name ?? "Rival"}
                                </div>
                                <div className="card-meta mono">
                                  Due R{loan.dueRound}
                                  {dueSoon ? " (this round!)" : ""}
                                </div>
                              </div>
                              <strong className="mono tone-neg">
                                −{formatMoney(loan.totalDue)}
                              </strong>
                            </div>
                          );
                        })}
                        {lentLoans.map((loan) => {
                          const borrower = snapshot.players.find(
                            (p) => p.id === loan.borrowerId,
                          );
                          return (
                            <div key={loan.id} className="deed-row">
                              <div>
                                <div style={{ fontWeight: 600 }}>
                                  {borrower?.name ?? "Rival"} owes you
                                </div>
                                <div className="card-meta mono">
                                  Due R{loan.dueRound}
                                </div>
                              </div>
                              <strong className="mono tone-pos">
                                +{formatMoney(loan.totalDue)}
                              </strong>
                            </div>
                          );
                        })}
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {sheet === "goal" && (
            <div className="sheet-section">
              <div className="sheet-section-title">Private · +$40k Bonus</div>
              {snapshot.mySecretGoal ? (
                <>
                  <div className="card-eyebrow-row">
                    <div
                      className="serif"
                      style={{ fontSize: 22, fontWeight: 600 }}
                    >
                      {snapshot.mySecretGoal.title}
                    </div>
                    {goalProgress && (
                      <span
                        className={`goal-status-pill ${goalProgress.status}`}
                      >
                        {goalProgress.statusLabel}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.4 }}>
                    {snapshot.mySecretGoal.description}
                  </div>
                  {goalProgress && (
                    <div className="goal-progress-box mono">
                      {goalProgress.detail}
                    </div>
                  )}
                </>
              ) : (
                <span className="card-meta">No goal assigned yet.</span>
              )}
            </div>
          )}

          {sheet === "table" && (
            <>
              <div className="sheet-section">
                <div className="sheet-section-title">
                  {snapshot.players.length} Players · Rival cash hidden
                </div>
                <div className="card-meta">
                  Tiers: Low &lt;{formatMoney(CASH_TIER_LOW_LIMIT)} · Mid{" "}
                  {formatMoney(CASH_TIER_LOW_LIMIT)}–
                  {formatMoney(CASH_TIER_HIGH_THRESHOLD - 1_000)} · High{" "}
                  {formatMoney(CASH_TIER_HIGH_THRESHOLD)}+
                </div>
                {snapshot.players.map((player) => {
                  const isMe = player.id === snapshot.myPlayerId;
                  const debt = player.activeLoans
                    .filter((l) => l.borrowerId === player.id)
                    .reduce((sum, l) => sum + l.totalDue, 0);
                  const counts = getNeighborhoodCounts(player.deeds);
                  const hoodParts = NEIGHBORHOODS.filter(
                    (n) => counts[n] > 0,
                  ).map((n) => `${NEIGHBORHOOD_LABELS[n]} ${counts[n]}`);
                  const myTier = getCashTier(snapshot.myCash);
                  return (
                    <div key={player.id} className="table-player-block">
                      <div className="table-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>
                            {player.name}
                            {isMe ? " (you)" : ""}
                            {!player.connected ? " · offline" : ""}
                          </div>
                          <div className="card-meta mono table-meta-wrap">
                            {isMe ? (
                              <>
                                <span>Cash {formatMoney(snapshot.myCash)}</span>
                                <span
                                  className={`tier-pill ${myTier.toLowerCase()}`}
                                  title="Tier rivals see for you"
                                >
                                  Shown as {formatCashTier(myTier)}
                                </span>
                              </>
                            ) : (
                              <>
                                <span
                                  className={`tier-pill ${player.cashTier.toLowerCase()}`}
                                >
                                  Cash: {formatCashTier(player.cashTier)}
                                </span>
                                <span>
                                  {player.deeds.length}{" "}
                                  {player.deeds.length === 1
                                    ? "asset"
                                    : "assets"}
                                </span>
                                <span>{player.indexShares} sh</span>
                                {debt > 0 && (
                                  <span className="tone-neg">
                                    −{formatMoney(debt)} debt
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          {isMe && (
                            <div className="card-meta mono table-meta-wrap">
                              <span>
                                {player.deeds.length}{" "}
                                {player.deeds.length === 1 ? "asset" : "assets"}
                              </span>
                              <span>{player.indexShares} sh</span>
                              {debt > 0 && (
                                <span className="tone-neg">
                                  −{formatMoney(debt)} debt
                                </span>
                              )}
                            </div>
                          )}
                          {hoodParts.length > 0 && (
                            <div className="card-meta">
                              {hoodParts.join(" · ")}
                            </div>
                          )}
                        </div>
                        {isMe && (
                          <div className="table-nw-col">
                            <span className="card-meta">Net Worth</span>
                            <strong className="mono">
                              {formatMoney(snapshot.myNetWorth)}
                            </strong>
                          </div>
                        )}
                      </div>
                      {!isMe && player.deeds.length > 0 && (
                        <div className="rival-assets-list">
                          {player.deeds.map((deed) => (
                            <span key={deed.instanceId} className="rival-asset">
                              <span>{deed.name}</span>
                              <span
                                className={`type-badge neighborhood ${deed.neighborhood.toLowerCase()}`}
                              >
                                {NEIGHBORHOOD_LABELS[deed.neighborhood]}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {canHostAdvance && (
                <div className="sheet-section">
                  <div className="sheet-section-title">Host Escape Hatch</div>
                  <div className="card-meta">
                    Use only if a player phone disconnected or got stuck.
                  </div>
                  <button
                    type="button"
                    className="inline-btn action-inline-btn"
                    onClick={() => {
                      onHostForceAdvance();
                      onClose();
                    }}
                  >
                    {hostAdvanceLabel}
                  </button>
                </div>
              )}
            </>
          )}

          {sheet === "economy" && (
            <>
              <div className="sheet-section">
                <div className="sheet-section-title">
                  Current &amp; Forecast
                </div>
                <div style={{ fontSize: 14 }}>
                  Now: <strong>{formatEconomyLabel(snapshot.economy)}</strong> ·
                  Next:{" "}
                  <strong>
                    {snapshot.nextEconomyForecast
                      ? formatEconomyLabel(snapshot.nextEconomyForecast)
                      : "Final Round"}
                  </strong>
                </div>
              </div>
              <div className="economy-table">
                <div className="economy-table-head">
                  <span>State</span>
                  <span>Rent</span>
                  <span>Biz</span>
                  <span>Idx</span>
                  <span>Sell</span>
                </div>
                {ECONOMY_STATES.map((stateId) => {
                  const cfg = ECONOMY_CONFIG[stateId];
                  const isCurrent = snapshot.economy === stateId;
                  const isNext = snapshot.nextEconomyForecast === stateId;
                  return (
                    <div
                      key={stateId}
                      className={`economy-table-row ${isCurrent ? "current" : ""}`}
                    >
                      <span className="econ-state-cell">
                        <strong>{cfg.label}</strong>
                        {isNext && <span className="econ-next-tag">Next</span>}
                      </span>
                      <span
                        className={`mono ${cfg.rentalDelta > 0 ? "tone-pos" : cfg.rentalDelta < 0 ? "tone-neg" : ""}`}
                      >
                        {formatSignedMoney(cfg.rentalDelta)}
                      </span>
                      <span
                        className={`mono ${cfg.businessDelta > 0 ? "tone-pos" : cfg.businessDelta < 0 ? "tone-neg" : ""}`}
                      >
                        {stateId === "RECESSION"
                          ? `${formatSignedMoney(cfg.businessDelta)}*`
                          : formatSignedMoney(cfg.businessDelta)}
                      </span>
                      <span className="mono">
                        {formatMoney(cfg.indexPrice)}
                      </span>
                      <span className="mono">{cfg.voluntarySalePct}%</span>
                    </div>
                  );
                })}
                <div className="card-meta" style={{ paddingTop: 4 }}>
                  *In Recession, Businesses pay flat −$4k regardless of steady
                  income. Index pays +$1k/sh dividend in Boom/Steady, $0 in
                  Recession.
                </div>
              </div>
              <div className="sheet-section">
                <div className="sheet-section-title">
                  Neighborhood Set Bonus
                </div>
                <div className="card-meta">
                  Own 2+ Assets in the same Neighborhood (Downtown, Harbor, or
                  Midtown) for +{formatMoney(NEIGHBORHOOD_BONUS_PER_DEED)}/asset
                  every Payday.
                </div>
              </div>
            </>
          )}

          {sheet === "log" && (
            <div className="sheet-section">
              <div className="sheet-section-title">
                Table Log ({snapshot.recentLog.length} events)
              </div>
              {snapshot.recentLog.length === 0 ? (
                <span className="card-meta">No table events yet.</span>
              ) : (
                groupLogByRound(snapshot.recentLog).map((group) => (
                  <div key={`round-${group.round}`} className="log-group">
                    <div className="log-group-header">
                      — Round {group.round} —
                    </div>
                    {group.items.map((entry) => (
                      <div key={entry.id} className="log-row">
                        <span className="log-icon">
                          <FeedCategoryIcon
                            category={entry.category}
                            size={13}
                          />
                        </span>
                        <span className="log-text">
                          {renderStyledLogText(entry.text)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}

          {sheet === "rules" && (
            <>
              <div className="sheet-section">
                <div className="sheet-section-title">60-Second Pitch</div>
                <ol className="how-to-list">
                  <li>Pick 1 of 2 Secret Goals worth +$40k at game end.</li>
                  <li>
                    On your turn, privately view an Asset (Rental/Business) or
                    resolve a public Event.
                  </li>
                  <li>
                    Pay $5k to Inspect hidden condition, then Buy or send to a
                    20s Sealed Auction (+20% Broker Cut if sold).
                  </li>
                  <li>
                    Businesses lose −$4k flat in a Recession. Highest Net Worth
                    wins!
                  </li>
                </ol>
              </div>

              <div className="sheet-section">
                <div className="sheet-section-title">
                  Sets, Conditions &amp; Cash Tiers
                </div>
                <div className="card-meta">
                  <strong>Neighborhood Set:</strong> 2+ Assets in Downtown,
                  Harbor, or Midtown add +$2k/asset every Payday.
                </div>
                <div className="card-meta">
                  <strong>Conditions:</strong> Hidden Gem (25%): +$3k/rd ·
                  Standard (50%): $0 · Flawed (25%): −$3k/rd.
                </div>
                <div className="card-meta">
                  <strong>Cash Tiers:</strong> Low &lt;
                  {formatMoney(CASH_TIER_LOW_LIMIT)} · Mid{" "}
                  {formatMoney(CASH_TIER_LOW_LIMIT)}–
                  {formatMoney(CASH_TIER_HIGH_THRESHOLD - 1_000)} · High{" "}
                  {formatMoney(CASH_TIER_HIGH_THRESHOLD)}+.
                </div>
              </div>

              <div className="sheet-section">
                <div className="sheet-section-title">
                  Loans, Auctions &amp; Buyouts
                </div>
                <div className="card-meta">
                  <strong>Loans:</strong> Request $15k/$25k/$40k in Hand →
                  Loans. Flat +20% fee due in 3 rounds (auto-liquidates shares,
                  then 70% asset sale).
                </div>
                <div className="card-meta">
                  <strong>Sealed Auctions:</strong> 20s timer, min bid 50% face,
                  ties go to earliest rival after the seller.
                </div>
              </div>

              <div className="sheet-section">
                <div className="sheet-section-title">
                  The 6 Secret Goals (+$40k)
                </div>
                {SECRET_GOAL_IDS.map((goalId) => {
                  const goal = SECRET_GOALS[goalId];
                  return (
                    <div key={goalId} className="rule-goal-row">
                      <strong>{goal.title}</strong>
                      <span className="card-meta">{goal.description}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
