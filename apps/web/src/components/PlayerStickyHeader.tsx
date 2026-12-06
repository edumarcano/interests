import type {
  CommandAckResult,
  MatchPlayerView,
  PlayerCommand,
} from "@interests/shared";
import { useState } from "react";
import { formatCaughtError, formatCents, formatCommandError } from "../format";

interface Props {
  match: MatchPlayerView;
  isPaused: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
}

/**
 * Always-visible status strip for the active match: quarter, whose turn it is,
 * spendable cash and the one Pass Spotlight control.
 */
export function PlayerStickyHeader({ match, isPaused, onSendCommand }: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const round = match.round;
  if (!round) return null;

  const isFinished = Boolean(match.result) || match.phase === "finished";
  const activeId = round.activeSpotlightPlayerId;
  const isMyTurn =
    round.stage === "spotlight" && activeId === match.self.playerId;
  const activeName = activeId
    ? match.players.find((player) => player.playerId === activeId)?.nickname
    : undefined;
  const hasDeal = Boolean(
    match.hasActiveTransaction ||
      match.activeTransaction ||
      match.businessCapital ||
      match.businessAuction,
  );
  const canPass = isMyTurn && !hasDeal && !isPaused && !isFinished;
  const turnLabel = isMyTurn
    ? "Your Turn"
    : round.stage === "round-start"
      ? "Round Start"
      : `${activeName ?? "Another player"}'s Turn`;

  const handlePass = async () => {
    if (!canPass || submitting) return;
    try {
      setSubmitting(true);
      setError(null);
      const res = await onSendCommand({ type: "PASS_SPOTLIGHT" });
      if (!res.ok) setError(formatCommandError(res.error));
    } catch (err: unknown) {
      setError(formatCaughtError(err, "Failed to submit command"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <header
      className="player-sticky-header"
      data-testid="player-sticky-header"
      style={{ position: "sticky", top: 0, zIndex: 20 }}
    >
      <div className="psh-row">
        <span className="psh-quarter" data-testid="header-quarter">
          Quarter {match.currentQuarter}
        </span>
        <span
          className={`psh-turn${isMyTurn ? " psh-turn-mine" : ""}`}
          data-testid="header-turn-badge"
        >
          {turnLabel}
        </span>
        <span className="psh-cash">
          <span className="psh-cash-label">Available</span>
          <strong data-testid="header-available-cash">
            {formatCents(match.self.availableCashCents)}
          </strong>
          {match.self.reservedCashCents > 0 && (
            <span className="psh-reserved" data-testid="header-reserved-cash">
              {formatCents(match.self.reservedCashCents)} reserved
            </span>
          )}
        </span>
        {canPass && (
          <button
            type="button"
            className="btn-primary psh-pass"
            onClick={handlePass}
            disabled={submitting}
            id="pass-spotlight-btn"
            data-testid="pass-spotlight-btn"
          >
            {submitting
              ? "Passing..."
              : error
                ? "Retry Pass Spotlight"
                : "Pass Spotlight"}
          </button>
        )}
      </div>
      {error && (
        <div
          className="error-banner"
          role="alert"
          data-testid="spotlight-error-banner"
        >
          {error}
        </div>
      )}
    </header>
  );
}
