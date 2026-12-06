import type { MatchSelfBusinessAssetView } from "@interests/shared";
import { formatCentsCompact } from "../format";

export const EXPANSION_CAP_HINT = "Up to max($10,000, 25% EV) per quarter";

/**
 * Committed-but-not-yet-effective expansion, exactly as the server projects
 * it. Renders nothing when no capital is pending.
 */
export function PendingExpansionBadge({
  asset,
  testId,
}: {
  asset: Pick<
    MatchSelfBusinessAssetView,
    | "pendingExpansionCents"
    | "pendingExpansionEffectiveQuarter"
    | "pendingExpansionAnnualProfitCents"
  >;
  testId?: string;
}) {
  if (!(asset.pendingExpansionCents > 0)) return null;
  return (
    <span className="pending-expansion-badge" data-testid={testId}>
      Pending expansion {formatCentsCompact(asset.pendingExpansionCents)}
      {asset.pendingExpansionEffectiveQuarter !== null &&
        ` · effective Q${asset.pendingExpansionEffectiveQuarter}`}
      {asset.pendingExpansionAnnualProfitCents > 0 &&
        ` · +${formatCentsCompact(asset.pendingExpansionAnnualProfitCents)}/yr profit`}
    </span>
  );
}
