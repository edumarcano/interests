import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  ECONOMY_CONFIG,
  ECONOMY_STATES,
  getDeedPercentagePrice,
  getLoanTotalDue,
  getNeighborhoodCounts,
  LOAN_PRESETS,
  LOAN_TERM_ROUNDS,
  type LoanPrincipal,
  MAX_ACTIVE_BORROWED_LOANS,
  NEIGHBORHOOD_BONUS_PER_DEED,
  NEIGHBORHOOD_LABELS,
  NEIGHBORHOOD_SET_MIN_DEEDS,
  NEIGHBORHOODS,
  VOLUNTARY_DEED_SALE_PCT,
} from "@interests/v2-rules";
import { useEffect, useState } from "react";
import { formatEconomyLabel, formatMoney, formatSignedMoney } from "../format";

export type SheetId = "hand" | "goal" | "table" | "economy" | "log" | null;

interface SheetDrawerProps {
  sheet: SheetId;
  snapshot: RoomSnapshot;
  onClose: () => void;
  onTradeIndex: (deltaShares: number) => void;
  onSellDeed: (deedId: string) => void;
  onRequestLoan: (principal: LoanPrincipal) => void;
}

export function SheetDrawer({
  sheet,
  snapshot,
  onClose,
  onTradeIndex,
  onSellDeed,
  onRequestLoan,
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
  const isMyTurn =
    snapshot.phase === "TURN" &&
    snapshot.activePlayerId === snapshot.myPlayerId;
  const canTradeIndex = isMyTurn && !snapshot.hasTradedIndexThisTurn;
  const maxBuy = me ? Math.floor(me.cash / snapshot.indexPrice) : 0;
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

  const titles: Record<Exclude<SheetId, null>, string> = {
    hand: "Your Hand",
    goal: "Secret Goal",
    table: "Table",
    economy: "Economy",
    log: "Table Log",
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
                  Deeds ({me.deeds.length})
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
                  <span className="card-meta">No deeds owned yet.</span>
                ) : (
                  me.deeds.map((deed) => {
                    const sellPrice = getDeedPercentagePrice(
                      deed.cost,
                      VOLUNTARY_DEED_SALE_PCT,
                    );
                    return (
                      <div key={deed.instanceId} className="deed-row">
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {deed.name}{" "}
                            <span
                              className={`type-badge neighborhood ${deed.neighborhood.toLowerCase()}`}
                            >
                              {NEIGHBORHOOD_LABELS[deed.neighborhood]}
                            </span>
                          </div>
                          <div className="card-meta mono">
                            {formatSignedMoney(deed.payouts[snapshot.economy])}
                            /rd · {formatMoney(deed.cost)}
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
                      Shares {me.indexShares} · Loans {me.loansCollectedCount}
                    </div>
                  )}
                </>
              ) : (
                <span className="card-meta">No goal assigned yet.</span>
              )}
            </div>
          )}

          {sheet === "table" && (
            <div className="sheet-section">
              <div className="sheet-section-title">
                Net Worth · {snapshot.players.length} players
              </div>
              {snapshot.players.map((player) => {
                const debt = player.activeLoans
                  .filter((l) => l.borrowerId === player.id)
                  .reduce((sum, l) => sum + l.totalDue, 0);
                return (
                  <div key={player.id} className="table-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {player.name}
                        {player.id === snapshot.myPlayerId ? " (you)" : ""}
                        {!player.connected ? " · offline" : ""}
                      </div>
                      <div className="card-meta mono">
                        Cash {formatMoney(player.cash)} · {player.deeds.length}{" "}
                        deeds · {player.indexShares} sh
                        {debt > 0 ? ` · −${formatMoney(debt)}` : ""}
                      </div>
                    </div>
                    <strong className="mono">
                      {formatMoney(player.netWorth)}
                    </strong>
                  </div>
                );
              })}
            </div>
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
                      <span className="mono">
                        R {formatSignedMoney(cfg.rentalDelta)} · B{" "}
                        {formatSignedMoney(cfg.businessDelta)} · Idx{" "}
                        {formatMoney(cfg.indexPrice)} (
                        {formatSignedMoney(cfg.indexDividend)})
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
                  Own 2+ deeds in the same Neighborhood (Downtown, Harbor, or
                  Midtown) for +$3k/deed every Payday.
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
                [...snapshot.recentLog].reverse().map((entry) => (
                  <div key={entry.id} className="log-row">
                    <span className="log-round mono">R{entry.round}</span>
                    <span>{entry.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
