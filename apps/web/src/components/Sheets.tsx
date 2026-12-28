import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  ECONOMY_CONFIG,
  ECONOMY_STATES,
  getDeedPercentagePrice,
  getLoanTotalDue,
  LOAN_PRESETS,
  type LoanPrincipal,
  VOLUNTARY_DEED_SALE_PCT,
} from "@interests/v2-rules";
import { formatEconomyLabel, formatMoney, formatSignedMoney } from "../format";

export type SheetId = "hand" | "goal" | "table" | "economy" | null;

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
  if (!sheet) return null;

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null;
  const isMyTurn =
    snapshot.phase === "TURN" &&
    snapshot.activePlayerId === snapshot.myPlayerId;
  const canTradeIndex = isMyTurn && !snapshot.hasTradedIndexThisTurn;
  const borrowedCount =
    me?.activeLoans.filter((l) => l.borrowerId === me.id).length ?? 0;
  const canRequestLoan =
    (snapshot.phase === "TURN" || snapshot.phase === "AUCTION") &&
    snapshot.openLoanRequest === null &&
    snapshot.round + 3 <= snapshot.maxRounds &&
    borrowedCount < 2;

  const titles: Record<Exclude<SheetId, null>, string> = {
    hand: "Your Hand",
    goal: "Secret Goal",
    table: "Table",
    economy: "Economy",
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
                  Index Fund · {formatMoney(snapshot.indexPrice)} / share
                </div>
                <div className="deed-row">
                  <span>
                    <strong className="mono">{me.indexShares}</strong> shares (
                    <span className="mono">
                      {formatMoney(me.indexShares * snapshot.indexPrice)}
                    </span>
                    )
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="inline-btn"
                      disabled={!canTradeIndex || me.indexShares < 1}
                      onClick={() => onTradeIndex(-1)}
                    >
                      Sell 1
                    </button>
                    <button
                      type="button"
                      className="inline-btn accent"
                      disabled={!canTradeIndex || me.cash < snapshot.indexPrice}
                      onClick={() => onTradeIndex(1)}
                    >
                      Buy 1
                    </button>
                  </div>
                </div>
                {isMyTurn && snapshot.hasTradedIndexThisTurn && (
                  <span className="card-meta">Index trade used this turn.</span>
                )}
              </div>

              <div className="sheet-section">
                <div className="sheet-section-title">
                  Deeds ({me.deeds.length})
                </div>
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
                          <div style={{ fontWeight: 600 }}>{deed.name}</div>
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
                  1-Tap Player Loan ({borrowedCount}/2 active)
                </div>
                <div className="card-meta">
                  Flat +20% fee, due in 3 rounds (R{snapshot.round + 3}).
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
                {snapshot.round + 3 > snapshot.maxRounds && (
                  <span className="card-meta">
                    Too late in the match for a 3-round loan.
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
                        {formatMoney(cfg.indexPrice)}
                      </span>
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
