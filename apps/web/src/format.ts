import type {
  CashTier,
  DeedCondition,
  EconomyState,
} from "@interests/v2-rules";
import { CASH_TIER_LABELS, DEED_CONDITION_LABELS } from "@interests/v2-rules";

export function formatMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs === 0) return "$0";
  if (abs % 1_000 === 0) {
    return `${sign}$${abs / 1_000}k`;
  }
  if (abs % 100 === 0) {
    return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}$${abs.toLocaleString("en-US")}`;
}

export function formatSignedMoney(amount: number): string {
  if (amount > 0) return `+${formatMoney(amount)}`;
  if (amount < 0) return formatMoney(amount);
  return "$0";
}

export function formatCountdownSeconds(
  endsAtMs: number | null,
  nowMs: number,
): number {
  if (endsAtMs === null) return 0;
  return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1_000));
}

export function formatEconomyLabel(economy: EconomyState): string {
  switch (economy) {
    case "BOOM":
      return "Boom";
    case "STEADY":
      return "Steady";
    case "RECESSION":
      return "Recession";
  }
}

export function formatEconomyShort(economy: EconomyState): string {
  switch (economy) {
    case "BOOM":
      return "Boom";
    case "STEADY":
      return "Std";
    case "RECESSION":
      return "Rec";
  }
}

export function formatCashTier(tier: CashTier): string {
  return CASH_TIER_LABELS[tier];
}

export function formatConditionLabel(condition: DeedCondition): string {
  return DEED_CONDITION_LABELS[condition];
}
