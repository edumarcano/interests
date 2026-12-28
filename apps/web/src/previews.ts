import type { RoomSnapshot } from "@interests/v2-protocol";
import {
  CASH_TIER_LABELS,
  CREDIT_TIGHTENING_DEBT_FREE_BONUS,
  CREDIT_TIGHTENING_FEE,
  type DeedCondition,
  type DeedInstance,
  DISTRICT_GRANT_PER_DEED,
  ECONOMY_CONFIG,
  type EconomyState,
  getCashTier,
  getEffectiveDeedPayout,
  getNeighborhoodBonus,
  getNeighborhoodCounts,
  getSharesToCoverShortfall,
  getVoluntaryDeedSalePrice,
  LOAN_TERM_ROUNDS,
  NEIGHBORHOOD_BONUS_PER_DEED,
  NEIGHBORHOOD_LABELS,
  NEIGHBORHOOD_SET_MIN_DEEDS,
  NEIGHBORHOODS,
  type Neighborhood,
  PROPERTY_TAX_PER_ASSET,
  pickFreezeDeed,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  STREET_FAIR_PER_BUSINESS,
  SURPRISE_BILL_COST,
} from "@interests/v2-rules";
import { formatMoney, formatSignedMoney } from "./format";

export function getTierShiftHint(
  beforeCash: number,
  afterCash: number,
): string | null {
  const before = getCashTier(beforeCash);
  const after = getCashTier(afterCash);
  if (before === after) {
    return null;
  }
  return `${CASH_TIER_LABELS[before]} → ${CASH_TIER_LABELS[after]}`;
}

export function getEffectiveAssetPayout(
  deed: Pick<DeedInstance, "payouts">,
  economy: EconomyState,
  condition?: DeedCondition | null,
): number {
  return getEffectiveDeedPayout(deed, economy, condition ?? "STANDARD");
}

export function getProjectedRoundCashFlow(
  snapshot: RoomSnapshot,
  targetEconomy: EconomyState,
  includeLoansDueRound: number | null,
): number {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!me) return ROUND_SALARY - ROUND_LIVING_COST;

  let assetCashFlow = 0;
  for (const deed of me.deeds) {
    if (
      targetEconomy === snapshot.economy &&
      me.frozenDeedIds.includes(deed.instanceId)
    ) {
      continue;
    }
    assetCashFlow += getEffectiveAssetPayout(
      deed,
      targetEconomy,
      snapshot.myDeedConditions[deed.instanceId],
    );
  }

  // Matches engine.ts: frozen deeds still count toward neighborhood set bonus.
  const neighborhoodBonus = getNeighborhoodBonus(me.deeds);
  const indexDividend =
    me.indexShares * ECONOMY_CONFIG[targetEconomy].indexDividend;

  let loanNet = 0;
  if (includeLoansDueRound !== null) {
    for (const loan of me.activeLoans) {
      if (loan.dueRound !== includeLoansDueRound) continue;
      if (loan.borrowerId === me.id) loanNet -= loan.totalDue;
      if (loan.lenderId === me.id) loanNet += loan.totalDue;
    }
  }

  return (
    ROUND_SALARY +
    assetCashFlow +
    neighborhoodBonus +
    indexDividend -
    ROUND_LIVING_COST +
    loanNet
  );
}

export function getFreezeChoicePreview(snapshot: RoomSnapshot): {
  deed: DeedInstance;
  payoutLost: number;
  isWorseThanPaying: boolean;
} | null {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!me) return null;
  const deed = pickFreezeDeed(
    me.deeds,
    me.frozenDeedIds,
    snapshot.economy,
    snapshot.myDeedConditions,
  );
  if (!deed) return null;
  const payoutLost = getEffectiveAssetPayout(
    deed,
    snapshot.economy,
    snapshot.myDeedConditions[deed.instanceId],
  );
  return {
    deed,
    payoutLost,
    isWorseThanPaying: payoutLost > SURPRISE_BILL_COST,
  };
}

export function getAuctionBidImpact(
  snapshot: RoomSnapshot,
  bidAmount: number,
): {
  cashAfter: number;
  sharesSold: number;
  liquidationProceeds: number;
  tierShift: string | null;
} {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  const cashBefore = snapshot.myCash;
  if (!me || bidAmount <= 0) {
    return {
      cashAfter: cashBefore,
      sharesSold: 0,
      liquidationProceeds: 0,
      tierShift: null,
    };
  }
  const shortfall = Math.max(0, bidAmount - cashBefore);
  const sharesSold = getSharesToCoverShortfall(
    shortfall,
    me.indexShares,
    snapshot.indexPrice,
  );
  const liquidationProceeds = sharesSold * snapshot.indexPrice;
  const cashAfter = Math.max(0, cashBefore + liquidationProceeds - bidAmount);
  return {
    cashAfter,
    sharesSold,
    liquidationProceeds,
    tierShift: getTierShiftHint(cashBefore, cashAfter),
  };
}

