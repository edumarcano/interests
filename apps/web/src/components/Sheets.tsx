import type { RoomSnapshot, TableLogEntry } from "@interests/v2-protocol";
import {
  CASH_TIER_HIGH_THRESHOLD,
  CASH_TIER_LOW_LIMIT,
  DEED_CONDITION_MODIFIERS,
  ECONOMY_CONFIG,
  ECONOMY_STATES,
  getLoanTotalDue,
  getNeighborhoodCounts,
  getVoluntaryDeedSalePct,
  getVoluntaryDeedSalePrice,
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
import { Fragment, useEffect, useState } from "react";
import {
  formatCashTier,
  formatConditionLabel,
  formatEconomyLabel,
  formatMoney,
  formatSignedMoney,
} from "../format";
import { FeedCategoryIcon } from "./Icons";

export type SheetId =
  | "hand"
  | "goal"
  | "table"
  | "economy"
  | "log"
  | "rules"
  | null;

interface SheetDrawerProps {
  sheet: SheetId;
  snapshot: RoomSnapshot;
  onClose: () => void;
  onTradeIndex: (deltaShares: number) => void;
  onSellDeed: (deedId: string) => void;
  onRequestLoan: (principal: LoanPrincipal) => void;
  onHostForceAdvance: () => void;
}

function renderStyledLogText(text: string) {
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
  snapshot,
  onClose,
  onTradeIndex,
  onSellDeed,
  onRequestLoan,
  onHostForceAdvance,
}: SheetDrawerProps) {
  const [tradeQty, setTradeQty] = useState(1);

  useEffect(() => {
    if (sheet !== "hand") {
      setTradeQty(1);
    }
  }, [sheet]);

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

  const borrowedCount =
    me?.activeLoans.filter((l) => l.borrowerId === me.id).length ?? 0;
  const loanDueRound = snapshot.round + LOAN_TERM_ROUNDS;
  const loanFitsInMatch = loanDueRound <= snapshot.maxRounds;
  const canRequestLoan =
    (snapshot.phase === "TURN" || snapshot.phase === "AUCTION") &&
    snapshot.openLoanRequest === null &&
    loanFitsInMatch &&
    borrowedCount < MAX_ACTIVE_BORROWED_LOANS;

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
              <div className="sheet-section">
                <div className="sheet-section-title">
                  Index Fund · {formatMoney(snapshot.indexPrice)} / share (
                  {formatSignedMoney(snapshot.indexDividend)} div)
                </div>
                <div className="deed-row">
                  <span>
                    <strong className="mono">{me.indexShares}</strong> shares (
                    <span className="mono">
                      {formatMoney(me.indexShares * snapshot.indexPrice)}
                    </span>
                    )
                  </span>
                  <div className="share-stepper">
                    <button
                      type="button"
                      className="inline-btn"
                      aria-label="Decrease shares"
                      disabled={!canTradeIndex || clampedQty <= 1}
                      onClick={() => setTradeQty(Math.max(1, clampedQty - 1))}
                    >
                      −
                    </button>
                    <span className="mono stepper-qty" data-testid="index-qty">
                      {clampedQty}
                    </span>
                    <button
                      type="button"
                      className="inline-btn"
                      aria-label="Increase shares"
                      disabled={!canTradeIndex || clampedQty >= maxQty}
                      onClick={() =>
                        setTradeQty(Math.min(maxQty, clampedQty + 1))
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="btn-row-2">
                  <button
                    type="button"
                    className="inline-btn"
                    disabled={!canTradeIndex || maxSell < clampedQty}
                    onClick={() => {
                      onTradeIndex(-clampedQty);
                      setTradeQty(1);
                    }}
                  >
                    Sell {clampedQty} (
                    {formatMoney(clampedQty * snapshot.indexPrice)})
                  </button>
                  <button
                    type="button"
                    className="inline-btn accent"
                    disabled={!canTradeIndex || maxBuy < clampedQty}
                    onClick={() => {
                      onTradeIndex(clampedQty);
                      setTradeQty(1);
                    }}
                  >
                    Buy {clampedQty} (
                    {formatMoney(clampedQty * snapshot.indexPrice)})
                  </button>
                </div>
                {isMyTurn && snapshot.hasTradedIndexThisTurn && (
                  <span className="card-meta">Index trade used this turn.</span>
                )}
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
                    const sellPrice = getVoluntaryDeedSalePrice(
                      deed.cost,
                      snapshot.economy,
                    );
                    const cond =
                      snapshot.myDeedConditions[deed.instanceId] ?? "STANDARD";
                    const condMod = DEED_CONDITION_MODIFIERS[cond];
                    const frozen = me.frozenDeedIds.includes(deed.instanceId);
                    const netPayout = deed.payouts[snapshot.economy] + condMod;
                    return (
                      <div key={deed.instanceId} className="deed-row">
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {deed.name}{" "}
                            <span
                              className={`type-badge neighborhood ${deed.neighborhood.toLowerCase()}`}
                            >
                              {NEIGHBORHOOD_LABELS[deed.neighborhood]}
                            </span>{" "}
                            <span className={`cond-pill ${cond.toLowerCase()}`}>
                              {formatConditionLabel(cond)}
                            </span>
                            {frozen && (
                              <span className="cond-pill flawed"> Frozen</span>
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
                          className="inline-btn"
                          disabled={!isMyTurn}
                          onClick={() => onSellDeed(deed.instanceId)}
                        >
                          Sell {formatMoney(sellPrice)}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="sheet-section">
                <div className="sheet-section-title">
                  1-Tap Player Loan ({borrowedCount}/{MAX_ACTIVE_BORROWED_LOANS}{" "}
                  active)
                </div>
                <div className="card-meta">
                  Flat +20% fee, due in {LOAN_TERM_ROUNDS} rounds
                  {loanFitsInMatch ? ` (R${loanDueRound})` : ""}.
                </div>
                <div className="btn-row-3">
                  {LOAN_PRESETS.map((principal) => (
                    <button
                      key={principal}
                      type="button"
                      className="inline-btn accent"
                      disabled={!canRequestLoan}
                      onClick={() => {
                        onRequestLoan(principal);
                        onClose();
                      }}
                    >
                      {formatMoney(principal)}
                      <div style={{ fontSize: 10, opacity: 0.8 }}>
                        → {formatMoney(getLoanTotalDue(principal))}
                      </div>
                    </button>
                  ))}
                </div>
                {!loanFitsInMatch && (
                  <span className="card-meta">
                    Too late in the match for a {LOAN_TERM_ROUNDS}-round loan.
                  </span>
                )}
              </div>
            </>
          )}

          {sheet === "goal" && (
            <div className="sheet-section">
              <div className="sheet-section-title">Private · +$40k Bonus</div>
              {snapshot.mySecretGoal ? (
                <>
                  <div
                    className="serif"
                    style={{ fontSize: 22, fontWeight: 600 }}
                  >
                    {snapshot.mySecretGoal.title}
                  </div>
                  <div style={{ fontSize: 14 }}>
                    {snapshot.mySecretGoal.description}
                  </div>
                  {me && (
                    <div className="card-meta mono" style={{ marginTop: 4 }}>
                      Rentals{" "}
                      {me.deeds.filter((d) => d.kind === "RENTAL").length} · Biz{" "}
                      {me.deeds.filter((d) => d.kind === "BUSINESS").length} ·
                      Shares {me.indexShares} · Auctions {me.auctionsWonCount} ·
                      Loans {me.loansCollectedCount}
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
                  Table · {snapshot.players.length} players (Rival cash hidden)
                </div>
                {snapshot.players.map((player) => {
                  const isMe = player.id === snapshot.myPlayerId;
                  const debt = player.activeLoans
                    .filter((l) => l.borrowerId === player.id)
                    .reduce((sum, l) => sum + l.totalDue, 0);
                  const counts = getNeighborhoodCounts(player.deeds);
                  const hoodSummary = NEIGHBORHOODS.filter((n) => counts[n] > 0)
                    .map((n) => `${NEIGHBORHOOD_LABELS[n][0]}:${counts[n]}`)
                    .join(" ");
                  return (
                    <div key={player.id} className="table-row">
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {player.name}
                          {isMe ? " (you)" : ""}
                          {!player.connected ? " · offline" : ""}
                        </div>
                        <div className="card-meta mono">
                          {isMe ? (
                            <>Cash {formatMoney(snapshot.myCash)} · </>
                          ) : (
                            <>
                              <span
                                className={`tier-pill ${player.cashTier.toLowerCase()}`}
                              >
                                {formatCashTier(player.cashTier)}
                              </span>{" "}
                              ·{" "}
                            </>
                          )}
                          {player.deeds.length} assets
                          {hoodSummary ? ` (${hoodSummary})` : ""} ·{" "}
                          {player.indexShares} sh
                          {debt > 0 ? ` · −${formatMoney(debt)}` : ""}
                        </div>
                      </div>
                      <strong className="mono">
                        {isMe
                          ? formatMoney(snapshot.myNetWorth)
                          : formatCashTier(player.cashTier)}
                      </strong>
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
                    className="inline-btn"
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
              <div className="economy-grid">
                {ECONOMY_STATES.map((stateId) => {
                  const cfg = ECONOMY_CONFIG[stateId];
                  return (
                    <div
                      key={stateId}
                      className={`economy-row ${snapshot.economy === stateId ? "current" : ""}`}
                    >
                      <strong>{cfg.label}</strong>
                      <span className="mono" style={{ textAlign: "right" }}>
                        R {formatSignedMoney(cfg.rentalDelta)} · B{" "}
                        {stateId === "RECESSION"
                          ? `${formatSignedMoney(cfg.businessDelta)} flat`
                          : formatSignedMoney(cfg.businessDelta)}{" "}
                        · Idx {formatMoney(cfg.indexPrice)} · Sell{" "}
                        {cfg.voluntarySalePct}%
                      </span>
                    </div>
                  );
                })}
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
                Recent Events (last {snapshot.recentLog.length})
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
                  Hidden Conditions &amp; Cash Tiers
                </div>
                <div className="card-meta">
                  <strong>Hidden Gem</strong> (25%): +$3k/rd ·{" "}
                  <strong>Standard</strong> (50%): $0 · <strong>Flawed</strong>{" "}
                  (25%): −$3k/rd
                </div>
                <div className="card-meta">
                  Cash Tiers: <strong>Low</strong> &lt;
                  {formatMoney(CASH_TIER_LOW_LIMIT)} · <strong>Mid</strong>{" "}
                  {formatMoney(CASH_TIER_LOW_LIMIT)}–
                  {formatMoney(CASH_TIER_HIGH_THRESHOLD - 1_000)} ·{" "}
                  <strong>High</strong> {formatMoney(CASH_TIER_HIGH_THRESHOLD)}+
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
