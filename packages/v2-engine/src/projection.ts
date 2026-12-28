import {
  PROTOCOL_VERSION,
  type PublicPlayerView,
  type RoomSnapshot,
} from "@interests/v2-protocol";
import { SECRET_GOALS } from "@interests/v2-rules";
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
 * Never exposes rngState, economySchedule, drawPile, discardPile, or other
 * players' secretGoalId prior to FINISHED.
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

  const players: PublicPlayerView[] = state.players.map((player) => ({
    id: player.id,
    name: player.name,
    cash: player.cash,
    deeds: player.deeds.map((deed) => ({
      ...deed,
      payouts: { ...deed.payouts },
    })),
    indexShares: player.indexShares,
    activeLoans: state.loans
      .filter(
        (loan) =>
          loan.status === "ACTIVE" &&
          (loan.borrowerId === player.id || loan.lenderId === player.id),
      )
      .map((loan) => ({ ...loan })),
    loansCollectedCount: player.loansCollectedCount,
    defaultPenalties: player.defaultPenalties,
    connected: player.connected,
    ready: player.ready,
    netWorth: getPlayerDisplayNetWorth(state, player),
    secretGoalId: revealAllGoals ? player.secretGoalId : null,
  }));

  const viewer =
    viewerPlayerId !== null
      ? (state.players.find((p) => p.id === viewerPlayerId) ?? null)
      : null;
  const mySecretGoal = viewer?.secretGoalId
    ? { ...SECRET_GOALS[viewer.secretGoalId] }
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
    focalCard: state.focalCard
      ? state.focalCard.cardKind === "DEED"
        ? { ...state.focalCard, payouts: { ...state.focalCard.payouts } }
        : { ...state.focalCard }
      : null,
    activeAuction: state.activeAuction
      ? {
          ...state.activeAuction,
          deed: {
            ...state.activeAuction.deed,
            payouts: { ...state.activeAuction.deed.payouts },
          },
        }
      : null,
    activeBuyout: state.activeBuyout
      ? {
          ...state.activeBuyout,
          deed: {
            ...state.activeBuyout.deed,
            payouts: { ...state.activeBuyout.deed.payouts },
          },
        }
      : null,
    openLoanRequest: state.openLoanRequest
      ? { ...state.openLoanRequest }
      : null,
    lastRoundSlip: state.lastRoundSlip
      ? {
          ...state.lastRoundSlip,
          entries: state.lastRoundSlip.entries.map((entry) => ({
            ...entry,
            deedsForceSold: entry.deedsForceSold.map((sold) => ({ ...sold })),
          })),
        }
      : null,
    recentLog: state.recentLog.map((entry) => ({ ...entry })),
    turnEndsAtMs: state.turnEndsAtMs,
    roundSlipEndsAtMs: state.roundSlipEndsAtMs,
    deckRemaining: state.drawPile.length,
    discardCount: state.discardPile.length,
    hasTradedIndexThisTurn: state.hasTradedIndexThisTurn,
    players,
    standings,
    winnerIds,
    myPlayerId: viewer ? viewer.id : null,
    mySecretGoal,
  };
}
