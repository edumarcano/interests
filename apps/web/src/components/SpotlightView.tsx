import type { MatchPlayerView } from "@interests/shared";
import type React from "react";

interface Props {
  match: MatchPlayerView;
}

/**
 * Turn card shown on the Turn & Deals tab during the spotlight stage. The
 * Pass Spotlight action lives in the sticky player header so it is reachable
 * from every tab.
 */
export const SpotlightView: React.FC<Props> = ({ match }) => {
  const round = match.round;
  const activeSpotlightPlayerId = round?.activeSpotlightPlayerId;
  const isMySpotlight = activeSpotlightPlayerId === match.self.playerId;
  const spotlightsCompleted = round?.spotlightsCompleted ?? 0;
  const totalSpotlights = round?.spotlightOrder.length ?? 4;
  const activePlayer = activeSpotlightPlayerId
    ? match.players.find((p) => p.playerId === activeSpotlightPlayerId)
    : undefined;

  return (
    <section className="card turn-card" data-testid="spotlight-view">
      <div className="turn-card-head">
        <div>
          <span className="eyebrow">Quarter {match.currentQuarter}</span>
          <h2>Spotlight Phase</h2>
        </div>
        <div className="pill" data-testid="spotlights-counter">
          Spotlight {Math.min(spotlightsCompleted + 1, totalSpotlights)} of{" "}
          {totalSpotlights}
        </div>
      </div>
      {isMySpotlight ? (
        <p className="turn-message turn-message-mine">
          It's your spotlight! Take one action, or use Pass Spotlight at the top
          of the screen.
        </p>
      ) : (
        <p
          className="turn-message"
          data-testid="waiting-for-spotlight-player-msg"
        >
          Waiting for {activePlayer?.nickname ?? "active player"} to complete
          spotlight...
        </p>
      )}
    </section>
  );
};
