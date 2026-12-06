import type { MatchEconomicConditionsView } from "@interests/shared";
import { formatBps } from "../format";

export function EconomicConditionsSummary({
  conditions,
}: {
  conditions?: MatchEconomicConditionsView;
}) {
  if (!conditions) return null;
  return (
    <p data-testid="economic-conditions">
      Base rate {formatBps(conditions.baseRateBps)} · Annual inflation{" "}
      {formatBps(conditions.annualInflationBps)} · Credit{" "}
      {conditions.creditEnvironment}
    </p>
  );
}
