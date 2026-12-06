import { PROPERTY_CATALOGUE } from "@interests/rules";
import type { AssetId } from "@interests/shared";
import type { Asset, GameState, Loan } from "../model/gameState";

/**
 * Human-readable names are derived from persisted creation metadata, then
 * catalogue data, then a readable ordinal fallback. Raw asset IDs never leak.
 */
export function assetDisplayName(state: GameState, asset: Asset): string {
  if (asset.displayName) return asset.displayName;
  if (asset.kind === "property") {
    const listing = PROPERTY_CATALOGUE.find(
      (item) => item.id === asset.catalogueId,
    );
    if (listing) return listing.name;
  }
  const siblings = Object.values(state.finance.assetsById)
    .filter((candidate) => candidate.kind === asset.kind)
    .map((candidate) => candidate.id)
    .sort();
  const ordinal = siblings.indexOf(asset.id) + 1;
  return asset.kind === "business"
    ? `Business ${ordinal}`
    : `Rental property ${ordinal}`;
}

export function loanDisplayName(state: GameState, loan: Loan): string {
  const named = (assetId: AssetId | undefined, fallback: string): string => {
    const asset = assetId ? state.finance.assetsById[assetId] : undefined;
    return asset ? assetDisplayName(state, asset) : fallback;
  };
  switch (loan.kind) {
    case "player-loan":
      return "Player loan";
    case "npc-loan":
      return `Loan to ${loan.borrowerName}`;
    case "company-loan":
      return `Company loan — ${named(loan.borrowerAssetId, "Company")}`;
    case "asset-bank-loan":
      return loan.purpose === "property-mortgage"
        ? `Bank mortgage — ${named(loan.borrowerAssetId, "Property")}`
        : `Bank acquisition loan — ${named(loan.borrowerAssetId, "Company")}`;
    case "legacy-bank-loan":
      return loan.purpose === "property-mortgage"
        ? `Bank mortgage — ${named(loan.relatedAssetId, "Property")}`
        : "Personal bank loan";
  }
}
