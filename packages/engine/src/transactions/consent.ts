import type { PlayerId } from "@interests/shared";

/**
 * Shared bookkeeping for the four multi-party consent machines.
 *
 * Membership is decided before transaction id or terms revision are compared,
 * so a seat that is not a party cannot probe which deal is active or which
 * revision it is on. Callers pass `isParticipant` from the active transaction
 * they already hold; this helper never inspects the command until that check
 * passes.
 *
 * Opening or revising terms records the initiator immediately when that seat
 * can confirm. Counterparties still confirm explicitly, and the initiator
 * still closes. The initiator may withdraw that automatic confirmation and
 * confirm again. A counterparty withdrawal leaves the initiator confirmed.
 *
 * `confirmable` is owned by each machine. Business capital is confirmable only
 * when the plan is ready (every loan or equity slot is selected), the initiator
 * is a participant, they are not a borrower in arrears, and their cash covers
 * their contribution. Until then `confirmedPlayerIds` stays empty so cash
 * reservations and the active-transaction invariant stay aligned.
 */
export interface ConsentCommandBinding {
  readonly transactionId: string;
  readonly expectedTermsRevision?: number;
}

export function gateConsent(
  isParticipant: boolean,
  tx: { readonly id: string; readonly termsRevision: number },
  command: ConsentCommandBinding,
  revisionRequired: boolean,
):
  | "TRANSACTION_PARTICIPANT_REQUIRED"
  | "TRANSACTION_ID_MISMATCH"
  | "STALE_TERMS_REVISION"
  | null {
  if (!isParticipant) return "TRANSACTION_PARTICIPANT_REQUIRED";
  if (command.transactionId !== tx.id) return "TRANSACTION_ID_MISMATCH";
  if (
    revisionRequired
      ? command.expectedTermsRevision !== tx.termsRevision
      : command.expectedTermsRevision !== undefined &&
        command.expectedTermsRevision !== tx.termsRevision
  )
    return "STALE_TERMS_REVISION";
  return null;
}

/** Initiator confirmation for a new or reset terms revision. Empty when not confirmable. */
export function initiatorConfirmed(
  initiator: PlayerId,
  confirmable: boolean,
): readonly PlayerId[] {
  return confirmable ? [initiator] : [];
}

/**
 * Clears every confirmation, advances the terms revision, and records the
 * initiator again when the new terms are confirmable.
 */
export function resetConsentRevision<
  T extends {
    readonly termsRevision: number;
    readonly confirmedPlayerIds: readonly PlayerId[];
  },
>(tx: T, initiator: PlayerId, confirmable: boolean): T {
  return {
    ...tx,
    termsRevision: tx.termsRevision + 1,
    confirmedPlayerIds: initiatorConfirmed(initiator, confirmable),
  };
}

export function recordConfirmation(
  confirmed: readonly PlayerId[],
  actor: PlayerId,
): readonly PlayerId[] | null {
  if (confirmed.includes(actor)) return null;
  return [...confirmed, actor];
}

export function removeConfirmation(
  confirmed: readonly PlayerId[],
  actor: PlayerId,
): readonly PlayerId[] | null {
  if (!confirmed.includes(actor)) return null;
  return confirmed.filter((id) => id !== actor);
}

export function allParticipantsConfirmed(
  required: readonly PlayerId[],
  confirmed: readonly PlayerId[],
): boolean {
  return required.every((id) => confirmed.includes(id));
}

export function isInitiator(actor: PlayerId, initiator: PlayerId): boolean {
  return actor === initiator;
}
