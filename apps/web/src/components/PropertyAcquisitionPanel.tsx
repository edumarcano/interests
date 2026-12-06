import type {
  CommandAckResult,
  ConsentTransactionCommand,
  MatchPlayerView,
  PlayerCommand,
  PropertyAcquisitionCommand,
  PropertyAcquisitionTerms,
} from "@interests/shared";
import { useState } from "react";
import {
  centsToDollarsInput,
  formatBps,
  formatCaughtError,
  formatCents,
  formatCommandError,
  formatOwnershipPpm,
  parseDollarsToCents,
  parsePercentToPpm,
  ppmToPercentInput,
} from "../format";

export function PropertyAcquisitionPanel({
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
  const [editing, setEditing] = useState(false),
    [catalogue, setCatalogue] = useState(""),
    [quoteIndex, setQuoteIndex] = useState(0);
  const [drafts, setDrafts] = useState<
    Record<string, { included: boolean; cash: string; stake: string }>
  >({});
  const tx = match.propertyAcquisition,
    self = match.self.playerId;
  const active = match.round?.activeSpotlightPlayerId === self;
  const busy =
    match.hasActiveTransaction ??
    Boolean(
      match.activeTransaction ||
        match.businessCapital ||
        match.jointProperty ||
        match.businessAuction ||
        tx,
    );
  const disabled = isPaused || pending;
  const offers = match.self.propertyOffers ?? [],
    offer = offers.find((item) => item.catalogueId === catalogue) ?? offers[0];
  const quote = offer?.quotes[quoteIndex];
  const name = (id: string) =>
    match.players.find((player) => player.playerId === id)?.nickname ?? "Buyer";
  if (!tx && (!active || busy || !offers.length)) return null;
  function beginEdit() {
    setEditing(true);
    setCatalogue(tx?.terms.catalogueId ?? offers[0]?.catalogueId ?? "");
    setQuoteIndex(0);
    setDrafts(
      Object.fromEntries(
        match.players.map((player) => {
          const buyer = tx?.terms.buyers.find(
            (item) => item.playerId === player.playerId,
          );
          return [
            player.playerId,
            {
              included: Boolean(buyer) || player.playerId === self,
              cash: buyer
                ? centsToDollarsInput(buyer.cashContributionCents)
                : "",
              stake: buyer ? ppmToPercentInput(buyer.ownershipPpm) : "",
            },
          ];
        }),
      ),
    );
  }
  async function send(
    command: PropertyAcquisitionCommand | ConsentTransactionCommand,
  ) {
    setPending(true);
    setError(null);
    try {
      const result = await onSendCommand(command);
      if (!result.ok) setError(formatCommandError(result.error));
      else setEditing(false);
    } catch (error) {
      setError(formatCaughtError(error, "Purchase agreement failed"));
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
  function propose() {
    if (!offer || !quote) return;
    const buyers: PropertyAcquisitionTerms["buyers"][number][] = [];
    for (const player of match.players) {
      const draft = drafts[player.playerId];
      if (!draft?.included) continue;
      const cashContributionCents = parseDollarsToCents(draft.cash);
      const ownershipPpm = parsePercentToPpm(draft.stake);
      if (cashContributionCents === null || ownershipPpm === null) {
        setError(
          `Enter ${player.nickname}'s cash in dollars and ownership as a percentage, with at most two and four decimals.`,
        );
        return;
      }
      buyers.push({
        playerId: player.playerId,
        cashContributionCents,
        ownershipPpm,
      });
    }
    setError(null);
    const terms: PropertyAcquisitionTerms = {
      catalogueId: offer.catalogueId,
      principalCents: quote.principalCents,
      rateKind: quote.rateKind,
      buyers,
    };
    void send(
      tx
        ? {
            type: "REVISE_PROPERTY_ACQUISITION",
            transactionId: tx.id,
            expectedTermsRevision: tx.termsRevision,
            terms,
          }
        : { type: "OPEN_PROPERTY_ACQUISITION", terms },
    );
  }
  function update(
    id: string,
    patch: Partial<{ included: boolean; cash: string; stake: string }>,
  ) {
    setDrafts((prior) => ({
      ...prior,
      [id]: { included: false, cash: "", stake: "", ...prior[id], ...patch },
    }));
  }
  return (
    <section
      className="property-review property-acquisition"
      data-testid="property-acquisition-panel"
    >
      <h3>Buy property together</h3>
      {error && <p role="alert">{error}</p>}
      {!tx && !editing && (
        <button
          className="btn-secondary"
          type="button"
          disabled={disabled}
          onClick={beginEdit}
        >
          Draft shared purchase
        </button>
      )}
      {tx && (
        <>
          <p>
            Catalogue property {tx.terms.catalogueId}. Lead buyer{" "}
            {name(tx.leadPlayerId)}. Terms revision {tx.termsRevision}.
          </p>
          <p>
            Price {formatCents(tx.quote.askingPriceCents)}; fee{" "}
            {formatCents(tx.quote.feeCents)}; property reserve{" "}
            {formatCents(tx.quote.assetReserveCents)}. Total buyer cash{" "}
            {formatCents(tx.quote.cashRequiredCents)}.
          </p>
          <p>
            {tx.quote.principalCents ? (
              <>
                Asset mortgage {formatCents(tx.quote.principalCents)},{" "}
                {tx.quote.rateKind} {formatBps(tx.quote.annualRateBps)} APR for{" "}
                {tx.quote.termQuarters} quarters;{" "}
                {formatCents(tx.quote.quarterlyPaymentCents)}/quarter from Q
                {tx.quote.firstDueQuarter}.
              </>
            ) : (
              "Cash purchase."
            )}{" "}
            No personal guarantee or automatic partner cash calls. Each buyer
            explicitly funds only the listed contribution.
          </p>
          <ul>
            {tx.terms.buyers.map((buyer) => (
              <li key={buyer.playerId}>
                {name(buyer.playerId)} pays{" "}
                {formatCents(buyer.cashContributionCents)}, receives{" "}
                {formatOwnershipPpm(buyer.ownershipPpm)} ownership:{" "}
                {tx.confirmedPlayerIds.includes(buyer.playerId)
                  ? buyer.playerId === tx.leadPlayerId
                    ? "confirmed (initiator)"
                    : "confirmed"
                  : "awaiting confirmation"}
                .
              </li>
            ))}
          </ul>
          <p>
            The lead keeps their own personal reserve. Acquired property income
            begins next quarter. Closing or cancelling ends the lead's
            spotlight.
          </p>
          <div className="property-buttons">
            <button
              className="btn-secondary"
              type="button"
              disabled={disabled}
              onClick={() =>
                send(
                  bound(
                    tx.confirmedPlayerIds.includes(self)
                      ? "WITHDRAW_TRANSACTION"
                      : "CONFIRM_TRANSACTION",
                  ),
                )
              }
            >
              {tx.confirmedPlayerIds.includes(self)
                ? tx.leadPlayerId === self
                  ? "Withdraw confirmation"
                  : "Withdraw purchase confirmation"
                : "Confirm exact purchase terms"}
            </button>
            {tx.leadPlayerId === self && (
              <>
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={
                    disabled ||
                    !tx.terms.buyers.every((buyer) =>
                      tx.confirmedPlayerIds.includes(buyer.playerId),
                    )
                  }
                  onClick={() => send(bound("CLOSE_TRANSACTION"))}
                >
                  Close shared property purchase
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={disabled}
                  onClick={beginEdit}
                >
                  Revise purchase terms
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={disabled}
                  onClick={() => send(bound("CANCEL_TRANSACTION"))}
                >
                  Cancel shared purchase
                </button>
              </>
            )}
          </div>
        </>
      )}
      {editing && (!tx || tx.leadPlayerId === self) && (
        <fieldset disabled={disabled}>
          <legend>Negotiate buyer cash and ownership</legend>
          <label>
            Shared purchase property{" "}
            <select
              value={offer?.catalogueId ?? ""}
              onChange={(event) => {
                setCatalogue(event.target.value);
                setQuoteIndex(0);
              }}
            >
              {offers.map((item) => (
                <option key={item.catalogueId} value={item.catalogueId}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Shared purchase financing{" "}
            <select
              value={quoteIndex}
              onChange={(event) => setQuoteIndex(Number(event.target.value))}
            >
              {offer?.quotes.map((item, index) => (
                <option
                  key={`${item.rateKind}-${item.principalCents}`}
                  value={index}
                >
                  {item.principalCents
                    ? `${item.rateKind} mortgage ${formatCents(item.principalCents)}`
                    : "Cash"}
                </option>
              ))}
            </select>
          </label>
          {quote && (
            <p>
              Engine quote: total buyer cash{" "}
              {formatCents(quote.cashRequiredCents)}, fee{" "}
              {formatCents(quote.feeCents)}, asset reserve{" "}
              {formatCents(quote.assetReserveCents)}. Lead retains{" "}
              {formatCents(quote.personalReserveCents)} personal cash.{" "}
              {quote.principalCents > 0 &&
                `${formatBps(quote.annualRateBps)} APR, ${formatCents(quote.quarterlyPaymentCents)}/quarter.`}{" "}
              Partner funds cannot replace that personal reserve.
            </p>
          )}
          {match.players.map((player) => (
            <div key={player.playerId}>
              <label>
                <input
                  type="checkbox"
                  aria-label={`Include ${player.nickname}`}
                  checked={drafts[player.playerId]?.included ?? false}
                  disabled={player.playerId === self}
                  onChange={(event) =>
                    update(player.playerId, { included: event.target.checked })
                  }
                />{" "}
                {player.nickname}
              </label>
              {drafts[player.playerId]?.included && (
                <>
                  <label>
                    {player.nickname} cash contribution ($){" "}
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={drafts[player.playerId]?.cash ?? ""}
                      onChange={(event) =>
                        update(player.playerId, { cash: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    {player.nickname} ownership (%){" "}
                    <input
                      type="number"
                      min="0.0001"
                      max="100"
                      step="0.0001"
                      value={drafts[player.playerId]?.stake ?? ""}
                      onChange={(event) =>
                        update(player.playerId, { stake: event.target.value })
                      }
                    />
                  </label>
                </>
              )}
            </div>
          ))}
          <p>
            Include at least two funded buyers. Cash must equal the engine quote
            and ownership must sum to exactly 100%. Revised terms clear every
            confirmation.
          </p>
          <button className="btn-secondary" type="button" onClick={propose}>
            {tx
              ? "Submit revised purchase terms"
              : "Propose shared property purchase"}
          </button>{" "}
          <button
            className="btn-secondary"
            type="button"
            onClick={() => setEditing(false)}
          >
            Cancel purchase draft
          </button>
        </fieldset>
      )}
    </section>
  );
}
