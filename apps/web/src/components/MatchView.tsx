import type {
  CommandAckResult,
  MatchPlayerView,
  PauseReason,
  PlayerCommand,
  ResumeData,
  RoomPresencePayload,
  SocketAckResult,
} from "@interests/shared";
import type React from "react";
import { useRef, useState } from "react";
import { formatCents, formatCommandError } from "../format";
import { BusinessAuctionPanel } from "./BusinessAuctionPanel";
import { BusinessCapitalPanel } from "./BusinessCapitalPanel";
import { BusinessEquityPanel } from "./BusinessEquityPanel";
import {
  EXPANSION_CAP_HINT,
  PendingExpansionBadge,
} from "./BusinessExpansionInfo";
import { BusinessLendingPanel } from "./BusinessLendingPanel";
import { CareerPanel } from "./CareerPanel";
import { EconomicConditionsSummary } from "./EconomicConditionsSummary";
import { FinishedMatchView } from "./FinishedMatchView";
import { JointPropertyPanel } from "./JointPropertyPanel";
import { LastQuarterReceipt } from "./LastQuarterReceipt";
import { ObjectiveRequirements } from "./ObjectiveRequirements";
import { ObjectiveSelection } from "./ObjectiveSelection.js";
import { PauseBanner } from "./PauseBanner.js";
import { PlayerStickyHeader } from "./PlayerStickyHeader";
import { PropertyAcquisitionPanel } from "./PropertyAcquisitionPanel";
import { PropertyPanel } from "./PropertyPanel";
import { PublicMarketsPanel } from "./PublicMarketsPanel";
import { PublicPosition } from "./PublicPosition";
import { RecurringOpportunityPanel } from "./RecurringOpportunityPanel";
import { RoundStartView } from "./RoundStartView.js";
import { SelfFinanceSummary } from "./SelfFinanceSummary";
import { SharedRecurringAcquisitionPanel } from "./SharedRecurringAcquisitionPanel";
import { SpotlightOrderPanel } from "./SpotlightOrderPanel";
import { SpotlightView } from "./SpotlightView.js";
import { StandingFinaleOffer } from "./StandingFinaleOffer";

interface Props {
  roomCode?: string;
  match: MatchPlayerView;
  presence: RoomPresencePayload | null;
  pauseReasons: readonly PauseReason[];
  isHost: boolean;
  onSendCommand: (command: PlayerCommand) => Promise<CommandAckResult>;
  onResumeRoom: () => Promise<SocketAckResult<ResumeData>>;
}

export type PlayerTabId =
  | "turn"
  | "finances"
  | "portfolio"
  | "objective"
  | "table";

const TABS: readonly {
  readonly id: PlayerTabId;
  readonly label: string;
}[] = [
  { id: "turn", label: "Turn & Deals" },
  { id: "finances", label: "Receipt & Finances" },
  { id: "portfolio", label: "Portfolio & Actions" },
  { id: "objective", label: "Objective" },
  { id: "table", label: "Table" },
];

function TabPanel({
  id,
  active,
  keepMounted = false,
  children,
}: {
  id: PlayerTabId;
  active: boolean;
  /** Keep local drafts alive while another tab is showing. */
  keepMounted?: boolean;
  children: React.ReactNode;
}) {
  if (!active && !keepMounted) return null;
  return (
    <div
      role="tabpanel"
      id={`player-panel-${id}`}
      aria-labelledby={`player-tab-${id}`}
      data-testid={`player-panel-${id}`}
      className="player-tab-panel"
      hidden={!active}
    >
      {children}
    </div>
  );
}

