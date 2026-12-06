import type { MatchSelfView } from "@interests/shared";
import type React from "react";

export interface ConsentActionLabels {
  readonly confirm: string;
  readonly withdraw: string;
  readonly close: string;
  readonly cancel: string;
}

interface Props {
  /** True when the viewer's confirmation is currently recorded. */
  readonly confirmed: boolean;
  /** The viewer opened (and may close or cancel) the deal. */
  readonly isInitiator: boolean;
  /** Paused or a command is in flight. */
  readonly disabled: boolean;
  /** False blocks confirming (unaffordable terms, unfinished selections). */
  readonly canConfirm?: boolean;
  /** True only when every participant has confirmed. */
  readonly canClose: boolean;
  readonly labels: ConsentActionLabels;
  readonly onConfirm: () => void;
  readonly onWithdraw: () => void;
  readonly onClose: () => void;
  readonly onCancel: () => void;
  /** Present only when the viewer's own finale could close this exact deal. */
  readonly onCloseAsFinale?: () => void;
  /** Extra initiator controls, such as revising terms. */
  readonly children?: React.ReactNode;
}

/**
 * Finale eligibility for a deal: the viewer's selected objective is currently
 * eligible and is one of the objectives the engine can close this deal for.
 */
export function canOfferDealFinale(
  self: MatchSelfView,
  objectiveIds: readonly string[],
): boolean {
  const evaluation = self.financialDetails?.objectiveEvaluation;
  return (
    evaluation?.status === "eligible" &&
    evaluation.objectiveId === self.selectedObjectiveId &&
    objectiveIds.includes(evaluation.objectiveId)
  );
}

/**
 * Shared confirm / withdraw / close / cancel controls for every consent deal.
 * The initiator is confirmed automatically when opening or revising terms, so
 * they only close or cancel; counterparties confirm or withdraw.
 */
export function ConsentActionBar({
  confirmed,
  isInitiator,
  disabled,
  canConfirm = true,
  canClose,
  labels,
  onConfirm,
  onWithdraw,
  onClose,
  onCancel,
  onCloseAsFinale,
  children,
}: Props) {
  return (
    <div className="consent-action-bar" data-testid="consent-action-bar">
      {isInitiator && confirmed && (
        <p className="consent-hint" data-testid="consent-initiator-hint">
          Your confirmation is already recorded. Close the deal once everyone
          else has confirmed.
        </p>
      )}
      <div className="property-buttons">
        <button
          className={confirmed ? "btn-secondary" : "btn-primary"}
          type="button"
          data-testid="consent-confirm-toggle"
          disabled={disabled || (!confirmed && !canConfirm)}
          onClick={confirmed ? onWithdraw : onConfirm}
        >
          {confirmed ? labels.withdraw : labels.confirm}
        </button>
        {isInitiator && (
          <>
            <button
              className="btn-primary"
              type="button"
              data-testid="consent-close"
              disabled={disabled || !canClose}
              onClick={onClose}
            >
              {labels.close}
            </button>
            {onCloseAsFinale && (
              <button
                className="btn-gold"
                type="button"
                data-testid="consent-close-finale"
                disabled={disabled || !canClose}
                onClick={onCloseAsFinale}
              >
                Close as Finale
              </button>
            )}
            <button
              className="btn-secondary"
              type="button"
              data-testid="consent-cancel"
              disabled={disabled}
              onClick={onCancel}
            >
              {labels.cancel}
            </button>
            {children}
          </>
        )}
      </div>
    </div>
  );
}
