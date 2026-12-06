import type { MatchPlayerView, PublicEconomicAction } from "@interests/shared";
import { formatOwnershipPpm } from "../format";

const actionLabels: Readonly<Record<PublicEconomicAction, string>> = {
  "property-purchase": "Purchased property",
  "property-sale": "Sold property",
  "property-improvement": "Improved property",
  "property-refinancing": "Refinanced property",
  "business-purchase": "Acquired a business",
  "business-sale": "Sold a business",
  "business-stake-transfer": "Transferred a business stake",
  "business-capital-raise": "Raised business equity",
  "business-expansion": "Expanded a business",
  "executive-ownership": "Accepted an ownership-linked executive position",
  "public-fund-trade": "Traded public funds",
  "market-loan": "Funded a market loan",
  "work-status": "Confirmed a position outside paid work",
};

type PublicPositionPlayer = MatchPlayerView["players"][number];

/** Human asset names the viewer is allowed to see; others stay generic. */
function ownAssetNames(match: MatchPlayerView): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const asset of match.self.ownedAssets ?? [])
    if (asset.displayName) names.set(asset.id, asset.displayName);
  for (const position of match.self.propertyManagement ?? [])
    if (position.displayName) names.set(position.assetId, position.displayName);
  for (const property of match.self.financialDetails?.properties ?? [])
    if (property.displayName) names.set(property.id, property.displayName);
  return names;
}

function PositionBody({
  player,
  match,
  nicknames,
  assetNames,
}: {
  player: PublicPositionPlayer;
  match: MatchPlayerView;
  nicknames: ReadonlyMap<string, string>;
  assetNames: ReadonlyMap<string, string>;
}) {
  const { publicPosition } = player;
  if (!publicPosition) return null;
  const { assets, latestAction } = publicPosition;
  return (
    <>
      <p>
        Liquidity {publicPosition.liquidity} · Leverage{" "}
        {publicPosition.leverage} · Cash flow {publicPosition.cashFlow}
      </p>
      {assets.length ? (
        <ul>
          {assets.map(({ assetId, kind, ownershipPpm, partnerIds }) => (
            <li key={assetId}>
              {assetNames.get(assetId) ??
                (kind === "property"
                  ? "Property interest"
                  : "Business interest")}
              {" · "}
              {formatOwnershipPpm(ownershipPpm)} ownership
              {partnerIds.length > 0 &&
                ` · With ${partnerIds.map((id) => nicknames.get(id) ?? "another player").join(", ")}`}
            </li>
          ))}
        </ul>
      ) : (
        <p>No property or business interests.</p>
      )}
      {latestAction && (
        <p data-testid={`latest-action-${player.playerId}`}>
          {actionLabels[latestAction.kind]} in Q{latestAction.quarter}.
        </p>
      )}
    </>
  );
}

export function PublicPosition({
  match,
  variant = "details",
}: {
  match: MatchPlayerView;
  variant?: "details" | "cards";
}) {
  const nicknames = new Map(
    match.players.map(({ playerId, nickname }) => [playerId, nickname]),
  );
  if (!match.players.some((player) => player.publicPosition)) return null;
  const assetNames = ownAssetNames(match);

  if (variant === "cards") {
    return (
      <section
        className="card"
        aria-label="Public positions"
        data-testid="public-positions-panel"
      >
        <h3 className="section-label">Public positions</h3>
        <div className="grid-2">
          {match.players.map((player) => {
            if (!player.publicPosition) return null;
            return (
              <article
                key={player.playerId}
                className="position-card"
                aria-label={`${player.nickname} public position`}
                data-testid={`public-position-${player.playerId}`}
              >
                <h4>
                  {player.nickname}
                  {player.playerId === match.self.playerId && " (You)"}
                </h4>
                <PositionBody
                  player={player}
                  match={match}
                  nicknames={nicknames}
                  assetNames={assetNames}
                />
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <details className="card">
      <summary>Public positions</summary>
      {match.players.map((player) => {
        if (!player.publicPosition) return null;
        return (
          <section
            key={player.playerId}
            aria-label={`${player.nickname} public position`}
          >
            <h3>{player.nickname}</h3>
            <PositionBody
              player={player}
              match={match}
              nicknames={nicknames}
              assetNames={assetNames}
            />
          </section>
        );
      })}
    </details>
  );
}
export function WinningEconomicAction({ match }: { match: MatchPlayerView }) {
  const result = match.result;
  if (result?.kind !== "objective-victory") return null;
  const action = match.players.find(
    ({ playerId }) => playerId === result.winnerPlayerId,
  )?.publicPosition?.latestAction;
  return action?.quarter === result.completedQuarter ? (
    <p data-testid="winning-economic-action">{actionLabels[action.kind]}.</p>
  ) : null;
}
