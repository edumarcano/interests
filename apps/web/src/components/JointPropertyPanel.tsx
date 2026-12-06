import type {
  CommandAckResult,
  ConsentTransactionCommand,
  JointPropertyTerms,
  MatchPlayerView,
  PlayerCommand,
} from "@interests/shared";
import { useState } from "react";
import {
  formatBps,
  formatCaughtError,
  formatCents,
  formatCommandError,
  formatOwnershipPpm,
} from "../format";
import { ConsentActionBar, canOfferDealFinale } from "./ConsentActionBar";

const choices: readonly { label: string; terms: JointPropertyTerms }[] = [
  { label: "sale", terms: { kind: "sale" } },
  { label: "renovation", terms: { kind: "renovation" } },
  { label: "fixed refinance", terms: { kind: "refinance", rateKind: "fixed" } },
  {
    label: "variable refinance",
    terms: { kind: "refinance", rateKind: "variable" },
  },
];
export function JointPropertyPanel({
  match,
  isPaused,
  onSendCommand,
}: {
  match: MatchPlayerView;
  isPaused: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null);
  const tx = match.jointProperty,
    self = match.self.playerId;
  const active = match.round?.activeSpotlightPlayerId === self;
  const blocked = isPaused || pending;
  const busy =
    match.hasActiveTransaction ??
    Boolean(match.activeTransaction || match.businessCapital || tx);
  const shared =
    match.self.financialDetails?.properties.filter(
      (property) =>
        property.ownershipPpm > 0 && property.ownershipPpm < 1_000_000,
    ) ?? [];
  if (!tx && (!active || busy || !shared.length)) return null;
  const propertyName = (assetId: string) =>
    shared.find((property) => property.id === assetId)?.displayName ??
    match.self.propertyManagement?.find((item) => item.assetId === assetId)
      ?.displayName ??
    `Property ${assetId}`;
  const name = (id: string) =>
    match.players.find((player) => player.playerId === id)?.nickname ?? "Owner";
  async function send(command: PlayerCommand) {
    setPending(true);
    setError(null);
    try {
      const result = await onSendCommand(command);
      if (!result.ok) setError(formatCommandError(result.error));
    } catch (error) {
      setError(
        formatCaughtError(error, "Property agreement could not be sent"),
      );
    } finally {
      setPending(false);
    }
  }
  const bound = (
    type: ConsentTransactionCommand["type"],
  ): ConsentTransactionCommand => ({
    type,
    transactionId: tx!.id,
    expectedTermsRevision: tx!.termsRevision,
  });
  return (
    <section className="property-review" data-testid="joint-property-panel">
      <h3>Shared property agreement</h3>
      {error && <p role="alert">{error}</p>}
      {!tx ? (
        <>
          {shared.map((property) => (
            <div key={property.id}>
              <h4>{property.displayName ?? `Property ${property.id}`}</h4>
              <p>
                Every current owner must confirm the same quote. You are the
                explicit cash payer for any renovation or refinance; partners
                receive no automatic cash call.
              </p>
              <div className="property-buttons">
                {choices.map((choice) => (
                  <button
                    className="btn-secondary"
                    key={choice.label}
                    type="button"
                    disabled={blocked}
                    onClick={() =>
                      send({
                        type: "OPEN_JOINT_PROPERTY",
                        assetId: property.id,
                        terms: choice.terms,
                      })
                    }
                  >
                    Propose joint {choice.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <p>
            {propertyName(tx.assetId)}. Terms revision {tx.termsRevision}.
            Opening a proposal spends no money; closing or cancelling ends the
            initiator’s spotlight.
          </p>
          {tx.quote.kind === "sale" ? (
            <>
              <p>
                Sale price {formatCents(tx.quote.salePriceCents)}; fee{" "}
                {formatCents(tx.quote.feeCents)}; bank payoff{" "}
                {formatCents(tx.quote.payoffCents)}; net proceeds{" "}
                {formatCents(tx.quote.netProceedsCents)}.
              </p>
              <ul>
                {tx.participantIds.map((id) => (
                  <li key={id}>
                    {name(id)} receives{" "}
                    {formatCents(
                      tx.quote.kind === "sale"
                        ? (tx.quote.proceedsByPlayer[id] ?? 0)
                        : 0,
                    )}
                    .
                  </li>
                ))}
              </ul>
              <p>Earned quarter income stays with the entitled owners.</p>
            </>
          ) : tx.quote.kind === "renovation" ? (
            <p>
              {name(tx.quote.payerPlayerId)} alone pays{" "}
              {formatCents(tx.quote.cashRequiredCents)}. Effective Q
              {tx.quote.effectiveQuarter}: rent +
              {formatBps(tx.quote.rentIncreaseBps, { trim: true })}, occupancy +
              {formatBps(tx.quote.occupancyIncreaseBps, { trim: true })} points,
              value +{formatCents(tx.quote.valueIncreaseCents)}.
            </p>
          ) : (
            <p>
              {name(tx.quote.payerPlayerId)} alone pays{" "}
              {formatCents(tx.quote.cashRequiredCents)}, including{" "}
              {formatCents(tx.quote.feeCents)} fees. Replacement principal{" "}
              {formatCents(tx.quote.principalCents)} at{" "}
              {formatBps(tx.quote.annualRateBps)} {tx.quote.rateKind},{" "}
              {tx.quote.termQuarters} quarters;{" "}
              {formatCents(tx.quote.quarterlyPaymentCents)}/quarter from Q
              {tx.quote.firstDueQuarter}. Property reserve{" "}
              {formatCents(tx.quote.assetReserveCents)}. No cash out or personal
              guarantee.
            </p>
          )}
          <p>Your cash commitment: {formatCents(tx.yourCashRequiredCents)}.</p>
          <ul>
            {tx.participantIds.map((id) => (
              <li key={id}>
                {name(id)} (
                {formatOwnershipPpm(tx.ownershipByPlayerPpm[id] ?? 0)}):{" "}
                {tx.confirmedPlayerIds.includes(id)
                  ? id === tx.initiatorPlayerId
                    ? "confirmed (initiator)"
                    : "confirmed"
                  : "awaiting confirmation"}
              </li>
            ))}
          </ul>
          <ConsentActionBar
            confirmed={tx.confirmedPlayerIds.includes(self)}
            isInitiator={tx.initiatorPlayerId === self}
            disabled={blocked}
            canClose={tx.participantIds.every((id) =>
              tx.confirmedPlayerIds.includes(id),
            )}
            labels={{
              confirm: "Confirm exact property terms",
              withdraw:
                tx.initiatorPlayerId === self
                  ? "Withdraw confirmation"
                  : "Withdraw property confirmation",
              close: "Close shared property agreement",
              cancel: "Cancel shared property agreement",
            }}
            onConfirm={() => send(bound("CONFIRM_TRANSACTION"))}
            onWithdraw={() => send(bound("WITHDRAW_TRANSACTION"))}
            onClose={() => send(bound("CLOSE_TRANSACTION"))}
            onCancel={() => send(bound("CANCEL_TRANSACTION"))}
            onCloseAsFinale={
              canOfferDealFinale(
                match.self,
                tx.terms.kind === "sale" ? ["deal-maker"] : [],
              )
                ? () =>
                    send({
                      type: "PURSUE_FINALE",
                      action: {
                        type: "CLOSE_TRANSACTION",
                        transactionId: tx.id,
                        expectedTermsRevision: tx.termsRevision,
                      },
                    })
                : undefined
            }
          />
          {tx.initiatorPlayerId === self && (
            <details>
              <summary>Revise proposal and clear confirmations</summary>
              <div className="property-buttons">
                {choices.map((choice) => (
                  <button
                    className="btn-secondary"
                    key={choice.label}
                    type="button"
                    disabled={blocked}
                    onClick={() =>
                      send({
                        type: "REVISE_JOINT_PROPERTY",
                        transactionId: tx.id,
                        expectedTermsRevision: tx.termsRevision,
                        terms: choice.terms,
                      })
                    }
                  >
                    Change to {choice.label}
                  </button>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
