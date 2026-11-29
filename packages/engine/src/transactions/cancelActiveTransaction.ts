import type { TransactionId } from "@interests/shared";
import { assertGameState } from "../invariants/assertGameState.js";
import type { GameState } from "../model/gameState.js";
import type { TransactionErrorCode, TransactionResult } from "./model.js";

/**
 * Pure un-revisioned domain function to cancel an active transaction.
 * Leaves GameState.revision unchanged so it can be composed into higher-level player commands.
 */
export function applyCancelActiveTransaction(
  state: GameState,
  transactionId: TransactionId,
): TransactionResult {
  const reject = (code: TransactionErrorCode): TransactionResult => ({
    ok: false,
    state,
    code,
    journalEntries: [],
  });

  if (state.activeTransaction === null) {
    return reject("NO_ACTIVE_TRANSACTION");
  }

  if (state.activeTransaction.id !== transactionId) {
    return reject("TRANSACTION_ID_MISMATCH");
  }

  const nextState: GameState = {
    ...state,
    activeTransaction: null,
  };

  return {
    ok: true,
    state: nextState,
    journalEntries: [],
  };
}

/**
 * Pure domain function to cancel an active transaction.
 * Moves no cash, changes no ownership, and emits no journal entries.
 * Increments GameState.revision by 1.
 */
export function cancelActiveTransaction(
  state: GameState,
  transactionId: TransactionId,
): TransactionResult {
  const result = applyCancelActiveTransaction(state, transactionId);
  if (!result.ok) {
    return result;
  }

  const nextState: GameState = {
    ...result.state,
    revision: state.revision + 1,
  };

  assertGameState(nextState);

  return {
    ...result,
    state: nextState,
  };
}
