import type {
  CommandAckResult,
  MatchPlayerView,
  PlayerCommand,
} from "@interests/shared";
import type React from "react";
import { useState } from "react";
import { formatCaughtError, formatCommandError } from "../format";

interface Props {
  match: MatchPlayerView;
  isHost: boolean;
  isPaused: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
}

/** Round status card on the Turn & Deals tab: quarter and Begin Round. */
export const RoundStartView: React.FC<Props> = ({
  match,
  isHost,
  isPaused,
  onSendCommand,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleBeginRound = async () => {
    if (!isHost || isPaused || submitting) return;
    try {
      setSubmitting(true);
      setError(null);
      const res = await onSendCommand({ type: "BEGIN_ROUND" });
      if (!res.ok) {
        setError(formatCommandError(res.error));
      }
    } catch (err: unknown) {
      setError(formatCaughtError(err, "Failed to submit command"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card turn-card" data-testid="round-start-view">
      <div className="turn-card-center">
        <span className="eyebrow">Round Overview</span>
        <h2 data-testid="quarter-heading">Quarter {match.currentQuarter}</h2>
        <p className="muted">
          All objectives have been chosen. The board is ready to begin the
          quarter.
        </p>
      </div>

      {error && (
        <div
          className="error-banner"
          role="alert"
          data-testid="round-start-error-banner"
        >
          {error}
        </div>
      )}

      <div className="turn-card-actions">
        {isHost ? (
          <button
            type="button"
            className="btn-gold"
            onClick={handleBeginRound}
            disabled={isPaused || submitting}
            style={{ minWidth: 200 }}
            id="begin-round-btn"
            data-testid="begin-round-btn"
          >
            {submitting
              ? "Starting..."
              : error
                ? "Retry Begin Round"
                : "Begin Round"}
          </button>
        ) : (
          <p className="muted" data-testid="waiting-for-host-round-msg">
            Waiting for host to begin round...
          </p>
        )}
      </div>
    </section>
  );
};
