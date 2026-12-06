import type {
  CommandAckResult,
  MatchPlayerView,
  PlayerCommand,
  PropertyBankQuoteView,
} from "@interests/shared";
import { useState } from "react";
import {
  formatBps,
  formatCaughtError,
  formatCents,
  formatCommandError,
  formatOwnershipPpm,
} from "../format";
import { JointPropertyPanel } from "./JointPropertyPanel";
import { PropertyAcquisitionPanel } from "./PropertyAcquisitionPanel";

function Terms({ quote }: { quote: PropertyBankQuoteView }) {
  return (
    <p>
      {quote.principalCents
        ? `${quote.rateKind} ${formatBps(quote.annualRateBps)} APR, ${quote.termQuarters} quarters; ${formatCents(quote.quarterlyPaymentCents)}/quarter, first payment next quarter.`
        : "Cash purchase."}{" "}
      Cash required {formatCents(quote.cashRequiredCents)} including{" "}
      {formatCents(quote.feeCents)} fees and{" "}
      {formatCents(quote.assetReserveCents)} property reserve. Keep{" "}
      {formatCents(quote.personalReserveCents)} in personal cash.{" "}
      {quote.principalCents > 0 && (
        <>
          Credit: {quote.creditGrade}, {quote.creditEnvironment}; maximum LTV{" "}
          {formatBps(quote.maximumLtvBps, { trim: true })}, minimum DSCR{" "}
          {(quote.minimumDscrBps / 10_000).toFixed(2)}×.
        </>
      )}
    </p>
  );
}
export function PropertyPanel({
  match,
  isPaused,
  onSendCommand,
  pinnedConsent = false,
}: {
  match: MatchPlayerView;
  /** True when an open property deal is pinned above the tabs instead. */
  pinnedConsent?: boolean;
  isPaused: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{
    label: string;
    command: PlayerCommand;
    finaleLabel?: string;
    quote?: PropertyBankQuoteView;
  } | null>(null);
  const disabled =
    isPaused ||
    pending ||
    (match.hasActiveTransaction ??
      Boolean(
        match.activeTransaction || match.businessCapital || match.jointProperty,
      )) ||
    !!match.businessCapital ||
    !!match.businessAuction ||
    match.round?.activeSpotlightPlayerId !== match.self.playerId;
  const objectiveId = match.self.selectedObjectiveId;
  const evaluation = match.self.financialDetails.objectiveEvaluation;
  const finaleEligible =
    evaluation?.status === "eligible" && evaluation.objectiveId === objectiveId;
  const withFinale = (r: {
    label: string;
    command: PlayerCommand;
    quote?: PropertyBankQuoteView;
  }) => {
    let finaleLabel: string | undefined;
    if (finaleEligible) {
      if (
        r.command.type === "BUY_PROPERTY" &&
        (objectiveId === "property-magnate" || objectiveId === "deal-maker")
      )
        finaleLabel = "Confirm purchase as Finale";
      else if (
        r.command.type === "SELL_PROPERTY" &&
        objectiveId === "deal-maker"
      )
        finaleLabel = "Confirm sale as Finale";
    }
    return finaleLabel ? { ...r, finaleLabel } : r;
  };
  async function confirm(finale = false) {
    if (!review || disabled) return;
    setPending(true);
    setError(null);
    try {
      const command: PlayerCommand =
        finale &&
        (review.command.type === "BUY_PROPERTY" ||
          review.command.type === "SELL_PROPERTY")
          ? { type: "PURSUE_FINALE", action: review.command }
          : review.command;
      const result = await onSendCommand(command);
      if (!result.ok) setError(formatCommandError(result.error));
      else setReview(null);
    } catch (error) {
      setError(formatCaughtError(error, "Property action failed"));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="property-panel" data-testid="property-panel">
      <h3>Property and bank financing</h3>
      <p>
        Each completed action uses your spotlight. Properties pay operating
        costs and asset debt before owner distributions. The bank has no
        personal guarantee.
      </p>
      {!pinnedConsent && (
        <>
          <PropertyAcquisitionPanel
            match={match}
            isPaused={isPaused}
            onSendCommand={onSendCommand}
          />
          <JointPropertyPanel
            match={match}
            isPaused={isPaused}
            onSendCommand={onSendCommand}
          />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {review && (
        <section
          className="property-review"
          aria-label="Review property action"
        >
          <h4>{review.label}</h4>
          {review.quote && <Terms quote={review.quote} />}
          <p>This action ends your spotlight.</p>
          <button
            className="btn-secondary"
            type="button"
            disabled={disabled}
            onClick={() => void confirm()}
          >
            {pending ? "Closing…" : "Confirm property action"}
          </button>{" "}
          {review.finaleLabel && (
            <>
              <button
                className="btn-gold"
                type="button"
                disabled={disabled}
                onClick={() => void confirm(true)}
              >
                {review.finaleLabel}
              </button>{" "}
            </>
          )}
          <button
            className="btn-secondary"
            type="button"
            disabled={pending}
            onClick={() => setReview(null)}
          >
            Cancel review
          </button>
        </section>
      )}
      <div className="property-grid">
        {match.self.propertyManagement?.map((position) => {
          const property = match.self.financialDetails.properties.find(
            (item) => item.id === position.assetId,
          );
          return (
            <article key={position.assetId} className="property-card">
              <h4>
                Owned property: {position.displayName ?? position.assetId}
              </h4>
              <p>
                Ownership {formatOwnershipPpm(property?.ownershipPpm ?? 0)};
                value {formatCents(property?.marketValueCents ?? 0)}; occupancy{" "}
                {formatBps(property?.occupancyBps ?? 0, { trim: true })};
                quarterly NOI {formatCents(property?.quarterlyNoiCents ?? 0)}.
              </p>
              <p>
                Property cash {formatCents(position.cashCents)}; reserve target{" "}
                {formatCents(position.reserveTargetCents)}. Current bank payoff{" "}
                {formatCents(position.payoffCents)}.
              </p>
              <p>
                Sale fee {formatCents(position.saleFeeCents)}; net proceeds
                after bank payoff {formatCents(position.netSaleProceedsCents)}.
                Earned quarter income stays with its entitled owners.
              </p>
              <div className="property-buttons">
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={disabled || !position.canSell}
                  onClick={() =>
                    setReview(
                      withFinale({
                        label: `Sell property for net ${formatCents(position.netSaleProceedsCents)}`,
                        command: {
                          type: "SELL_PROPERTY",
                          assetId: position.assetId,
                        },
                      }),
                    )
                  }
                >
                  Review sale
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={disabled || !position.canRenovate}
                  onClick={() =>
                    setReview({
                      label: `Renovate for ${formatCents(position.renovationCostCents)}; rent +5%, occupancy up to +5 points, value +80% of cost. Improvements take effect next quarter.`,
                      command: {
                        type: "RENOVATE_PROPERTY",
                        assetId: position.assetId,
                      },
                    })
                  }
                >
                  {position.renovated
                    ? "Already renovated"
                    : "Review renovation"}
                </button>
                {position.reserveTargetCents > position.cashCents && (
                  <button
                    className="btn-secondary"
                    type="button"
                    disabled={
                      disabled ||
                      match.self.availableCashCents <
                        position.reserveTargetCents - position.cashCents
                    }
                    onClick={() =>
                      setReview({
                        label: `Fund property reserve with ${formatCents(position.reserveTargetCents - position.cashCents)}`,
                        command: {
                          type: "FUND_PROPERTY_RESERVE",
                          assetId: position.assetId,
                          amountCents:
                            position.reserveTargetCents - position.cashCents,
                        },
                      })
                    }
                  >
                    Review reserve funding
                  </button>
                )}
              </div>
              <details>
                <summary>View refinancing options</summary>
                {position.refinancingQuotes.map((quote) => (
                  <div key={quote.rateKind}>
                    <h5>{quote.rateKind} refinance</h5>
                    <Terms quote={quote} />
                    <button
                      className="btn-secondary"
                      type="button"
                      disabled={disabled || !quote.canClose}
                      onClick={() =>
                        setReview({
                          label:
                            "Refinance without cash-out; close existing bank liens",
                          quote,
                          command: {
                            type: "REFINANCE_PROPERTY",
                            assetId: position.assetId,
                            rateKind: quote.rateKind,
                          },
                        })
                      }
                    >
                      Review {quote.rateKind} refinance
                    </button>
                  </div>
                ))}
              </details>
              {!position.canSell && (
                <p>
                  Use a shared property agreement for jointly owned actions;
                  whole-property sale and refinance require all owners’ consent
                  and funded bank payoff.
                </p>
              )}
            </article>
          );
        })}
        {match.self.propertyOffers?.map((offer) => (
          <article className="property-card" key={offer.catalogueId}>
            <h4>{offer.name}</h4>
            <p>
              NPC asking price {formatCents(offer.askingPriceCents)}; scheduled
              rent {formatCents(offer.scheduledQuarterlyRentCents)}/quarter;
              occupancy {formatBps(offer.occupancyBps, { trim: true })};
              operating expense ratio{" "}
              {formatBps(offer.operatingExpenseRatioBps, { trim: true })}.
            </p>
            <details>
              <summary>View cash and mortgage terms</summary>
              {offer.quotes.map((quote) => (
                <div key={`${quote.rateKind}-${quote.principalCents}`}>
                  <h5>
                    {quote.principalCents
                      ? `${quote.rateKind} mortgage`
                      : "Cash"}
                  </h5>
                  <Terms quote={quote} />
                  <button
                    className="btn-secondary"
                    type="button"
                    disabled={disabled || !quote.canClose}
                    onClick={() =>
                      setReview(
                        withFinale({
                          label: `Buy ${offer.name}`,
                          quote,
                          command: {
                            type: "BUY_PROPERTY",
                            catalogueId: offer.catalogueId,
                            principalCents: quote.principalCents,
                            rateKind: quote.rateKind,
                          },
                        }),
                      )
                    }
                  >
                    Review {quote.principalCents ? quote.rateKind : "cash"}{" "}
                    purchase
                  </button>
                  {!quote.canClose && (
                    <p>
                      Requires underwriting approval and sufficient cash after
                      reserves.
                    </p>
                  )}
                </div>
              ))}
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
