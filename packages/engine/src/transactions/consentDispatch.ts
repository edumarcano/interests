import type {
  ConsentTransactionCommand,
  PlayerId,
  TransactionId,
} from "@interests/shared";
import type { ActionResult } from "../game/actions";
import { cancelActiveTransactionAndAdvanceSpotlight } from "../game/round";
import type { GameState } from "../model/gameState";
import { applyBusinessCapitalConsent } from "./businessCapital";
import { applyJointPropertyConsent } from "./jointProperty";
import { applyPropertyAcquisitionConsent } from "./propertyAcquisition";
import { applySharedRecurringConsent } from "./sharedRecurringAcquisition";

/**
 * Routes one generic consent command to the active deal.
 * Each machine checks party membership before comparing the transaction id
 * or terms revision. A sealed auction has no consent revision: cancellation
 * uses the existing spotlight-and-id path, and confirm/withdraw/close never
 * consult the supplied id.
 */
export function applyConsentCommand(
  state: GameState,
  actor: PlayerId,
  command: ConsentTransactionCommand,
): ActionResult {
  const reject = (
    code: "NO_ACTIVE_TRANSACTION" | "TRANSACTION_PARTICIPANT_REQUIRED",
  ): ActionResult => ({
    ok: false,
    state,
    code,
    journalEntries: [],
  });
  const tx = state.activeTransaction;
  if (!tx) return reject("NO_ACTIVE_TRANSACTION");
  switch (tx.kind) {
    case "business-capital":
      return applyBusinessCapitalConsent(state, actor, command);
    case "joint-property":
      return applyJointPropertyConsent(state, actor, command);
    case "property-acquisition":
      return applyPropertyAcquisitionConsent(state, actor, command);
    case "shared-recurring-acquisition":
      return applySharedRecurringConsent(state, actor, command);
    case "business-auction":
      if (command.type !== "CANCEL_TRANSACTION")
        return reject("TRANSACTION_PARTICIPANT_REQUIRED");
      if (!command.transactionId)
        return {
          ok: false,
          state,
          code: "INVALID_ACTION",
          journalEntries: [],
        };
      return cancelActiveTransactionAndAdvanceSpotlight(
        state,
        actor,
        command.transactionId as TransactionId,
      );
    default: {
      const unexpected: never = tx;
      throw new Error(
        `Consent is undefined for transaction ${JSON.stringify(unexpected)}`,
      );
    }
  }
}
