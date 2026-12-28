import type { PlayerStanding } from "@interests/v2-protocol";
import {
  ECONOMY_CONFIG,
  type EconomyState,
  evaluateSecretGoal,
  FORCED_DEED_SALE_PCT,
  getDeedPercentagePrice,
  getNeighborhoodCounts,
  NEIGHBORHOODS,
  type Neighborhood,
  SECRET_GOAL_BONUS,
} from "@interests/v2-rules";
import type { GameState, PlayerState } from "./types";

export function getCurrentEconomy(state: GameState): EconomyState {
  if (state.economySchedule.length === 0) {
    return "STEADY";
  }
  const index = Math.min(
    Math.max(0, state.round - 1),
    state.economySchedule.length - 1,
  );
  return state.economySchedule[index] ?? "STEADY";
}

export function getNextEconomyForecast(state: GameState): EconomyState | null {
  if (
    state.phase === "LOBBY" ||
    state.phase === "GOAL_SELECT" ||
    state.phase === "FINISHED"
  ) {
    return null;
  }
  if (state.round >= state.maxRounds) {
    return null;
  }
  return state.economySchedule[state.round] ?? null;
}

export function getCurrentIndexPrice(state: GameState): number {
  return ECONOMY_CONFIG[getCurrentEconomy(state)].indexPrice;
}

export function getCurrentIndexDividend(state: GameState): number {
  return ECONOMY_CONFIG[getCurrentEconomy(state)].indexDividend;
}

export function getActiveBorrowedLoansCount(
  state: GameState,
  playerId: string,
): number {
  let count = 0;
  for (const loan of state.loans) {
    if (loan.status === "ACTIVE" && loan.borrowerId === playerId) {
      count += 1;
    }
  }
  return count;
}

export function getPlayerUnpaidDebt(
  state: GameState,
  playerId: string,
): number {
  let debt = 0;
  for (const loan of state.loans) {
    if (loan.status === "ACTIVE" && loan.borrowerId === playerId) {
      debt += loan.totalDue;
    }
  }
  return debt;
}

export function getPlayerDeedValue(player: PlayerState): number {
  let total = 0;
  for (const deed of player.deeds) {
    total += deed.cost;
  }
  return total;
}

export function getPlayerAuctionBuyingPower(
  player: PlayerState,
  indexPrice: number,
): number {
  return player.cash + player.indexShares * indexPrice;
}

export function isPlayerGoalAchieved(
  state: GameState,
  player: PlayerState,
): boolean {
  if (player.secretGoalId === null) {
    return false;
  }
  let rentalCount = 0;
  let businessCount = 0;
  for (const deed of player.deeds) {
    if (deed.kind === "RENTAL") {
      rentalCount += 1;
    } else {
      businessCount += 1;
    }
  }
  const neighborhoodCounts = getNeighborhoodCounts(player.deeds);
  const maxRivalNeighborhoodCounts: Record<Neighborhood, number> = {
    DOWNTOWN: 0,
    HARBOR: 0,
    MIDTOWN: 0,
  };
  let maxRivalCash = Number.NEGATIVE_INFINITY;
  for (const rival of state.players) {
    if (rival.id === player.id) continue;
    if (rival.cash > maxRivalCash) {
      maxRivalCash = rival.cash;
    }
    const rivalCounts = getNeighborhoodCounts(rival.deeds);
    for (const n of NEIGHBORHOODS) {
      if (rivalCounts[n] > maxRivalNeighborhoodCounts[n]) {
        maxRivalNeighborhoodCounts[n] = rivalCounts[n];
      }
    }
  }

  return evaluateSecretGoal(player.secretGoalId, {
    rentalCount,
    businessCount,
    indexShares: player.indexShares,
    loansCollectedCount: player.loansCollectedCount,
    auctionsWonCount: player.auctionsWonCount,
    cash: player.cash,
    maxRivalCash,
    unpaidDebt: getPlayerUnpaidDebt(state, player.id),
    neighborhoodCounts,
    maxRivalNeighborhoodCounts,
  });
}

export function getPlayerBaseNetWorth(
  state: GameState,
  player: PlayerState,
): number {
  const indexPrice = getCurrentIndexPrice(state);
  const deedValue = getPlayerDeedValue(player);
  const indexValue = player.indexShares * indexPrice;
  const unpaidDebt = getPlayerUnpaidDebt(state, player.id);
  return (
    player.cash + deedValue + indexValue - unpaidDebt - player.defaultPenalties
  );
}

export function getPlayerDisplayNetWorth(
  state: GameState,
  player: PlayerState,
): number {
  const base = getPlayerBaseNetWorth(state, player);
  if (state.phase === "FINISHED" && isPlayerGoalAchieved(state, player)) {
    return base + SECRET_GOAL_BONUS;
  }
  return base;
}

export function getForcedDeedSalePrice(cost: number): number {
  return getDeedPercentagePrice(cost, FORCED_DEED_SALE_PCT);
}

/**
 * Compute final standings using tie-breakers:
 * 1. Highest finalNetWorth
 * 2. Highest liquid cash
 * 3. Most assets owned
 * 4. Shared victory if still tied
 */
export function computeStandings(state: GameState): PlayerStanding[] {
  const rows = state.players.map((player) => {
    if (player.secretGoalId === null) {
      throw new Error(
        `Player ${player.id} is missing a secretGoalId at match end`,
      );
    }
    const baseNetWorth = getPlayerBaseNetWorth(state, player);
    const achieved = isPlayerGoalAchieved(state, player);
    const secretGoalBonus = achieved ? SECRET_GOAL_BONUS : 0;
    const finalNetWorth = baseNetWorth + secretGoalBonus;
    return {
      playerId: player.id,
      name: player.name,
      rank: 0,
      isWinner: false,
      baseNetWorth,
      secretGoalId: player.secretGoalId,
      secretGoalAchieved: achieved,
      secretGoalBonus,
      finalNetWorth,
      cash: player.cash,
      deedsOwned: player.deeds.length,
      indexShares: player.indexShares,
      defaultPenalties: player.defaultPenalties,
    };
  });

  rows.sort((a, b) => {
    if (b.finalNetWorth !== a.finalNetWorth)
      return b.finalNetWorth - a.finalNetWorth;
    if (b.cash !== a.cash) return b.cash - a.cash;
    if (b.deedsOwned !== a.deedsOwned) return b.deedsOwned - a.deedsOwned;
    return a.playerId.localeCompare(b.playerId);
  });

  for (let i = 0; i < rows.length; i += 1) {
    const current = rows[i] as PlayerStanding;
    const prev = i > 0 ? (rows[i - 1] as PlayerStanding) : null;
    const isTiedWithPrev =
      prev !== null &&
      prev.finalNetWorth === current.finalNetWorth &&
      prev.cash === current.cash &&
      prev.deedsOwned === current.deedsOwned;
    const rank = isTiedWithPrev && prev !== null ? prev.rank : i + 1;
    rows[i] = {
      ...current,
      rank,
      isWinner: rank === 1,
    };
  }

  return rows;
}
