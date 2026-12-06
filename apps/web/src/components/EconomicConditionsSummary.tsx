import type { MatchEconomicConditionsView } from "@interests/shared";
import {
  formatBps,
  formatCreditEnvironment,
  formatEconomicActivity,
  fundShortLabel,
} from "../format";

/** Public, observable conditions only: never the hidden economic regime. */
export function EconomicConditionsSummary({
  conditions,
}: {
  conditions?: MatchEconomicConditionsView;
}) {
  if (!conditions) return null;
  const returns = conditions.lastMarketReturnsBps;
  return (
    <section
      className="economic-conditions"
      data-testid="economic-conditions"
      aria-label="Economic conditions"
    >
      <h3>Economic conditions</h3>
      <dl className="stat-grid">
        <div>
          <dt>Base rate</dt>
          <dd data-testid="economic-base-rate">
            {formatBps(conditions.baseRateBps)}
            {conditions.baseRateChangeBps !== 0 &&
              ` (${formatBps(conditions.baseRateChangeBps, { signed: true })})`}
          </dd>
        </div>
        <div>
          <dt>Annual inflation</dt>
          <dd>{formatBps(conditions.annualInflationBps)}</dd>
        </div>
        <div>
          <dt>Credit environment</dt>
          <dd>{formatCreditEnvironment(conditions.creditEnvironment)}</dd>
        </div>
        <div>
          <dt>Economic activity</dt>
          <dd data-testid="economic-activity">
            {formatEconomicActivity(conditions.economicActivity)}
          </dd>
        </div>
      </dl>
      {returns !== null && (
        <p data-testid="economic-market-returns">
          Last quarter's fund returns:{" "}
          {Object.entries(returns)
            .map(
              ([id, bps]) =>
                `${fundShortLabel(id)} ${formatBps(bps, { signed: true })}`,
            )
            .join(" · ")}
        </p>
      )}
    </section>
  );
}