export function getSellDeedImpact(
  snapshot: RoomSnapshot,
  deed: DeedInstance,
): {
  salePrice: number;
  cashAfter: number;
  breaksSetBonus: boolean;
  lostSetBonusPerRound: number;
  goalTag: string | null;
} {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  const salePrice = getVoluntaryDeedSalePrice(deed.cost, snapshot.economy);
  const cashAfter = snapshot.myCash + salePrice;
  const counts = getNeighborhoodCounts(me?.deeds ?? []);
  const countInHood = counts[deed.neighborhood];
  const breaksSetBonus = countInHood === NEIGHBORHOOD_SET_MIN_DEEDS;
  const lostSetBonusPerRound = breaksSetBonus
    ? NEIGHBORHOOD_SET_MIN_DEEDS * NEIGHBORHOOD_BONUS_PER_DEED
    : 0;

  let goalTag: string | null = null;
  const goalId = snapshot.mySecretGoal?.id;
  if (goalId === "district-mogul" || goalId === "empire-builder") {
    goalTag = "Goal";
  } else if (goalId === "contrarian" && deed.kind === "RENTAL") {
    goalTag = "Goal";
  }

  return {
    salePrice,
    cashAfter,
    breaksSetBonus,
    lostSetBonusPerRound,
    goalTag,
  };
}

export function isDeedRelevantToGoal(
  snapshot: RoomSnapshot,
  deed: Pick<DeedInstance, "kind" | "neighborhood">,
): boolean {
  const goalId = snapshot.mySecretGoal?.id;
  if (goalId === "district-mogul" || goalId === "empire-builder") {
    return true;
  }
  if (goalId === "contrarian" && deed.kind === "RENTAL") {
    return true;
  }
  return false;
}

export function getLoanOverlapDue(snapshot: RoomSnapshot): {
  dueRound: number;
  existingDue: number;
} {
  const dueRound = snapshot.round + LOAN_TERM_ROUNDS;
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!me) return { dueRound, existingDue: 0 };
  const existingDue = me.activeLoans
    .filter((l) => l.borrowerId === me.id && l.dueRound === dueRound)
    .reduce((sum, l) => sum + l.totalDue, 0);
  return { dueRound, existingDue };
}

export interface EventPersonalPreview {
  delta: number;
  label: string;
  sharesSold: number;
  cashAfter: number;
}

export function getEventPersonalPreview(
  snapshot: RoomSnapshot,
  selectedNeighborhood: Neighborhood,
): EventPersonalPreview | null {
  const card = snapshot.publicEventCard;
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!card || !me) return null;

  const makeCostPreview = (
    cost: number,
    reason: string,
  ): EventPersonalPreview => {
    const shortfall = Math.max(0, cost - snapshot.myCash);
    const sharesSold = getSharesToCoverShortfall(
      shortfall,
      me.indexShares,
      snapshot.indexPrice,
    );
    const cashAfter = Math.max(
      0,
      snapshot.myCash + sharesSold * snapshot.indexPrice - cost,
    );
    return {
      delta: -cost,
      label: `${formatSignedMoney(-cost)} (${reason})`,
      sharesSold,
      cashAfter,
    };
  };

  switch (card.eventId) {
    case "evt-tax-audit": {
      const cost = me.deeds.length * PROPERTY_TAX_PER_ASSET;
      const n = me.deeds.length;
      return makeCostPreview(cost, `${n} ${n === 1 ? "asset" : "assets"}`);
    }
    case "evt-credit-squeeze": {
      const hasDebt = me.activeLoans.some((l) => l.borrowerId === me.id);
      if (hasDebt) {
        return makeCostPreview(CREDIT_TIGHTENING_FEE, "active loan");
      }
      const bonus = CREDIT_TIGHTENING_DEBT_FREE_BONUS;
      return {
        delta: bonus,
        label: `${formatSignedMoney(bonus)} (debt-free)`,
        sharesSold: 0,
        cashAfter: snapshot.myCash + bonus,
      };
    }
    case "evt-street-fair": {
      const bizCount = me.deeds.filter((d) => d.kind === "BUSINESS").length;
      const gain = bizCount * STREET_FAIR_PER_BUSINESS;
      return {
        delta: gain,
        label: `${formatSignedMoney(gain)} (${bizCount} ${bizCount === 1 ? "business" : "businesses"})`,
        sharesSold: 0,
        cashAfter: snapshot.myCash + gain,
      };
    }
    case "evt-district-grant": {
      const owned = me.deeds.filter(
        (d) => d.neighborhood === selectedNeighborhood,
      ).length;
      const gain = owned * DISTRICT_GRANT_PER_DEED;
      return {
        delta: gain,
        label: `${formatSignedMoney(gain)} (${NEIGHBORHOOD_LABELS[selectedNeighborhood]})`,
        sharesSold: 0,
        cashAfter: snapshot.myCash + gain,
      };
    }
    case "evt-surprise-bill":
      return makeCostPreview(SURPRISE_BILL_COST, "pay bill");
    default:
      return null;
  }
}

