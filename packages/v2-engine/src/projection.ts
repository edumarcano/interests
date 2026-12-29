import {
  PROTOCOL_VERSION,
  type PublicPlayerView,
  type RoomSnapshot,
} from "@interests/v2-protocol";
import {
  type DeedCondition,
  getCashTier,
  NEIGHBORHOOD_LABELS,
  SECRET_GOALS,
} from "@interests/v2-rules";
import {
  computeStandings,
  getCurrentEconomy,
  getCurrentIndexDividend,
  getCurrentIndexPrice,
  getNextEconomyForecast,
  getPlayerDisplayNetWorth,
} from "./calculations";
import type { GameState } from "./types";

/**
 * Build a privacy-scoped allowlisted RoomSnapshot for a specific recipient.
 * Never exposes:
 * - rngState, economySchedule, drawPile, discardPile
 * - exact rival cash or net worth prior to FINISHED
 * - rival secretGoalId or offeredGoals prior to FINISHED
 * - unowned or rival asset conditions
 * - active player's flipped asset name/condition before auction/buy
 * - sealed auction bid amounts prior to REVEAL
 * - rival Round Slip cash figures
 */
export function projectRoomSnapshot(
  state: GameState,
  viewerPlayerId: string | null,
): RoomSnapshot {
  const economy = getCurrentEconomy(state);
  const nextEconomyForecast = getNextEconomyForecast(state);
  const indexPrice = getCurrentIndexPrice(state);
  const indexDividend = getCurrentIndexDividend(state);
  const revealAllGoals = state.phase === "FINISHED";

  const viewer =
    viewerPlayerId !== null
      ? (state.players.find((p) => p.id === viewerPlayerId) ?? null)
      : null;

  const isViewerActive = viewer !== null && state.activePlayerId === viewer.id;

  const players: PublicPlayerView[] = state.players.map((player) => ({
    id: player.id,
    name: player.name,
    cashTier: getCashTier(player.cash),
    deeds: player.deeds.map((deed) => ({
      ...deed,
      payouts: { ...deed.payouts },
    })),
    frozenDeedIds: [...player.frozenDeedIds],
    indexShares: player.indexShares,
    activeLoans: state.loans
      .filter(
        (loan) =>
          loan.status === "ACTIVE" &&
          (loan.borrowerId === player.id || loan.lenderId === player.id),
      )
      .map((loan) => ({ ...loan })),
    loansCollectedCount: player.loansCollectedCount,
    auctionsWonCount: player.auctionsWonCount,
    defaultPenalties: player.defaultPenalties,
    connected: player.connected,
    ready: player.ready,
    secretGoalId: revealAllGoals ? player.secretGoalId : null,
  }));

  const mySecretGoal = viewer?.secretGoalId
    ? { ...SECRET_GOALS[viewer.secretGoalId] }
    : null;

  const myOfferedGoals =
    state.phase === "GOAL_SELECT" && viewer?.offeredGoals
      ? viewer.offeredGoals.map((id) => ({ ...SECRET_GOALS[id] }))
      : null;

  const activePlayer =
    state.activePlayerId !== null
      ? (state.players.find((p) => p.id === state.activePlayerId) ?? null)
      : null;

  let publicFocalSummary: string | null = null;
  let publicEventCard: RoomSnapshot["publicEventCard"] = null;
  let myPrivateDeed: RoomSnapshot["myPrivateDeed"] = null;
  let myInspectedCondition: DeedCondition | null = null;

  if (state.phase === "TURN" && state.focalCard) {
    if (state.focalCard.cardKind === "EVENT") {
      publicEventCard = { ...state.focalCard };
    } else {
      const neighborhoodLabel =
        NEIGHBORHOOD_LABELS[state.focalCard.neighborhood];
      const kindLabel =
        state.focalCard.kind === "RENTAL" ? "Rental" : "Business";
      const actorName = activePlayer?.name ?? "Player";
      publicFocalSummary = `${actorName} is reviewing a ${neighborhoodLabel} ${kindLabel}…`;
      if (isViewerActive) {
        myPrivateDeed = {
          instanceId: state.focalCard.instanceId,
          templateId: state.focalCard.templateId,
          name: state.focalCard.name,
          kind: state.focalCard.kind,
          neighborhood: state.focalCard.neighborhood,
          cost: state.focalCard.cost,
          payouts: { ...state.focalCard.payouts },
          auctionStartPrice: state.focalCard.auctionStartPrice,
        };
        if (state.focalDeedInspected && state.focalDeedCondition) {
          myInspectedCondition = state.focalDeedCondition;
        }
      }
    }
  }

  const myDeedConditions: Record<string, DeedCondition> = {};
  if (viewer) {
    for (const deed of viewer.deeds) {
      const condition = state.deedConditions[deed.instanceId];
      if (condition) {
        myDeedConditions[deed.instanceId] = condition;
      }
    }
  }

  const activeAuction: RoomSnapshot["activeAuction"] = state.activeAuction
    ? {
        deed: {
          ...state.activeAuction.deed,
          payouts: { ...state.activeAuction.deed.payouts },
        },
        sellerPlayerId: state.activeAuction.sellerPlayerId,
        minBid: state.activeAuction.minBid,
        endsAtMs: state.activeAuction.endsAtMs,
        lockedPlayerIds: Object.keys(state.activeAuction.submissions),
      }
    : null;

  const myAuctionSubmission: RoomSnapshot["myAuctionSubmission"] =
    state.phase === "AUCTION" &&
    state.activeAuction &&
    viewer &&
    Object.hasOwn(state.activeAuction.submissions, viewer.id)
      ? {
          submitted: true,
          amount: state.activeAuction.submissions[viewer.id] ?? null,
        }
      : null;

  const lastRoundSlip: RoomSnapshot["lastRoundSlip"] = state.lastRoundSlip
    ? {
        round: state.lastRoundSlip.round,
        economy: state.lastRoundSlip.economy,
        indexPrice: state.lastRoundSlip.indexPrice,
        indexDividend: state.lastRoundSlip.indexDividend,
      }
    : null;

  const myRoundSlip: RoomSnapshot["myRoundSlip"] =
    state.lastRoundSlip && viewer
      ? (() => {
          const found = state.lastRoundSlip.entries.find(
            (e) => e.playerId === viewer.id,
          );
          if (!found) return null;
          return {
            ...found,
            frozenDeedNames: [...found.frozenDeedNames],
            deedsForceSold: found.deedsForceSold.map((sold) => ({ ...sold })),
          };
        })()
      : null;

  const myRevealCondition: RoomSnapshot["myRevealCondition"] =
    state.phase === "REVEAL" &&
    state.lastRevealWinnerDeed !== null &&
    viewer !== null &&
    viewer.id === state.lastRevealWinnerDeed.winnerPlayerId &&
    state.deedConditions[state.lastRevealWinnerDeed.deedId]
      ? {
          deedName: state.lastRevealWinnerDeed.deedName,
          condition: state.deedConditions[
            state.lastRevealWinnerDeed.deedId
          ] as DeedCondition,
        }
      : null;

  const standings = state.phase === "FINISHED" ? computeStandings(state) : null;
  const winnerIds = standings
    ? standings.filter((row) => row.isWinner).map((row) => row.playerId)
    : null;

  return {
    protocolVersion: PROTOCOL_VERSION,
    code: state.code,
    phase: state.phase,
    round: state.round,
    maxRounds: state.maxRounds,
    economy,
    nextEconomyForecast,
    indexPrice,
    indexDividend,
    hostPlayerId: state.hostPlayerId,
    activePlayerId: state.activePlayerId,
    publicFocalSummary,
    publicEventCard,
    activeAuction,
    activeBuyout: state.activeBuyout
      ? {
          ...state.activeBuyout,
          deed: {
            ...state.activeBuyout.deed,
            payouts: { ...state.activeBuyout.deed.payouts },
          },
        }
      : null,
    lastReveal: state.lastReveal
      ? {
          ...state.lastReveal,
          entries: state.lastReveal.entries.map((entry) => ({ ...entry })),
        }
      : null,
    openLoanRequest: state.openLoanRequest
      ? { ...state.openLoanRequest }
      : null,
    lastRoundSlip,
    recentLog: state.recentLog.map((entry) => ({ ...entry })),
    deckRemaining: state.drawPile.length,
    discardCount: state.discardPile.length,
    hasTradedIndexThisTurn: state.hasTradedIndexThisTurn,
    players,
    standings,
    winnerIds,
    myPlayerId: viewer ? viewer.id : null,
    myCash: viewer ? viewer.cash : 0,
    myNetWorth: viewer ? getPlayerDisplayNetWorth(state, viewer) : 0,
    myOfferedGoals,
    mySecretGoal,
    myPrivateDeed,
    myInspectedCondition,
    myDeedConditions,
    myRoundSlip,
    myRevealCondition,
    myAuctionSubmission,
  };
}