export const MatchView: React.FC<Props> = ({
  roomCode,
  match,
  presence,
  pauseReasons,
  isHost,
  onSendCommand,
  onResumeRoom,
}) => {
  const [tab, setTab] = useState<PlayerTabId>("turn");
  const tabRefs = useRef<
    Partial<Record<PlayerTabId, HTMLButtonElement | null>>
  >({});
  if (match.result) return <FinishedMatchView match={match} />;
  const isPaused = pauseReasons.length > 0;
  const hasSystemFault = pauseReasons.includes("SYSTEM_FAULT");
  const canResume =
    isHost &&
    Boolean(presence?.allConnected && presence?.allSynchronized) &&
    !hasSystemFault;

  const handleResume = async () => {
    const res = await onResumeRoom();
    if (!res.ok) {
      throw new Error(formatCommandError(res.error));
    }
  };

  const selectByKey = (event: React.KeyboardEvent, index: number) => {
    const last = TABS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = TABS[next];
    if (!target) return;
    setTab(target.id);
    tabRefs.current[target.id]?.focus();
  };

  const round = match.round;
  const inSetup = match.phase === "objective-choosing" || round === null;
  const hasRound = round !== null;
  const businessAssets = (match.self.ownedAssets ?? []).filter(
    (asset) => asset.kind === "business",
  );
  const pinnedProperty = Boolean(
    match.propertyAcquisition || match.jointProperty,
  );
  const pinnedDeal = Boolean(
    match.businessAuction ||
      match.businessCapital ||
      match.businessLoanInvitation ||
      match.businessEquityInvitation ||
      match.sharedRecurringAcquisition ||
      pinnedProperty,
  );
  const panelProps = { match, isPaused, onSendCommand } as const;
  const net = match.self.lastSettlement?.cashSummary?.netCashChangeCents;

  return (
    <div className="player-view" data-testid="match-view">
      <PlayerStickyHeader {...panelProps} />
      <PauseBanner
        reasons={pauseReasons}
        isHost={isHost}
        canResume={canResume}
        onResume={handleResume}
      />

      {pinnedDeal && (
        <div className="pinned-deals" data-testid="pinned-deals">
          {match.businessAuction && <BusinessAuctionPanel {...panelProps} />}
          {match.businessCapital && <BusinessCapitalPanel {...panelProps} />}
          {match.businessLoanInvitation && (
            <BusinessLendingPanel
              key={match.businessLoanInvitation.transactionId}
              invitation={match.businessLoanInvitation}
              {...panelProps}
            />
          )}
          {match.businessEquityInvitation && (
            <BusinessEquityPanel
              key={match.businessEquityInvitation.transactionId}
              invitation={match.businessEquityInvitation}
              {...panelProps}
            />
          )}
          {match.sharedRecurringAcquisition && (
            <SharedRecurringAcquisitionPanel {...panelProps} />
          )}
          {match.propertyAcquisition && (
            <PropertyAcquisitionPanel {...panelProps} />
          )}
          {match.jointProperty && <JointPropertyPanel {...panelProps} />}
        </div>
      )}

      <div className="player-layout">
        <div className="player-main">
          <div
            role="tablist"
            aria-label="Player sections"
            className="player-tablist"
          >
            {TABS.map(({ id, label }, index) => (
              <button
                key={id}
                ref={(node) => {
                  tabRefs.current[id] = node;
                }}
                type="button"
                role="tab"
                id={`player-tab-${id}`}
                data-testid={`player-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`player-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                className={`player-tab${tab === id ? " active" : ""}`}
                onClick={() => setTab(id)}
                onKeyDown={(event) => selectByKey(event, index)}
              >
                {label}
              </button>
            ))}
          </div>

          <TabPanel id="turn" active={tab === "turn"} keepMounted>
            {inSetup && (
              <ObjectiveSelection match={match} onSendCommand={onSendCommand} />
            )}
            {round?.stage === "round-start" && (
              <RoundStartView
                match={match}
                isHost={isHost}
                isPaused={isPaused}
                onSendCommand={onSendCommand}
              />
            )}
            {round?.stage === "spotlight" && <SpotlightView match={match} />}
            <StandingFinaleOffer
              match={match}
              isPaused={isPaused}
              onSendCommand={onSendCommand}
            />
            <RecurringOpportunityPanel
              roomCode={roomCode}
              key={match.self.recurringOpportunity?.id ?? "no-recurring-card"}
              match={match}
              isPaused={isPaused}
              onSendCommand={onSendCommand}
            />
            <nav className="quick-actions" aria-label="Quick actions">
              <button
                type="button"
                className="btn-secondary"
                data-testid="quick-link-portfolio"
                onClick={() => setTab("portfolio")}
              >
                Open Portfolio & Actions
              </button>
              <button
                type="button"
                className="btn-secondary"
                data-testid="quick-link-finances"
                onClick={() => setTab("finances")}
              >
                Open Receipt & Finances
              </button>
            </nav>
          </TabPanel>

          <TabPanel id="finances" active={tab === "finances"}>
            <LastQuarterReceipt self={match.self} />
            <SelfFinanceSummary self={match.self} showSettlement={false} />
            <EconomicConditionsSummary conditions={match.economicConditions} />
          </TabPanel>

          <TabPanel id="portfolio" active={tab === "portfolio"} keepMounted>
            {hasRound && roomCode && (
              <PublicMarketsPanel roomCode={roomCode} {...panelProps} />
            )}
            {hasRound && (
              <PropertyPanel {...panelProps} pinnedConsent={pinnedProperty} />
            )}
            {businessAssets.length > 0 && (
              <section
                className="card"
                aria-label="Owned businesses"
                data-testid="portfolio-businesses"
              >
                <h3>Owned businesses</h3>
                <p className="muted" data-testid="expansion-cap-hint">
                  Expansion cap: {EXPANSION_CAP_HINT}.
                </p>
                <div className="receipt-cards">
                  {businessAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="receipt-row"
                      data-testid={`portfolio-business-${asset.id}`}
                    >
                      <strong>{asset.displayName}</strong>
                      <span>
                        Enterprise value{" "}
                        {formatCents(asset.enterpriseValueCents)}
                      </span>
                      <PendingExpansionBadge
                        asset={asset}
                        testId={`portfolio-pending-expansion-${asset.id}`}
                      />
                    </div>
                  ))}
                </div>
                {!match.businessAuction && (
                  <BusinessAuctionPanel {...panelProps} />
                )}
                {!match.businessCapital && (
                  <BusinessCapitalPanel {...panelProps} />
                )}
              </section>
            )}
            {match.phase === "ready-for-first-round" && (
              <CareerPanel {...panelProps} />
            )}
          </TabPanel>

          <TabPanel id="objective" active={tab === "objective"}>
            <ObjectiveRequirements self={match.self} />
            <StandingFinaleOffer
              match={match}
              isPaused={isPaused}
              onSendCommand={onSendCommand}
            />
          </TabPanel>

          <TabPanel id="table" active={tab === "table"}>
            <SpotlightOrderPanel match={match} />
            <PublicPosition match={match} variant="cards" />
            <EconomicConditionsSummary conditions={match.economicConditions} />
          </TabPanel>
        </div>

        <aside
          className="snapshot-rail"
          aria-label="Snapshot"
          data-testid="snapshot-rail"
        >
          <h2 className="section-label">Snapshot</h2>
          <dl>
            <div>
              <dt>Cash</dt>
              <dd data-testid="snapshot-cash">
                {formatCents(match.self.cashCents)}
              </dd>
            </div>
            <div>
              <dt>Last quarter</dt>
              <dd data-testid="snapshot-receipt">
                {net === undefined
                  ? "Not settled yet"
                  : `${formatCents(net, { signed: true })} net`}
              </dd>
            </div>
            <div>
              <dt>Goal</dt>
              <dd data-testid="snapshot-objective">
                {match.self.selectedObjective?.name ?? "Not chosen yet"}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
};