export function getDistrictGrantPreview(
  snapshot: RoomSnapshot,
  neighborhood: Neighborhood,
): { myGain: number; maxRivalGain: number; rivalTotalGain: number } {
  let myGain = 0;
  let maxRivalGain = 0;
  let rivalTotalGain = 0;
  for (const player of snapshot.players) {
    const gain =
      player.deeds.filter((d) => d.neighborhood === neighborhood).length *
      DISTRICT_GRANT_PER_DEED;
    if (player.id === snapshot.myPlayerId) {
      myGain = gain;
    } else {
      rivalTotalGain += gain;
      if (gain > maxRivalGain) maxRivalGain = gain;
    }
  }
  return { myGain, maxRivalGain, rivalTotalGain };
}

export interface GoalProgressView {
  status: "met" | "progress" | "hidden";
  statusLabel: string;
  detail: string;
}

export function getGoalProgress(
  snapshot: RoomSnapshot,
): GoalProgressView | null {
  const goal = snapshot.mySecretGoal;
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!goal || !me) return null;

  switch (goal.id) {
    case "district-mogul": {
      const myCounts = getNeighborhoodCounts(me.deeds);
      const maxRival: Record<Neighborhood, number> = {
        DOWNTOWN: 0,
        HARBOR: 0,
        MIDTOWN: 0,
      };
      for (const rival of snapshot.players) {
        if (rival.id === me.id) continue;
        const c = getNeighborhoodCounts(rival.deeds);
        for (const n of NEIGHBORHOODS) {
          if (c[n] > maxRival[n]) maxRival[n] = c[n];
        }
      }
      const met = NEIGHBORHOODS.some((n) => myCounts[n] > maxRival[n]);
      const detail = NEIGHBORHOODS.map(
        (n) =>
          `${NEIGHBORHOOD_LABELS[n]} ${myCounts[n]} (rival ${maxRival[n]})`,
      ).join(" · ");
      return {
        status: met ? "met" : "progress",
        statusLabel: met ? "Leading" : "Behind / Tied",
        detail,
      };
    }
    case "cash-king": {
      const debt = me.activeLoans
        .filter((l) => l.borrowerId === me.id)
        .reduce((sum, l) => sum + l.totalDue, 0);
      const tierLabel = CASH_TIER_LABELS[getCashTier(snapshot.myCash)];
      return {
        status: debt > 0 ? "progress" : "hidden",
        statusLabel: debt > 0 ? "Has debt" : "Rival cash hidden",
        detail: `Cash ${formatMoney(snapshot.myCash)} (${tierLabel}) · ${debt > 0 ? `Debt ${formatMoney(debt)}` : "$0 debt"}`,
      };
    }
    case "auction-shark": {
      const met = me.auctionsWonCount >= 3;
      return {
        status: met ? "met" : "progress",
        statusLabel: met ? "Met" : `${me.auctionsWonCount}/3`,
        detail: `Sealed auctions won: ${me.auctionsWonCount} of 3`,
      };
    }
    case "loan-shark": {
      const met = me.loansCollectedCount >= 2;
      return {
        status: met ? "met" : "progress",
        statusLabel: met ? "Met" : `${me.loansCollectedCount}/2`,
        detail: `Loans repaid to you: ${me.loansCollectedCount} of 2`,
      };
    }
    case "contrarian": {
      const rentals = me.deeds.filter((d) => d.kind === "RENTAL").length;
      const met = me.indexShares >= 6 && rentals >= 1;
      return {
        status: met ? "met" : "progress",
        statusLabel: met ? "Met" : "In progress",
        detail: `Index shares: ${me.indexShares}/6 · Rentals: ${rentals}/1`,
      };
    }
    case "empire-builder": {
      const counts = getNeighborhoodCounts(me.deeds);
      const met =
        me.deeds.length >= 4 && NEIGHBORHOODS.every((n) => counts[n] >= 1);
      return {
        status: met ? "met" : "progress",
        statusLabel: met ? "Met" : `${me.deeds.length}/4 assets`,
        detail: `Downtown ${counts.DOWNTOWN} · Harbor ${counts.HARBOR} · Midtown ${counts.MIDTOWN}`,
      };
    }
  }
}

export function getPaydayShortfallPreview(
  snapshot: RoomSnapshot,
  projectedDelta: number,
): number {
  const after = snapshot.myCash + projectedDelta;
  return after < 0 ? Math.abs(after) : 0;
}
