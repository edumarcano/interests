import type {
  ClientEvent,
  ErrorCode,
  ForcedDeedSaleEntry,
  RevealEntry,
  RevealSummary,
  RoundSlipPlayerEntry,
  TableLogCategory,
} from "@interests/v2-protocol";
import {
  AUCTION_DURATION_MS,
  BUYOUT_DEFENSE_COST,
  BUYOUT_DURATION_MS,
  BUYOUT_FINDERS_FEE,
  BUYOUT_PREMIUM,
  CREDIT_TIGHTENING_DEBT_FREE_BONUS,
  CREDIT_TIGHTENING_FEE,
  createStarterTableDeck,
  DEED_CONDITION_MODIFIERS,
  type DeedCondition,
  DISTRICT_GRANT_PER_DEED,
  ECONOMY_CONFIG,
  FLASH_DIP_MAX_SHARES,
  FLASH_DIP_PRICE,
  getBrokerCut,
  getEffectiveDeedPayout,
  getLoanTotalDue,
  getMaxRoundsForPlayerCount,
  getNeighborhoodBonus,
  getUpgradeCondition,
  getVoluntaryDeedSalePrice,
  INSPECT_COST,
  LOAN_DEFAULT_PENALTY,
  LOAN_TERM_ROUNDS,
  MAX_ACTIVE_BORROWED_LOANS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NEIGHBORHOOD_LABELS,
  PROPERTY_TAX_PER_ASSET,
  RENOVATION_COST,
  RENOVATION_SKIP_BONUS,
  REVEAL_DURATION_MS,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  SECRET_GOAL_IDS,
  STARTING_CASH,
  STREET_FAIR_PER_BUSINESS,
  SURPRISE_BILL_COST,
  TABLE_LOG_MAX_ENTRIES,
  toDeedInstance,
  toDeedTableCard,
} from "@interests/v2-rules";
import {
  getActiveBorrowedLoansCount,
  getCurrentEconomy,
  getCurrentIndexDividend,
  getCurrentIndexPrice,
  getForcedDeedSalePrice,
  getPlayerAuctionBuyingPower,
} from "./calculations";
import {
  generateEconomySchedule,
  normalizeSeed,
  rollDeedCondition,
  shuffleArray,
} from "./rng";
import type { EngineResult, GameState, PlayerState } from "./types";

