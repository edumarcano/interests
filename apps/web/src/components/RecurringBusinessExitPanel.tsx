import type {
  CommandAckResult,
  MatchPlayerView,
  PlayerCommand,
  RecurringBusinessExitQuote,
} from "@interests/shared";
import { useEffect, useState } from "react";
import { formatCaughtError, formatCents, formatCommandError } from "../format";

export function RecurringBusinessExitPanel({
  match,
  isPaused,
  onSendCommand,
}: {
  match: MatchPlayerView;
  isPaused: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
}) {
  const [review, setReview] = useState<RecurringBusinessExitQuote | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const currentQuoteId = match.self.recurringOpportunity?.businessExitQuote?.id;
  useEffect(() => {
    setReview((current) => (current?.id === currentQuoteId ? current : null));
  }, [currentQuoteId]);
  const card = match.self.recurringOpportunity;
  if (card?.action !== "npc-business-exit" || card.status !== "available")
    return null;
  const quote = card.businessExitQuote;
  const disabled =
    isPaused ||
    pending ||
    Boolean(match.hasActiveTransaction) ||
    match.round?.activeSpotlightPlayerId !== match.self.playerId;
  const objective = match.self.financialDetails?.objectiveEvaluation;
  const canPursueFinale =
    objective?.status === "eligible" &&
    ["founder", "deal-maker"].includes(objective.objectiveId);
  async function close(pursueFinale = false) {
    if (!review || disabled || (pursueFinale && !canPursueFinale)) return;
    setPending(true);
    setError("");
    try {
      const action = {
        type: "SELL_RECURRING_BUSINESS" as const,
        opportunityId: card!.id,
        quoteId: review.id,
      };
      const result = await onSendCommand(
        pursueFinale ? { type: "PURSUE_FINALE", action } : action,
      );
      if (!result.ok) setError(formatCommandError(result.error));
      else setReview(null);
    } catch (cause) {
      setError(
        formatCaughtError(cause, "Sale failed. Review the current quote."),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section data-testid="recurring-business-exit-panel">
      <p>
        The buyer's operating bid is fixed for this card. Closing ends your
        spotlight. The company keeps its original cash; current-quarter earned
        work and ownership income stays with the entitled players. Your future
        owner work ends.
      </p>
      {error && <p role="alert">{error}</p>}
      {!quote ? (
        <p>
          No funded closing quote is currently available for this matched
          company.
        </p>
      ) : (
        <>
          <p>
            Fixed operating bid {formatCents(quote.operatingEnterpriseBidCents)}{" "}
            against the matched operating reference{" "}
            {formatCents(quote.referenceEnterpriseValueCents)}.
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={disabled}
            onClick={() => {
              setReview(quote);
              setError("");
            }}
          >
            Review matched business sale
          </button>
        </>
      )}
      {review && (
        <section
          aria-label="Review matched business sale"
          className="property-review"
        >
          <p>
            {match.self.ownedAssets?.find(
              (asset) => asset.id === review.assetId,
            )?.displayName ?? "Your company"}
            . Gross buyer consideration{" "}
            {formatCents(review.grossConsiderationCents)}, including{" "}
            {formatCents(review.companyCashIncludedCents)} company cash once.
          </p>
          <p>
            Sale fee {formatCents(review.saleFeeCents)}; exact bank payoff{" "}
            {formatCents(review.bankPayoffCents)}, including{" "}
            {formatCents(review.bankInterestPaidCents)} earned interest.
          </p>
          <p>
            Operating claims {formatCents(review.operatingArrearsPaidCents)};
            worker claims {formatCents(review.workArrearsPaidCents)}. These are
            paid before owner proceeds.
          </p>
          <p>
            Your net sale proceeds: {formatCents(review.sellerNetCents)}. Any
            separate earned worker claim is paid to that worker.
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={disabled}
            onClick={() => close()}
          >
            {pending ? "Closing sale…" : "Confirm matched business sale"}
          </button>{" "}
          {canPursueFinale && (
            <button
              type="button"
              className="btn-secondary"
              disabled={disabled}
              onClick={() => close(true)}
            >
              Pursue finale with reviewed sale
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => setReview(null)}
          >
            Cancel business sale review
          </button>
        </section>
      )}
    </section>
  );
}
