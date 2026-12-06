import type { MatchPlayerView } from "@interests/shared";

/** The four spotlight seats in turn order, with the active seat highlighted. */
export function SpotlightOrderPanel({ match }: { match: MatchPlayerView }) {
  const round = match.round;
  if (!round) return null;
  const isRoundStart = round.stage === "round-start";
  const names = new Map(match.players.map((p) => [p.playerId, p.nickname]));
  return (
    <section
      className="card"
      aria-label="Spotlight turn order"
      data-testid="spotlight-order-panel"
    >
      <h3 className="section-label">Spotlight Turn Order</h3>
      <div className="grid-4">
        {round.spotlightOrder.map((playerId, idx) => {
          const isActive = playerId === round.activeSpotlightPlayerId;
          const isCompleted = !isRoundStart && idx < round.spotlightsCompleted;
          const isSelf = playerId === match.self.playerId;
          return (
            <div
              key={playerId}
              className={`seat-card${isActive ? " seat-active" : ""}`}
              style={{ opacity: isCompleted ? 0.6 : 1 }}
              data-testid={
                isRoundStart
                  ? `spotlight-order-${idx}`
                  : `spotlight-seat-${playerId}`
              }
            >
              <div className="seat-card-head">
                <span
                  className="seat-label"
                  data-testid={isRoundStart ? `seat-${idx + 1}` : undefined}
                >
                  {isRoundStart ? "TURN" : "SPOTLIGHT"} {idx + 1}
                </span>
                {isActive && (
                  <span
                    className="badge badge-gold"
                    data-testid="active-spotlight-badge"
                  >
                    Active
                  </span>
                )}
                {isCompleted && <span className="seat-done">✓ Done</span>}
              </div>
              <div className="seat-name">
                {names.get(playerId) ?? "Player"} {isSelf && "(You)"}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