function reject(
  state: GameState,
  code: ErrorCode,
  message: string,
): EngineResult {
  return { ok: false, state, error: { code, message } };
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function findPlayer(
  state: GameState,
  playerId: string,
): PlayerState | undefined {
  return state.players.find((player) => player.id === playerId);
}

function fmtMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs === 0) return "$0";
  if (abs % 1_000 === 0) return `${sign}$${abs / 1_000}k`;
  if (abs % 100 === 0) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs.toLocaleString("en-US")}`;
}

function fmtSigned(amount: number): string {
  if (amount > 0) return `+${fmtMoney(amount)}`;
  if (amount < 0) return fmtMoney(amount);
  return "$0";
}

function pushLog(
  state: GameState,
  category: TableLogCategory,
  text: string,
): void {
  const id = state.nextEntityId;
  state.nextEntityId += 1;
  state.recentLog.push({ id, round: state.round, category, text });
  if (state.recentLog.length > TABLE_LOG_MAX_ENTRIES) {
    state.recentLog.splice(0, state.recentLog.length - TABLE_LOG_MAX_ENTRIES);
  }
}

function makePlayer(id: string, name: string): PlayerState {
  return {
    id,
    name: name.trim(),
    cash: STARTING_CASH,
    deeds: [],
    frozenDeedIds: [],
    indexShares: 0,
    offeredGoals: null,
    secretGoalId: null,
    loansCollectedCount: 0,
    auctionsWonCount: 0,
    defaultPenalties: 0,
    connected: true,
    ready: false,
  };
}

function nextId(state: GameState, prefix: string): string {
  const id = `${prefix}-${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function clearFocalCard(state: GameState): void {
  state.focalCard = null;
  state.focalDeedCondition = null;
  state.focalDeedInspected = false;
}

function drawNextCard(state: GameState): void {
  if (state.drawPile.length === 0 && state.discardPile.length > 0) {
    const shuffled = shuffleArray(state.rngState, state.discardPile);
    state.rngState = shuffled.state;
    state.drawPile = shuffled.value;
    state.discardPile = [];
  }
  const drawn = state.drawPile.pop() ?? null;
  state.focalCard = drawn;
  state.focalDeedInspected = false;
  if (drawn?.cardKind === "DEED") {
    const condStep = rollDeedCondition(state.rngState);
    state.rngState = condStep.state;
    state.focalDeedCondition = condStep.value;
  } else {
    state.focalDeedCondition = null;
  }
}

function beginRoundOne(state: GameState): void {
  const scheduleStep = generateEconomySchedule(state.rngState, state.maxRounds);
  state.rngState = scheduleStep.state;
  state.economySchedule = scheduleStep.value;

  const deckStep = shuffleArray(state.rngState, createStarterTableDeck());
  state.rngState = deckStep.state;
  state.drawPile = deckStep.value;
  state.discardPile = [];

  for (const player of state.players) {
    player.offeredGoals = null;
    player.ready = false;
  }

  state.round = 1;
  state.turnIndex = 0;
  state.activePlayerId = state.players[0]?.id ?? null;
  state.phase = "TURN";
  state.hasTradedIndexThisTurn = false;
  state.openLoanRequest = null;
  state.activeAuction = null;
  state.activeBuyout = null;
  state.lastReveal = null;
  state.lastRoundSlip = null;
  state.deedConditions = {};
  clearFocalCard(state);
  pushLog(
    state,
    "ROUND",
    `Match started (${state.players.length} players, ${state.maxRounds} rounds)`,
  );
  drawNextCard(state);
}

function liquidateSharesForAmount(
  player: PlayerState,
  amountShort: number,
  indexPrice: number,
): {
  sharesSold: number;
  proceeds: number;
} {
  if (amountShort <= 0 || player.indexShares <= 0 || indexPrice <= 0) {
    return { sharesSold: 0, proceeds: 0 };
  }
  const sharesNeeded = Math.ceil(amountShort / indexPrice);
  const sharesSold = Math.min(player.indexShares, sharesNeeded);
  const proceeds = sharesSold * indexPrice;
  player.indexShares -= sharesSold;
  player.cash += proceeds;
  return { sharesSold, proceeds };
}

interface LiquidationReport {
  sharesLiquidated: number;
  shareLiquidationProceeds: number;
  deedsForceSold: ForcedDeedSaleEntry[];
}

/**
 * Raise cash for `player` up to `targetCash` by selling minimum Index Shares first,
 * then force-selling lowest face-cost owned assets at 70%.
 */
function coverShortfall(
  state: GameState,
  player: PlayerState,
  indexPrice: number,
  targetCash: number,
): LiquidationReport {
  let sharesLiquidated = 0;
  let shareLiquidationProceeds = 0;
  const deedsForceSold: ForcedDeedSaleEntry[] = [];

  if (player.cash < targetCash) {
    const liquidated = liquidateSharesForAmount(
      player,
      targetCash - player.cash,
      indexPrice,
    );
    sharesLiquidated = liquidated.sharesSold;
    shareLiquidationProceeds = liquidated.proceeds;
  }

  while (player.cash < targetCash && player.deeds.length > 0) {
    let pickIndex = 0;
    for (let i = 1; i < player.deeds.length; i += 1) {
      const candidate = player.deeds[i];
      const current = player.deeds[pickIndex];
      if (!candidate || !current) continue;
      if (
        candidate.cost < current.cost ||
        (candidate.cost === current.cost &&
          candidate.instanceId.localeCompare(current.instanceId) < 0)
      ) {
        pickIndex = i;
      }
    }
    const [soldDeed] = player.deeds.splice(pickIndex, 1);
    if (!soldDeed) break;
    const proceeds = getForcedDeedSalePrice(soldDeed.cost);
    player.cash += proceeds;
    delete state.deedConditions[soldDeed.instanceId];
    player.frozenDeedIds = player.frozenDeedIds.filter(
      (id) => id !== soldDeed.instanceId,
    );
    state.discardPile.push(toDeedTableCard(soldDeed));
    deedsForceSold.push({
      instanceId: soldDeed.instanceId,
      name: soldDeed.name,
      proceeds,
    });
  }

  return { sharesLiquidated, shareLiquidationProceeds, deedsForceSold };
}

function chargePlayerWithLiquidation(
  state: GameState,
  player: PlayerState,
  amount: number,
  indexPrice: number,
): { paid: number; report: LiquidationReport } {
  player.cash -= amount;
  const report = coverShortfall(state, player, indexPrice, 0);
  if (player.cash < 0) {
    const unpaid = -player.cash;
    player.cash = 0;
    return { paid: Math.max(0, amount - unpaid), report };
  }
  return { paid: amount, report };
}

function enterReveal(
  state: GameState,
  kind: RevealSummary["kind"],
  headline: string,
  summary: string,
  entries: RevealEntry[],
  nowMs: number,
): void {
  state.phase = "REVEAL";
  state.activeAuction = null;
  state.activeBuyout = null;
  state.openLoanRequest = null;
  state.lastReveal = {
    kind,
    headline,
    summary,
    entries,
    endsAtMs: nowMs + REVEAL_DURATION_MS,
  };
}

function formatSummaryParts(parts: string[], fallback: string): string {
  return parts.length > 0 ? parts.join(", ") : fallback;
}

function applyStandardEventCard(state: GameState): {
  headline: string;
  summary: string;
  entries: RevealEntry[];
} {
  const card = state.focalCard;
  if (card?.cardKind !== "EVENT") {
    return { headline: "Event", summary: "", entries: [] };
  }
  const indexPrice = getCurrentIndexPrice(state);

  switch (card.eventId) {
    case "evt-tax-audit": {
      const parts: string[] = [];
      const entries: RevealEntry[] = [];
      for (const player of state.players) {
        const assetCount = player.deeds.length;
        const bill = assetCount * PROPERTY_TAX_PER_ASSET;
        if (bill <= 0) continue;
        const { paid, report } = chargePlayerWithLiquidation(
          state,
          player,
          bill,
          indexPrice,
        );
        const liqNote =
          report.deedsForceSold.length > 0
            ? " (forced sale)"
            : report.sharesLiquidated > 0
              ? ` (sold ${report.sharesLiquidated} sh)`
              : "";
        parts.push(`${player.name} ${fmtSigned(-paid)}${liqNote}`);
        entries.push({
          label: player.name,
          value: `${fmtSigned(-paid)}${liqNote}`,
          tone: "negative",
        });
      }
      const summary = formatSummaryParts(parts, "No Assets owned");
      pushLog(state, "EVENT", `Property Tax Bill: ${summary}`);
      return { headline: card.headline, summary, entries };
    }
    case "evt-credit-squeeze": {
      const parts: string[] = [];
      const entries: RevealEntry[] = [];
      for (const player of state.players) {
        if (getActiveBorrowedLoansCount(state, player.id) > 0) {
          const { paid, report } = chargePlayerWithLiquidation(
            state,
            player,
            CREDIT_TIGHTENING_FEE,
            indexPrice,
          );
          const liqNote =
            report.deedsForceSold.length > 0
              ? " (forced sale)"
              : report.sharesLiquidated > 0
                ? ` (sold ${report.sharesLiquidated} sh)`
                : "";
          parts.push(`${player.name} ${fmtSigned(-paid)}${liqNote}`);
          entries.push({
            label: player.name,
            value: `${fmtSigned(-paid)}${liqNote}`,
            tone: "negative",
          });
        } else {
          player.cash += CREDIT_TIGHTENING_DEBT_FREE_BONUS;
          parts.push(
            `${player.name} ${fmtSigned(CREDIT_TIGHTENING_DEBT_FREE_BONUS)}`,
          );
          entries.push({
            label: player.name,
            value: fmtSigned(CREDIT_TIGHTENING_DEBT_FREE_BONUS),
            tone: "positive",
          });
        }
      }
      const summary = formatSummaryParts(parts, "No players affected");
      pushLog(state, "EVENT", `Credit Tightening: ${summary}`);
      return { headline: card.headline, summary, entries };
    }
    case "evt-street-fair": {
      const parts: string[] = [];
      const entries: RevealEntry[] = [];
      for (const player of state.players) {
        const bizCount = player.deeds.filter(
          (d) => d.kind === "BUSINESS",
        ).length;
        const payout = bizCount * STREET_FAIR_PER_BUSINESS;
        if (payout <= 0) continue;
        player.cash += payout;
        parts.push(`${player.name} ${fmtSigned(payout)}`);
        entries.push({
          label: player.name,
          value: fmtSigned(payout),
          tone: "positive",
        });
      }
      const summary = formatSummaryParts(parts, "No Businesses owned");
      pushLog(state, "EVENT", `Street Festival: ${summary}`);
      return { headline: card.headline, summary, entries };
    }
    default:
      return { headline: card.headline, summary: "", entries: [] };
  }
}

function enterRoundSlip(state: GameState): void {
  const economy = getCurrentEconomy(state);
  const indexPrice = ECONOMY_CONFIG[economy].indexPrice;
  const indexDividend = ECONOMY_CONFIG[economy].indexDividend;

  const entriesById = new Map<string, RoundSlipPlayerEntry>();

  // Step 1-3: Salary + Asset Payouts (incl. condition modifiers & Neighborhood bonus) - Living Expenses
  for (const player of state.players) {
    let rentalPayout = 0;
    let businessPayout = 0;
    let conditionAdjustment = 0;
    const frozenDeedNames: string[] = [];

    for (const deed of player.deeds) {
      if (player.frozenDeedIds.includes(deed.instanceId)) {
        frozenDeedNames.push(deed.name);
        continue;
      }
      const basePayout = deed.payouts[economy];
      const cond = state.deedConditions[deed.instanceId] ?? "STANDARD";
      const condMod = DEED_CONDITION_MODIFIERS[cond];
      if (deed.kind === "RENTAL") {
        rentalPayout += basePayout;
      } else {
        businessPayout += basePayout;
      }
      conditionAdjustment += condMod;
    }
    player.frozenDeedIds = [];

    const neighborhoodBonus = getNeighborhoodBonus(player.deeds);
    const divPayout = player.indexShares * indexDividend;
    const baseDelta =
      ROUND_SALARY +
      rentalPayout +
      businessPayout +
      conditionAdjustment +
      neighborhoodBonus +
      divPayout -
      ROUND_LIVING_COST;
    player.cash += baseDelta;
    player.ready = false;

    // Auto-liquidate Index Shares then 70% lowest-cost asset if Recession / Event losses pushed cash < $0
    const lossReport = coverShortfall(state, player, indexPrice, 0);
    if (player.cash < 0) {
      player.cash = 0;
    }
    const deedProceeds = lossReport.deedsForceSold.reduce(
      (sum, item) => sum + item.proceeds,
      0,
    );

    entriesById.set(player.id, {
      playerId: player.id,
      salary: ROUND_SALARY,
      rentalPayout,
      businessPayout,
      conditionAdjustment,
      neighborhoodBonus,
      indexDividend: divPayout,
      frozenDeedNames,
      livingCost: ROUND_LIVING_COST,
      loansPaid: 0,
      loansReceived: 0,
      sharesLiquidated: lossReport.sharesLiquidated,
      shareLiquidationProceeds: lossReport.shareLiquidationProceeds,
      deedsForceSold: lossReport.deedsForceSold,
      defaultPenaltyApplied: 0,
      netCashDelta:
        baseDelta + lossReport.shareLiquidationProceeds + deedProceeds,
      endingCash: player.cash,
    });
  }

  // Step 4: Settle loans due this round in deterministic creation order
  for (const loan of state.loans) {
    if (loan.status !== "ACTIVE" || loan.dueRound !== state.round) {
      continue;
    }
    const borrower = findPlayer(state, loan.borrowerId);
    const lender = findPlayer(state, loan.lenderId);
    const borrowerEntry = entriesById.get(loan.borrowerId);
    const lenderEntry = entriesById.get(loan.lenderId);
    if (!borrower || !lender || !borrowerEntry || !lenderEntry) {
      continue;
    }

    const loanReport = coverShortfall(
      state,
      borrower,
      indexPrice,
      loan.totalDue,
    );
    const available = Math.max(0, borrower.cash);
    const recovered = Math.min(available, loan.totalDue);
    borrower.cash -= recovered;
    lender.cash += recovered;

    let defaultPenaltyApplied = 0;
    if (recovered >= loan.totalDue) {
      loan.status = "REPAID";
      loan.repaidAmount = loan.totalDue;
      lender.loansCollectedCount += 1;
    } else {
      loan.status = "DEFAULTED";
      loan.repaidAmount = recovered;
      borrower.defaultPenalties += LOAN_DEFAULT_PENALTY;
      defaultPenaltyApplied = LOAN_DEFAULT_PENALTY;
    }

    const loanDeedProceeds = loanReport.deedsForceSold.reduce(
      (sum, item) => sum + item.proceeds,
      0,
    );

    entriesById.set(borrower.id, {
      ...borrowerEntry,
      loansPaid: borrowerEntry.loansPaid + recovered,
      sharesLiquidated:
        borrowerEntry.sharesLiquidated + loanReport.sharesLiquidated,
      shareLiquidationProceeds:
        borrowerEntry.shareLiquidationProceeds +
        loanReport.shareLiquidationProceeds,
      deedsForceSold: [
        ...borrowerEntry.deedsForceSold,
        ...loanReport.deedsForceSold,
      ],
      defaultPenaltyApplied:
        borrowerEntry.defaultPenaltyApplied + defaultPenaltyApplied,
      netCashDelta:
        borrowerEntry.netCashDelta +
        loanReport.shareLiquidationProceeds +
        loanDeedProceeds -
        recovered,
      endingCash: borrower.cash,
    });

    entriesById.set(lender.id, {
      ...lenderEntry,
      loansReceived: lenderEntry.loansReceived + recovered,
      netCashDelta: lenderEntry.netCashDelta + recovered,
      endingCash: lender.cash,
    });
  }

  state.lastRoundSlip = {
    round: state.round,
    economy,
    indexPrice,
    indexDividend,
    entries: state.players.map((player) => {
      const entry = entriesById.get(player.id);
      if (!entry) {
        throw new Error(`Missing round slip entry for player ${player.id}`);
      }
      return {
        ...entry,
        endingCash: player.cash,
      };
    }),
  };

  pushLog(state, "ROUND", `Round ${state.round} Payday settled`);

  state.phase = "ROUND_SLIP";
  state.activePlayerId = null;
  clearFocalCard(state);
  state.activeAuction = null;
  state.activeBuyout = null;
  state.lastReveal = null;
  state.openLoanRequest = null;
  state.hasTradedIndexThisTurn = false;
}

function advanceTurn(state: GameState): void {
  state.openLoanRequest = null;
  state.activeAuction = null;
  state.activeBuyout = null;
  state.lastReveal = null;
  state.hasTradedIndexThisTurn = false;

  if (state.turnIndex + 1 < state.players.length) {
    state.turnIndex += 1;
    const nextPlayer = state.players[state.turnIndex];
    state.activePlayerId = nextPlayer ? nextPlayer.id : null;
    state.phase = "TURN";
    drawNextCard(state);
    return;
  }

  enterRoundSlip(state);
}

function settleRoundSlipAdvance(state: GameState): void {
  for (const player of state.players) {
    player.ready = false;
  }

  if (state.round >= state.maxRounds) {
    state.phase = "FINISHED";
    state.activePlayerId = null;
    clearFocalCard(state);
    state.activeAuction = null;
    state.activeBuyout = null;
    state.lastReveal = null;
    state.openLoanRequest = null;
    state.hasTradedIndexThisTurn = false;
    pushLog(state, "ROUND", "Final round complete — match finished");
    return;
  }

  const prevEconomy = getCurrentEconomy(state);
  state.round += 1;
  const nextEconomy = getCurrentEconomy(state);
  if (nextEconomy !== prevEconomy) {
    pushLog(
      state,
      "ROUND",
      `Economy shifted to ${ECONOMY_CONFIG[nextEconomy].label}`,
    );
  }
  state.turnIndex = 0;
  state.activePlayerId = state.players[0]?.id ?? null;
  state.phase = "TURN";
  state.hasTradedIndexThisTurn = false;
  state.lastReveal = null;
  drawNextCard(state);
}

function finalizeAuction(state: GameState, nowMs: number): void {
  const auction = state.activeAuction;
  if (!auction) {
    return;
  }

  const sellerIndex = state.players.findIndex(
    (p) => p.id === auction.sellerPlayerId,
  );
  const seller = sellerIndex >= 0 ? state.players[sellerIndex] : undefined;

  // Resolve highest sealed bid; ties break by rival earliest in turn order after seller
  let winner: PlayerState | null = null;
  let winningBid: number | null = null;
  const orderedRivals: PlayerState[] = [];
  for (let offset = 1; offset < state.players.length; offset += 1) {
    const idx = (Math.max(0, sellerIndex) + offset) % state.players.length;
    const rival = state.players[idx];
    if (!rival || rival.id === auction.sellerPlayerId) continue;
    orderedRivals.push(rival);
    const bid = Object.hasOwn(auction.submissions, rival.id)
      ? auction.submissions[rival.id]
      : null;
    if (
      bid !== null &&
      bid !== undefined &&
      (winningBid === null || bid > winningBid)
    ) {
      winner = rival;
      winningBid = bid;
    }
  }

  const revealEntries: RevealEntry[] = orderedRivals.map((rival) => {
    const submitted = Object.hasOwn(auction.submissions, rival.id)
      ? auction.submissions[rival.id]
      : null;
    if (submitted === null || submitted === undefined) {
      return { label: rival.name, value: "Passed", tone: "neutral" };
    }
    const isWinner = winner?.id === rival.id;
    return {
      label: rival.name,
      value: `${fmtMoney(submitted)}${isWinner ? " (Winner)" : ""}`,
      tone: isWinner ? "positive" : "neutral",
    };
  });

  if (winner === null || winningBid === null) {
    state.discardPile.push(toDeedTableCard(auction.deed));
    const summary = `No rival bid on ${auction.deed.name} — discarded.`;
    pushLog(state, "AUCTION", `No bids on ${auction.deed.name} — discarded`);
    clearFocalCard(state);
    enterReveal(state, "AUCTION", "No Bids", summary, revealEntries, nowMs);
    return;
  }

  const indexPrice = getCurrentIndexPrice(state);
  if (winner.cash < winningBid) {
    liquidateSharesForAmount(winner, winningBid - winner.cash, indexPrice);
  }
  const actualPaid = Math.min(winner.cash, winningBid);
  winner.cash -= actualPaid;
  winner.deeds.push(auction.deed);
  winner.auctionsWonCount += 1;
  if (state.focalDeedCondition) {
    state.deedConditions[auction.deed.instanceId] = state.focalDeedCondition;
  }

  const brokerCut = getBrokerCut(actualPaid);
  if (seller && brokerCut > 0) {
    seller.cash += brokerCut;
    revealEntries.push({
      label: `${seller.name} (Broker Cut)`,
      value: fmtSigned(brokerCut),
      tone: "positive",
    });
  }

  const brokerSummary =
    seller && brokerCut > 0
      ? ` · ${seller.name} earned ${fmtSigned(brokerCut)} Broker Cut`
      : "";
  const summary = `${winner.name} won ${auction.deed.name} for ${fmtMoney(actualPaid)}${brokerSummary}`;
  pushLog(state, "AUCTION", summary);
  clearFocalCard(state);
  enterReveal(state, "AUCTION", "Auction Sold", summary, revealEntries, nowMs);
}

function finalizeBuyout(
  state: GameState,
  decision: "ACCEPT" | "DEFEND",
  nowMs: number,
  autoTimedOut: boolean,
): void {
  const buyout = state.activeBuyout;
  if (!buyout) return;
  const attacker = findPlayer(state, buyout.attackerId);
  const target = findPlayer(state, buyout.targetPlayerId);

  let headline = "Hostile Buyout";
  let summary = "";
  const entries: RevealEntry[] = [];

  if (decision === "DEFEND" && target && target.cash >= buyout.defenseCost) {
    target.cash -= buyout.defenseCost;
    headline = "Buyout Defended";
    summary = `${target.name} ${autoTimedOut ? "auto-defended" : "defended"} ${buyout.deed.name} (${fmtMoney(buyout.defenseCost)})`;
    entries.push({
      label: target.name,
      value: `Kept · ${fmtSigned(-buyout.defenseCost)}`,
      tone: "negative",
    });
    pushLog(state, "EVENT", summary);
  } else if (attacker && target) {
    const deedIdx = target.deeds.findIndex(
      (d) => d.instanceId === buyout.deed.instanceId,
    );
    if (deedIdx !== -1 && attacker.cash >= buyout.offerPrice) {
      const [transferred] = target.deeds.splice(deedIdx, 1);
      if (transferred) {
        attacker.cash -= buyout.offerPrice;
        target.cash += buyout.offerPrice;
        attacker.deeds.push(transferred);
        target.frozenDeedIds = target.frozenDeedIds.filter(
          (id) => id !== transferred.instanceId,
        );
        headline = "Buyout Complete";
        summary = `${attacker.name} bought out ${target.name}'s ${transferred.name} for ${fmtMoney(buyout.offerPrice)}`;
        entries.push(
          {
            label: attacker.name,
            value: fmtSigned(-buyout.offerPrice),
            tone: "negative",
          },
          {
            label: target.name,
            value: fmtSigned(buyout.offerPrice),
            tone: "positive",
          },
        );
        pushLog(state, "EVENT", summary);
      }
    }
  }

  if (state.focalCard) {
    state.discardPile.push(state.focalCard);
  }
  clearFocalCard(state);
  enterReveal(state, "BUYOUT", headline, summary, entries, nowMs);
}

export interface CreateLobbyOptions {
  readonly roomCode: string;
  readonly seed: number;
  readonly hostPlayer: {
    readonly id: string;
    readonly name: string;
  };
}

export function createLobbyState(options: CreateLobbyOptions): GameState {
  const hostName = options.hostPlayer.name.trim();
  if (!hostName) {
    throw new Error("Host player display name cannot be empty");
  }
  return {
    code: options.roomCode,
    phase: "LOBBY",
    round: 0,
    maxRounds: 12,
    economySchedule: [],
    hostPlayerId: options.hostPlayer.id,
    players: [makePlayer(options.hostPlayer.id, hostName)],
    turnIndex: 0,
    activePlayerId: null,
    drawPile: [],
    discardPile: [],
    focalCard: null,
    focalDeedCondition: null,
    focalDeedInspected: false,
    deedConditions: {},
    hasTradedIndexThisTurn: false,
    activeAuction: null,
    activeBuyout: null,
    lastReveal: null,
    openLoanRequest: null,
    loans: [],
    lastRoundSlip: null,
    recentLog: [],
    rngState: normalizeSeed(options.seed),
    nextEntityId: 1,
    revision: 0,
  };
}

export function addPlayer(
  state: GameState,
  player: { readonly id: string; readonly name: string },
): EngineResult {
  if (state.phase !== "LOBBY") {
    return reject(
      state,
      "ROOM_NOT_OPEN",
      "Cannot join after the match has started",
    );
  }
  const trimmedName = player.name.trim();
  if (!trimmedName) {
    return reject(state, "INVALID_NAME", "Display name is required");
  }
  if (state.players.length >= MAX_PLAYERS) {
    return reject(
      state,
      "TOO_MANY_PLAYERS",
      `Room is full (max ${MAX_PLAYERS} players)`,
    );
  }
  if (state.players.some((existing) => existing.id === player.id)) {
    return reject(state, "DUPLICATE_PLAYER", "Player is already in the room");
  }

  const next = cloneState(state);
  next.players.push(makePlayer(player.id, trimmedName));
  next.maxRounds =
    next.players.length >= MIN_PLAYERS
      ? getMaxRoundsForPlayerCount(next.players.length)
      : 12;
  next.revision += 1;
  return { ok: true, state: next };
}

export function removePlayer(state: GameState, playerId: string): EngineResult {
  if (state.phase !== "LOBBY") {
    return reject(
      state,
      "ROOM_NOT_OPEN",
      "Cannot remove players after the match has started",
    );
  }
  const index = state.players.findIndex((player) => player.id === playerId);
  if (index === -1) {
    return reject(state, "PLAYER_NOT_FOUND", "Player not found");
  }
  const next = cloneState(state);
  next.players.splice(index, 1);
  if (next.hostPlayerId === playerId && next.players.length > 0) {
    next.hostPlayerId = (next.players[0] as PlayerState).id;
  }
  next.maxRounds =
    next.players.length >= MIN_PLAYERS
      ? getMaxRoundsForPlayerCount(next.players.length)
      : 12;
  next.revision += 1;
  return { ok: true, state: next };
}

export function setPlayerConnected(
  state: GameState,
  playerId: string,
  connected: boolean,
): EngineResult {
  const existing = findPlayer(state, playerId);
  if (!existing) {
    return reject(state, "PLAYER_NOT_FOUND", "Player not found");
  }
  if (existing.connected === connected) {
    return { ok: true, state };
  }
  const next = cloneState(state);
  const player = findPlayer(next, playerId);
  if (player) {
    player.connected = connected;
  }
  next.revision += 1;
  return { ok: true, state: next };
}

/**
 * Only rival/simultaneous actions and brief outcome reveals use timers.
 * GOAL_SELECT, TURN, and ROUND_SLIP wait patiently for human players.
 */
export function getNextAlarmMs(state: GameState): number | null {
  switch (state.phase) {
    case "AUCTION":
      return state.activeAuction?.endsAtMs ?? null;
    case "BUYOUT":
      return state.activeBuyout?.endsAtMs ?? null;
    case "REVEAL":
      return state.lastReveal?.endsAtMs ?? null;
    default:
      return null;
  }
}

export function resolveExpiredTimers(
  state: GameState,
  nowMs: number,
): GameState {
  if (
    state.phase === "AUCTION" &&
    state.activeAuction &&
    nowMs >= state.activeAuction.endsAtMs
  ) {
    const next = cloneState(state);
    finalizeAuction(next, nowMs);
    next.revision += 1;
    return next;
  }

  if (
    state.phase === "BUYOUT" &&
    state.activeBuyout &&
    nowMs >= state.activeBuyout.endsAtMs
  ) {
    const next = cloneState(state);
    const target = findPlayer(next, next.activeBuyout?.targetPlayerId ?? "");
    const decision =
      target && target.cash >= (next.activeBuyout?.defenseCost ?? 0)
        ? "DEFEND"
        : "ACCEPT";
    finalizeBuyout(next, decision, nowMs, true);
    next.revision += 1;
    return next;
  }

  if (
    state.phase === "REVEAL" &&
    state.lastReveal &&
    nowMs >= state.lastReveal.endsAtMs
  ) {
    const next = cloneState(state);
    advanceTurn(next);
    next.revision += 1;
    return next;
  }

  return state;
}

export function applyClientEvent(
  state: GameState,
  playerId: string,
  event: ClientEvent,
  nowMs: number,
): EngineResult {
  const actor = findPlayer(state, playerId);
  if (!actor) {
    return reject(state, "PLAYER_NOT_FOUND", "Player is not in this room");
  }

  switch (event.type) {
    case "START_MATCH": {
      if (state.phase !== "LOBBY") {
        return reject(state, "INVALID_PHASE", "Match has already started");
      }
      if (playerId !== state.hostPlayerId) {
        return reject(state, "NOT_HOST", "Only the host can start the match");
      }
      if (state.players.length < MIN_PLAYERS) {
        return reject(
          state,
          "NOT_ENOUGH_PLAYERS",
          `Need at least ${MIN_PLAYERS} players to start`,
        );
      }
      if (state.players.length > MAX_PLAYERS) {
        return reject(
          state,
          "TOO_MANY_PLAYERS",
          `Cannot exceed ${MAX_PLAYERS} players`,
        );
      }

      const next = cloneState(state);
      next.maxRounds = getMaxRoundsForPlayerCount(next.players.length);
      next.phase = "GOAL_SELECT";
      next.round = 0;
      next.activePlayerId = null;
      next.recentLog = [];

      for (const player of next.players) {
        const shuffled = shuffleArray(next.rngState, SECRET_GOAL_IDS);
        next.rngState = shuffled.state;
        player.offeredGoals = shuffled.value.slice(0, 2);
        player.secretGoalId = null;
        player.ready = false;
      }

      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SELECT_GOAL": {
      if (state.phase !== "GOAL_SELECT") {
        return reject(
          state,
          "INVALID_PHASE",
          "Secret goals can only be selected before Round 1",
        );
      }
      if (!actor.offeredGoals?.includes(event.goalId)) {
        return reject(
          state,
          "INVALID_GOAL_CHOICE",
          "Pick one of your two offered Secret Goals",
        );
      }
      if (actor.secretGoalId !== null) {
        return { ok: true, state };
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      nextActor.secretGoalId = event.goalId;
      nextActor.ready = true;
      if (next.players.every((p) => p.secretGoalId !== null)) {
        beginRoundOne(next);
      }
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "INSPECT_DEED": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only inspect an Asset during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (state.focalCard?.cardKind !== "DEED") {
        return reject(state, "NOT_DEED_CARD", "Current card is not an Asset");
      }
      if (state.focalDeedInspected) {
        return reject(
          state,
          "ALREADY_INSPECTED",
          "You already inspected this Asset",
        );
      }
      if (actor.cash < INSPECT_COST) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          `Need ${fmtMoney(INSPECT_COST)} cash to inspect`,
        );
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      nextActor.cash -= INSPECT_COST;
      next.focalDeedInspected = true;
      // Never leak the revealed condition (Gem/Standard/Flawed) into the public log
      pushLog(
        next,
        "INSPECT",
        `${nextActor.name} inspected an asset (${fmtMoney(INSPECT_COST)})`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "BUY_DEED": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only buy an Asset during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (!state.focalCard) {
        return reject(state, "NO_FOCAL_CARD", "No Asset is available to buy");
      }
      if (state.focalCard.cardKind !== "DEED") {
        return reject(
          state,
          "NOT_DEED_CARD",
          "Current card is an Event, not an Asset",
        );
      }
      if (actor.cash < state.focalCard.cost) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash to buy this Asset",
        );
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      const deedCard = next.focalCard as Extract<
        NonNullable<GameState["focalCard"]>,
        { cardKind: "DEED" }
      >;
      const deed = toDeedInstance(deedCard);
      nextActor.cash -= deed.cost;
      nextActor.deeds.push(deed);
      if (next.focalDeedCondition) {
        next.deedConditions[deed.instanceId] = next.focalDeedCondition;
      }
      pushLog(
        next,
        "ASSET",
        `${nextActor.name} bought ${deed.name} for ${fmtMoney(deed.cost)}`,
      );
      clearFocalCard(next);
      advanceTurn(next);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SEND_TO_AUCTION": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only send an Asset to auction during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (!state.focalCard) {
        return reject(
          state,
          "NO_FOCAL_CARD",
          "No Asset is available to auction",
        );
      }
      if (state.focalCard.cardKind !== "DEED") {
        return reject(
          state,
          "NOT_DEED_CARD",
          "Event cards cannot be sent to auction",
        );
      }

      const next = cloneState(state);
      const deedCard = next.focalCard as Extract<
        NonNullable<GameState["focalCard"]>,
        { cardKind: "DEED" }
      >;
      const deed = toDeedInstance(deedCard);
      next.phase = "AUCTION";
      next.activeAuction = {
        deed,
        sellerPlayerId: playerId,
        minBid: deed.auctionStartPrice,
        endsAtMs: nowMs + AUCTION_DURATION_MS,
        submissions: {},
      };
      pushLog(
        next,
        "AUCTION",
        `${actor.name} sent ${deed.name} to Sealed Auction`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "PASS_TURN": {
      if (state.phase !== "TURN") {
        return reject(state, "INVALID_PHASE", "Can only pass during a turn");
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (state.focalCard !== null) {
        return reject(
          state,
          "INVALID_PHASE",
          state.focalCard.cardKind === "EVENT"
            ? "Resolve the Event card instead of passing"
            : "Buy or send this Asset to Sealed Auction (no free discard)",
        );
      }

      const next = cloneState(state);
      pushLog(next, "ROUND", `${actor.name} passed (deck empty)`);
      advanceTurn(next);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESOLVE_EVENT": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only resolve an Event during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (state.focalCard?.cardKind !== "EVENT") {
        return reject(state, "NOT_EVENT_CARD", "Current card is not an Event");
      }
      if (state.focalCard.interactive) {
        return reject(
          state,
          "INVALID_EVENT_CHOICE",
          "This Event requires a choice",
        );
      }

      const next = cloneState(state);
      const outcome = applyStandardEventCard(next);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(
        next,
        "EVENT",
        outcome.headline,
        outcome.summary,
        outcome.entries,
        nowMs,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESOLVE_FLASH_DIP": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only resolve Flash Market Dip during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-flash-dip"
      ) {
        return reject(
          state,
          "NOT_EVENT_CARD",
          "Flash Market Dip is not active",
        );
      }
      if (
        !Number.isInteger(event.shares) ||
        event.shares < 0 ||
        event.shares > FLASH_DIP_MAX_SHARES
      ) {
        return reject(
          state,
          "INVALID_EVENT_CHOICE",
          `Can buy between 0 and ${FLASH_DIP_MAX_SHARES} shares`,
        );
      }
      const totalCost = event.shares * FLASH_DIP_PRICE;
      if (actor.cash < totalCost) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash for those dip shares",
        );
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      let summary = "";
      const entries: RevealEntry[] = [];
      if (event.shares > 0) {
        nextActor.cash -= totalCost;
        nextActor.indexShares += event.shares;
        summary = `${nextActor.name} bought ${event.shares} Index sh at ${fmtMoney(FLASH_DIP_PRICE)}`;
        entries.push({
          label: nextActor.name,
          value: `+${event.shares} sh (${fmtSigned(-totalCost)})`,
          tone: "positive",
        });
      } else {
        summary = `${nextActor.name} skipped Flash Market Dip`;
      }
      pushLog(next, "EVENT", summary);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(next, "EVENT", "Flash Market Dip", summary, entries, nowMs);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESOLVE_DISTRICT_GRANT": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only resolve Neighborhood Grant during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-district-grant"
      ) {
        return reject(
          state,
          "NOT_EVENT_CARD",
          "Neighborhood Grant is not active",
        );
      }

      const next = cloneState(state);
      const parts: string[] = [];
      const entries: RevealEntry[] = [];
      for (const player of next.players) {
        const count = player.deeds.filter(
          (d) => d.neighborhood === event.neighborhood,
        ).length;
        const payout = count * DISTRICT_GRANT_PER_DEED;
        if (payout <= 0) continue;
        player.cash += payout;
        parts.push(`${player.name} ${fmtSigned(payout)}`);
        entries.push({
          label: player.name,
          value: fmtSigned(payout),
          tone: "positive",
        });
      }
      const label = NEIGHBORHOOD_LABELS[event.neighborhood];
      const summary = `${label}: ${formatSummaryParts(parts, "no Assets there")}`;
      pushLog(next, "EVENT", `Neighborhood Grant (${summary})`);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(next, "EVENT", `Grant · ${label}`, summary, entries, nowMs);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESOLVE_SURPRISE_BILL": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only resolve Surprise Bill during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-surprise-bill"
      ) {
        return reject(state, "NOT_EVENT_CARD", "Surprise Bill is not active");
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      const economy = getCurrentEconomy(next);
      const indexPrice = getCurrentIndexPrice(next);
      let summary = "";
      const entries: RevealEntry[] = [];

      if (event.decision === "FREEZE") {
        const eligible = nextActor.deeds.filter(
          (d) => !nextActor.frozenDeedIds.includes(d.instanceId),
        );
        if (eligible.length === 0) {
          return reject(
            state,
            "INVALID_EVENT_CHOICE",
            "No eligible Asset to freeze — must pay $8k",
          );
        }
        eligible.sort((a, b) => {
          const payA = getEffectiveDeedPayout(
            a,
            economy,
            next.deedConditions[a.instanceId] ?? "STANDARD",
          );
          const payB = getEffectiveDeedPayout(
            b,
            economy,
            next.deedConditions[b.instanceId] ?? "STANDARD",
          );
          if (payB !== payA) return payB - payA;
          if (b.cost !== a.cost) return b.cost - a.cost;
          return a.instanceId.localeCompare(b.instanceId);
        });
        const frozen = eligible[0];
        if (!frozen) {
          return reject(
            state,
            "INVALID_EVENT_CHOICE",
            "No eligible Asset to freeze",
          );
        }
        nextActor.frozenDeedIds.push(frozen.instanceId);
        summary = `${nextActor.name} froze ${frozen.name} for this Round Slip`;
        entries.push({
          label: nextActor.name,
          value: `Frozen: ${frozen.name}`,
          tone: "negative",
        });
      } else {
        const { paid, report } = chargePlayerWithLiquidation(
          next,
          nextActor,
          SURPRISE_BILL_COST,
          indexPrice,
        );
        const liqNote =
          report.deedsForceSold.length > 0
            ? " (forced sale)"
            : report.sharesLiquidated > 0
              ? ` (sold ${report.sharesLiquidated} sh)`
              : "";
        summary = `${nextActor.name} paid ${fmtMoney(paid)} Surprise Bill${liqNote}`;
        entries.push({
          label: nextActor.name,
          value: `${fmtSigned(-paid)}${liqNote}`,
          tone: "negative",
        });
      }

      pushLog(next, "EVENT", summary);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(next, "EVENT", "Surprise Bill", summary, entries, nowMs);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESOLVE_RENOVATION": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only resolve Renovation Offer during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-renovation"
      ) {
        return reject(
          state,
          "NOT_EVENT_CARD",
          "Renovation Offer is not active",
        );
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      let summary = "";
      const entries: RevealEntry[] = [];

      if (event.deedId === null) {
        nextActor.cash += RENOVATION_SKIP_BONUS;
        summary = `${nextActor.name} skipped Renovation (+${fmtMoney(RENOVATION_SKIP_BONUS)})`;
        entries.push({
          label: nextActor.name,
          value: fmtSigned(RENOVATION_SKIP_BONUS),
          tone: "positive",
        });
      } else {
        const deed = nextActor.deeds.find((d) => d.instanceId === event.deedId);
        if (!deed) {
          return reject(state, "DEED_NOT_OWNED", "You do not own that Asset");
        }
        const currentCond: DeedCondition =
          next.deedConditions[deed.instanceId] ?? "STANDARD";
        const upgraded = getUpgradeCondition(currentCond);
        if (upgraded === null) {
          return reject(
            state,
            "DEED_ALREADY_GEM",
            "That Asset is already a Hidden Gem",
          );
        }
        if (nextActor.cash < RENOVATION_COST) {
          return reject(
            state,
            "INSUFFICIENT_FUNDS",
            `Need ${fmtMoney(RENOVATION_COST)} cash to renovate`,
          );
        }
        nextActor.cash -= RENOVATION_COST;
        next.deedConditions[deed.instanceId] = upgraded;
        // Keep exact condition tier private in public log and reveal
        summary = `${nextActor.name} renovated ${deed.name} (${fmtMoney(RENOVATION_COST)})`;
        entries.push({
          label: nextActor.name,
          value: `Upgraded ${deed.name} (${fmtSigned(-RENOVATION_COST)})`,
          tone: "neutral",
        });
      }

      pushLog(next, "EVENT", summary);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(next, "EVENT", "Renovation Offer", summary, entries, nowMs);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "INITIATE_BUYOUT": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only launch a buyout during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-buyout-offer"
      ) {
        return reject(state, "NOT_EVENT_CARD", "Hostile Buyout is not active");
      }
      if (event.targetPlayerId === playerId) {
        return reject(
          state,
          "INVALID_BUYOUT_TARGET",
          "Cannot target your own Asset",
        );
      }
      const target = findPlayer(state, event.targetPlayerId);
      if (!target) {
        return reject(state, "PLAYER_NOT_FOUND", "Target player not found");
      }
      const deed = target.deeds.find((d) => d.instanceId === event.deedId);
      if (!deed) {
        return reject(
          state,
          "DEED_NOT_OWNED",
          "Target player does not own that Asset",
        );
      }
      const offerPrice = deed.cost + BUYOUT_PREMIUM;
      if (actor.cash < offerPrice) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash to make that buyout offer",
        );
      }

      const next = cloneState(state);
      next.phase = "BUYOUT";
      next.activeBuyout = {
        attackerId: playerId,
        targetPlayerId: target.id,
        deed: { ...deed, payouts: { ...deed.payouts } },
        offerPrice,
        defenseCost: BUYOUT_DEFENSE_COST,
        endsAtMs: nowMs + BUYOUT_DURATION_MS,
      };
      next.openLoanRequest = null;
      pushLog(
        next,
        "EVENT",
        `${actor.name} offered ${fmtMoney(offerPrice)} for ${target.name}'s ${deed.name}`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SKIP_BUYOUT": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only skip Hostile Buyout during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (
        state.focalCard?.cardKind !== "EVENT" ||
        state.focalCard.eventId !== "evt-buyout-offer"
      ) {
        return reject(state, "NOT_EVENT_CARD", "Hostile Buyout is not active");
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      nextActor.cash += BUYOUT_FINDERS_FEE;
      const summary = `${nextActor.name} skipped Hostile Buyout (+${fmtMoney(BUYOUT_FINDERS_FEE)})`;
      pushLog(next, "EVENT", summary);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
      }
      clearFocalCard(next);
      enterReveal(
        next,
        "EVENT",
        "Hostile Buyout",
        summary,
        [
          {
            label: nextActor.name,
            value: fmtSigned(BUYOUT_FINDERS_FEE),
            tone: "positive",
          },
        ],
        nowMs,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "RESPOND_BUYOUT": {
      if (state.phase !== "BUYOUT" || !state.activeBuyout) {
        return reject(
          state,
          "INVALID_PHASE",
          "No Hostile Buyout is currently active",
        );
      }
      if (nowMs >= state.activeBuyout.endsAtMs) {
        return reject(state, "BUYOUT_EXPIRED", "Buyout timer has expired");
      }
      if (playerId !== state.activeBuyout.targetPlayerId) {
        return reject(
          state,
          "NOT_BUYOUT_TARGET",
          "Only the targeted owner can respond to this buyout",
        );
      }
      if (
        event.decision === "DEFEND" &&
        actor.cash < state.activeBuyout.defenseCost
      ) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          `Need ${fmtMoney(state.activeBuyout.defenseCost)} cash to defend this Asset`,
        );
      }

      const next = cloneState(state);
      finalizeBuyout(next, event.decision, nowMs, false);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "TRADE_INDEX": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only trade Index Fund shares during your turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (state.hasTradedIndexThisTurn) {
        return reject(
          state,
          "ALREADY_TRADED_INDEX",
          "You already traded Index Fund shares this turn",
        );
      }
      if (!Number.isSafeInteger(event.deltaShares) || event.deltaShares === 0) {
        return reject(
          state,
          "INVALID_TRADE_AMOUNT",
          "Trade amount must be a non-zero whole number of shares",
        );
      }

      const indexPrice = getCurrentIndexPrice(state);
      if (event.deltaShares > 0) {
        const totalCost = event.deltaShares * indexPrice;
        if (actor.cash < totalCost) {
          return reject(
            state,
            "INSUFFICIENT_FUNDS",
            "Not enough cash to buy those Index Fund shares",
          );
        }
      } else {
        const sharesToSell = Math.abs(event.deltaShares);
        if (actor.indexShares < sharesToSell) {
          return reject(
            state,
            "INSUFFICIENT_SHARES",
            "Not enough Index Fund shares to sell",
          );
        }
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      nextActor.indexShares += event.deltaShares;
      nextActor.cash -= event.deltaShares * indexPrice;
      next.hasTradedIndexThisTurn = true;
      pushLog(
        next,
        "ASSET",
        `${nextActor.name} ${event.deltaShares > 0 ? "bought" : "sold"} ${Math.abs(event.deltaShares)} Index sh at ${fmtMoney(indexPrice)}`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SELL_DEED": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only sell an Asset during your turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      const deedIndex = actor.deeds.findIndex(
        (deed) => deed.instanceId === event.deedId,
      );
      if (deedIndex === -1) {
        return reject(state, "DEED_NOT_OWNED", "You do not own that Asset");
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      const [sold] = nextActor.deeds.splice(deedIndex, 1);
      if (!sold) {
        return reject(state, "DEED_NOT_OWNED", "You do not own that Asset");
      }
      const economy = getCurrentEconomy(next);
      const proceeds = getVoluntaryDeedSalePrice(sold.cost, economy);
      nextActor.cash += proceeds;
      delete next.deedConditions[sold.instanceId];
      nextActor.frozenDeedIds = nextActor.frozenDeedIds.filter(
        (id) => id !== sold.instanceId,
      );
      next.discardPile.push(toDeedTableCard(sold));
      pushLog(
        next,
        "ASSET",
        `${nextActor.name} sold ${sold.name} for ${fmtMoney(proceeds)}`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SUBMIT_SEALED_BID": {
      if (state.phase !== "AUCTION" || !state.activeAuction) {
        return reject(state, "INVALID_PHASE", "No auction is currently active");
      }
      if (nowMs >= state.activeAuction.endsAtMs) {
        return reject(state, "AUCTION_EXPIRED", "Auction has already ended");
      }
      if (playerId === state.activeAuction.sellerPlayerId) {
        return reject(
          state,
          "SELLER_CANNOT_BID",
          "You cannot bid on an Asset you sent to auction",
        );
      }
      if (Object.hasOwn(state.activeAuction.submissions, playerId)) {
        return reject(
          state,
          "ALREADY_SUBMITTED_BID",
          "You already locked in your sealed bid",
        );
      }

      if (event.amount !== null) {
        if (
          !Number.isSafeInteger(event.amount) ||
          event.amount % 1_000 !== 0 ||
          event.amount < state.activeAuction.minBid
        ) {
          return reject(
            state,
            "INVALID_BID_AMOUNT",
            `Bid must be a whole $1k amount of at least ${fmtMoney(state.activeAuction.minBid)}`,
          );
        }
        const indexPrice = getCurrentIndexPrice(state);
        const buyingPower = getPlayerAuctionBuyingPower(actor, indexPrice);
        if (event.amount > buyingPower) {
          return reject(
            state,
            "INSUFFICIENT_FUNDS",
            "Bid exceeds your cash plus Index Shares",
          );
        }
      }

      const next = cloneState(state);
      const auction = next.activeAuction as NonNullable<
        GameState["activeAuction"]
      >;
      auction.submissions[playerId] = event.amount;
      // Do not reveal bid amount or pass/bid distinction until REVEAL
      pushLog(next, "AUCTION", `${actor.name} locked in a sealed bid`);

      const eligibleRivals = next.players.filter(
        (p) => p.id !== auction.sellerPlayerId,
      );
      if (
        eligibleRivals.every((r) => Object.hasOwn(auction.submissions, r.id))
      ) {
        finalizeAuction(next, nowMs);
      }

      next.revision += 1;
      return { ok: true, state: next };
    }

    case "DISMISS_REVEAL": {
      if (state.phase !== "REVEAL") {
        return reject(state, "INVALID_PHASE", "No outcome reveal is active");
      }
      if (
        state.activePlayerId !== null &&
        playerId !== state.activePlayerId &&
        nowMs < (state.lastReveal?.endsAtMs ?? 0)
      ) {
        return reject(
          state,
          "NOT_ACTIVE_PLAYER",
          "Waiting for active player to continue",
        );
      }

      const next = cloneState(state);
      advanceTurn(next);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "REQUEST_LOAN": {
      if (state.phase !== "TURN" && state.phase !== "AUCTION") {
        return reject(
          state,
          "INVALID_PHASE",
          "Loans can only be requested during a turn or auction",
        );
      }
      if (state.openLoanRequest !== null) {
        return reject(
          state,
          "LOAN_REQUEST_OPEN",
          "Another loan request is already open on the table",
        );
      }
      if (
        getActiveBorrowedLoansCount(state, playerId) >=
        MAX_ACTIVE_BORROWED_LOANS
      ) {
        return reject(
          state,
          "LOAN_CAP_REACHED",
          `Cannot hold more than ${MAX_ACTIVE_BORROWED_LOANS} active borrowed loans`,
        );
      }
      const dueRound = state.round + LOAN_TERM_ROUNDS;
      if (dueRound > state.maxRounds) {
        return reject(
          state,
          "LOAN_EXCEEDS_FINAL_ROUND",
          "Loan repayment would fall after the final round",
        );
      }

      const next = cloneState(state);
      next.openLoanRequest = {
        id: nextId(next, "loan-req"),
        borrowerId: playerId,
        principal: event.principal,
        totalDue: getLoanTotalDue(event.principal),
        requestedRound: next.round,
        dueRound,
      };
      pushLog(
        next,
        "LOAN",
        `${actor.name} asked for a ${fmtMoney(event.principal)} loan`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "FUND_LOAN": {
      if (state.phase !== "TURN" && state.phase !== "AUCTION") {
        return reject(
          state,
          "INVALID_PHASE",
          "Loans can only be funded during a turn or auction",
        );
      }
      const request = state.openLoanRequest;
      if (!request || request.id !== event.loanRequestId) {
        return reject(
          state,
          "LOAN_REQUEST_NOT_FOUND",
          "No matching open loan request",
        );
      }
      if (playerId === request.borrowerId) {
        return reject(
          state,
          "CANNOT_FUND_OWN_LOAN",
          "You cannot fund your own loan request",
        );
      }
      if (actor.cash < request.principal) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash to fund this loan",
        );
      }
      if (
        state.phase === "AUCTION" &&
        state.activeAuction &&
        Object.hasOwn(state.activeAuction.submissions, playerId)
      ) {
        const committedBid = state.activeAuction.submissions[playerId];
        if (committedBid !== null && committedBid !== undefined) {
          const indexPrice = getCurrentIndexPrice(state);
          const remainingBuyingPower =
            actor.cash - request.principal + actor.indexShares * indexPrice;
          if (remainingBuyingPower < committedBid) {
            return reject(
              state,
              "INSUFFICIENT_FUNDS",
              "Cannot lend funds committed to your sealed bid",
            );
          }
        }
      }

      const next = cloneState(state);
      const nextRequest = next.openLoanRequest as NonNullable<
        GameState["openLoanRequest"]
      >;
      const lender = findPlayer(next, playerId) as PlayerState;
      const borrower = findPlayer(next, nextRequest.borrowerId);
      if (!borrower) {
        return reject(state, "PLAYER_NOT_FOUND", "Borrower not found");
      }

      lender.cash -= nextRequest.principal;
      borrower.cash += nextRequest.principal;
      next.loans.push({
        id: nextId(next, "loan"),
        borrowerId: borrower.id,
        lenderId: lender.id,
        principal: nextRequest.principal,
        totalDue: nextRequest.totalDue,
        createdRound: next.round,
        dueRound: nextRequest.dueRound,
        status: "ACTIVE",
        repaidAmount: 0,
      });
      pushLog(
        next,
        "LOAN",
        `${lender.name} funded ${borrower.name}'s ${fmtMoney(nextRequest.principal)} loan`,
      );
      next.openLoanRequest = null;
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "READY_NEXT_ROUND": {
      if (state.phase !== "ROUND_SLIP") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only ready up during the Round Slip",
        );
      }
      if (actor.ready) {
        return { ok: true, state };
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      nextActor.ready = true;
      if (next.players.every((player) => player.ready)) {
        settleRoundSlipAdvance(next);
      }
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "HOST_FORCE_ADVANCE": {
      if (playerId !== state.hostPlayerId) {
        return reject(
          state,
          "NOT_HOST",
          "Only the host can force-advance the table",
        );
      }
      const next = cloneState(state);
      switch (next.phase) {
        case "GOAL_SELECT": {
          for (const player of next.players) {
            if (player.secretGoalId === null) {
              player.secretGoalId =
                player.offeredGoals?.[0] ?? SECRET_GOAL_IDS[0] ?? null;
              player.ready = true;
            }
          }
          beginRoundOne(next);
          pushLog(next, "ROUND", "Host started Round 1");
          next.revision += 1;
          return { ok: true, state: next };
        }
        case "TURN": {
          const active = next.activePlayerId
            ? findPlayer(next, next.activePlayerId)
            : undefined;
          const actorName = active?.name ?? "Player";
          if (next.focalCard) {
            if (next.focalCard.cardKind === "EVENT") {
              if (!next.focalCard.interactive) {
                applyStandardEventCard(next);
              } else {
                pushLog(
                  next,
                  "ROUND",
                  `Host skipped ${actorName}'s ${next.focalCard.headline}`,
                );
              }
            } else {
              pushLog(
                next,
                "ROUND",
                `Host skipped ${actorName}'s turn (${next.focalCard.name} discarded)`,
              );
            }
            next.discardPile.push(next.focalCard);
            clearFocalCard(next);
          } else {
            pushLog(next, "ROUND", `Host skipped ${actorName}'s turn`);
          }
          advanceTurn(next);
          next.revision += 1;
          return { ok: true, state: next };
        }
        case "REVEAL": {
          advanceTurn(next);
          next.revision += 1;
          return { ok: true, state: next };
        }
        case "ROUND_SLIP": {
          pushLog(next, "ROUND", "Host advanced to the next round");
          settleRoundSlipAdvance(next);
          next.revision += 1;
          return { ok: true, state: next };
        }
        default:
          return reject(
            state,
            "INVALID_PHASE",
            "Host force-advance is not available in this phase",
          );
      }
    }
  }
}

export { getCurrentEconomy, getCurrentIndexDividend, getCurrentIndexPrice };
