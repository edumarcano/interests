import type {
  ClientEvent,
  ErrorCode,
  ForcedDeedSaleEntry,
  RoundSlipPlayerEntry,
} from "@interests/v2-protocol";
import {
  AUCTION_ANTI_SNIPE_WINDOW_MS,
  AUCTION_BID_INCREMENT,
  AUCTION_DURATION_MS,
  BUYOUT_DEFENSE_COST,
  BUYOUT_DURATION_MS,
  BUYOUT_FINDERS_FEE,
  BUYOUT_PREMIUM,
  createStarterTableDeck,
  DEBT_FREE_BONUS,
  DISTRICT_GRANT_PER_DEED,
  ECONOMY_CONFIG,
  FLASH_DIP_MAX_SHARES,
  FLASH_DIP_PRICE,
  getDeedPercentagePrice,
  getLoanTotalDue,
  getMaxRoundsForPlayerCount,
  getNeighborhoodBonus,
  LOAN_DEFAULT_PENALTY,
  LOAN_TERM_ROUNDS,
  MARKET_RALLY_PER_SHARE,
  MAX_ACTIVE_BORROWED_LOANS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NEIGHBORHOOD_LABELS,
  ROOF_REPAIR_PER_RENTAL,
  ROUND_LIVING_COST,
  ROUND_SALARY,
  ROUND_SLIP_DURATION_MS,
  SECRET_GOAL_IDS,
  STARTING_CASH,
  STREET_FAIR_PER_BUSINESS,
  TABLE_LOG_MAX_ENTRIES,
  TAX_REFUND_AMOUNT,
  TURN_AFK_TIMEOUT_MS,
  toDeedInstance,
  toDeedTableCard,
  VOLUNTARY_DEED_SALE_PCT,
} from "@interests/v2-rules";
import {
  getActiveBorrowedLoansCount,
  getCurrentEconomy,
  getCurrentIndexDividend,
  getCurrentIndexPrice,
  getForcedDeedSalePrice,
  getPlayerAuctionBuyingPower,
} from "./calculations";
import { generateEconomySchedule, normalizeSeed, shuffleArray } from "./rng";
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
  const sign = amount < 0 ? "-" : "";
  if (abs === 0) return "$0";
  if (abs % 1_000 === 0) return `${sign}$${abs / 1_000}k`;
  if (abs % 100 === 0) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs.toLocaleString("en-US")}`;
}

function pushLog(state: GameState, text: string): void {
  const id = state.nextEntityId;
  state.nextEntityId += 1;
  state.recentLog.push({ id, round: state.round, text });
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
    indexShares: 0,
    secretGoalId: null,
    loansCollectedCount: 0,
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

function drawNextCard(state: GameState): void {
  if (state.drawPile.length === 0 && state.discardPile.length > 0) {
    const shuffled = shuffleArray(state.rngState, state.discardPile);
    state.rngState = shuffled.state;
    state.drawPile = shuffled.value;
    state.discardPile = [];
  }
  state.focalCard = state.drawPile.pop() ?? null;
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

function formatSummaryParts(parts: string[], fallback: string): string {
  return parts.length > 0 ? parts.join(", ") : fallback;
}

function applyStandardEventCard(state: GameState): void {
  const card = state.focalCard;
  if (card?.cardKind !== "EVENT") return;
  const indexPrice = getCurrentIndexPrice(state);

  switch (card.eventId) {
    case "evt-roof-repair": {
      const parts: string[] = [];
      for (const player of state.players) {
        const rentalCount = player.deeds.filter(
          (d) => d.kind === "RENTAL",
        ).length;
        const bill = rentalCount * ROOF_REPAIR_PER_RENTAL;
        if (bill <= 0) continue;
        if (player.cash < bill) {
          liquidateSharesForAmount(player, bill - player.cash, indexPrice);
        }
        const paid = Math.min(player.cash, bill);
        player.cash -= paid;
        parts.push(`${player.name} −${fmtMoney(paid)}`);
      }
      pushLog(
        state,
        `Roof & Plumbing Bill: ${formatSummaryParts(parts, "no Rentals owned")}`,
      );
      break;
    }
    case "evt-street-fair": {
      const parts: string[] = [];
      for (const player of state.players) {
        const bizCount = player.deeds.filter(
          (d) => d.kind === "BUSINESS",
        ).length;
        const payout = bizCount * STREET_FAIR_PER_BUSINESS;
        if (payout <= 0) continue;
        player.cash += payout;
        parts.push(`${player.name} +${fmtMoney(payout)}`);
      }
      pushLog(
        state,
        `Street Festival: ${formatSummaryParts(parts, "no Businesses owned")}`,
      );
      break;
    }
    case "evt-tax-refund": {
      const minCash = Math.min(...state.players.map((p) => p.cash));
      const winners: string[] = [];
      for (const player of state.players) {
        if (player.cash === minCash) {
          player.cash += TAX_REFUND_AMOUNT;
          winners.push(player.name);
        }
      }
      pushLog(
        state,
        `Small-Business Rebate: ${winners.join(", ")} +${fmtMoney(TAX_REFUND_AMOUNT)}`,
      );
      break;
    }
    case "evt-market-rally": {
      const parts: string[] = [];
      for (const player of state.players) {
        const payout = player.indexShares * MARKET_RALLY_PER_SHARE;
        if (payout <= 0) continue;
        player.cash += payout;
        parts.push(`${player.name} +${fmtMoney(payout)}`);
      }
      pushLog(
        state,
        `Index Dividend Surprise: ${formatSummaryParts(parts, "no shares held")}`,
      );
      break;
    }
    case "evt-debt-free": {
      const winners: string[] = [];
      for (const player of state.players) {
        if (getActiveBorrowedLoansCount(state, player.id) === 0) {
          player.cash += DEBT_FREE_BONUS;
          winners.push(player.name);
        }
      }
      pushLog(
        state,
        `Clean Balance Sheet: ${formatSummaryParts(
          winners.map((n) => `${n} +${fmtMoney(DEBT_FREE_BONUS)}`),
          "all players carry debt",
        )}`,
      );
      break;
    }
    default:
      break;
  }
}

function enterRoundSlip(state: GameState, nowMs: number): void {
  const economy = getCurrentEconomy(state);
  const indexPrice = ECONOMY_CONFIG[economy].indexPrice;
  const indexDividend = ECONOMY_CONFIG[economy].indexDividend;

  const entriesById = new Map<string, RoundSlipPlayerEntry>();

  // Step 1-3: Salary + Asset Payouts (incl. Neighborhood set bonus) - Living Expenses
  for (const player of state.players) {
    let rentalPayout = 0;
    let businessPayout = 0;
    for (const deed of player.deeds) {
      const payout = deed.payouts[economy];
      if (deed.kind === "RENTAL") {
        rentalPayout += payout;
      } else {
        businessPayout += payout;
      }
    }
    const neighborhoodBonus = getNeighborhoodBonus(player.deeds);
    const divPayout = player.indexShares * indexDividend;
    const baseDelta =
      ROUND_SALARY +
      rentalPayout +
      businessPayout +
      neighborhoodBonus +
      divPayout -
      ROUND_LIVING_COST;
    player.cash += baseDelta;
    player.ready = false;

    entriesById.set(player.id, {
      playerId: player.id,
      salary: ROUND_SALARY,
      rentalPayout,
      businessPayout,
      neighborhoodBonus,
      indexDividend: divPayout,
      livingCost: ROUND_LIVING_COST,
      loansPaid: 0,
      loansReceived: 0,
      sharesLiquidated: 0,
      shareLiquidationProceeds: 0,
      deedsForceSold: [],
      defaultPenaltyApplied: 0,
      netCashDelta: baseDelta,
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

    let sharesLiquidated = 0;
    let shareLiquidationProceeds = 0;
    const deedsForceSold: ForcedDeedSaleEntry[] = [];
    let defaultPenaltyApplied = 0;

    // 4a: Liquidate minimum Index Shares first
    if (borrower.cash < loan.totalDue) {
      const short = loan.totalDue - borrower.cash;
      const liquidated = liquidateSharesForAmount(borrower, short, indexPrice);
      sharesLiquidated = liquidated.sharesSold;
      shareLiquidationProceeds = liquidated.proceeds;
    }

    // 4b: Force-sell deeds at 70% of face value (lowest cost first, tie-break instanceId)
    while (borrower.cash < loan.totalDue && borrower.deeds.length > 0) {
      let pickIndex = 0;
      for (let i = 1; i < borrower.deeds.length; i += 1) {
        const candidate = borrower.deeds[i];
        const current = borrower.deeds[pickIndex];
        if (!candidate || !current) continue;
        if (
          candidate.cost < current.cost ||
          (candidate.cost === current.cost &&
            candidate.instanceId.localeCompare(current.instanceId) < 0)
        ) {
          pickIndex = i;
        }
      }
      const [soldDeed] = borrower.deeds.splice(pickIndex, 1);
      if (!soldDeed) break;
      const proceeds = getForcedDeedSalePrice(soldDeed.cost);
      borrower.cash += proceeds;
      state.discardPile.push(toDeedTableCard(soldDeed));
      deedsForceSold.push({
        instanceId: soldDeed.instanceId,
        name: soldDeed.name,
        proceeds,
      });
    }

    // 4c: Transfer available cash up to totalDue
    const available = Math.max(0, borrower.cash);
    const recovered = Math.min(available, loan.totalDue);
    borrower.cash -= recovered;
    lender.cash += recovered;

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

    entriesById.set(borrower.id, {
      ...borrowerEntry,
      loansPaid: borrowerEntry.loansPaid + recovered,
      sharesLiquidated: borrowerEntry.sharesLiquidated + sharesLiquidated,
      shareLiquidationProceeds:
        borrowerEntry.shareLiquidationProceeds + shareLiquidationProceeds,
      deedsForceSold: [...borrowerEntry.deedsForceSold, ...deedsForceSold],
      defaultPenaltyApplied:
        borrowerEntry.defaultPenaltyApplied + defaultPenaltyApplied,
      netCashDelta:
        borrowerEntry.netCashDelta +
        shareLiquidationProceeds +
        deedsForceSold.reduce((sum, item) => sum + item.proceeds, 0) -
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

  pushLog(state, `Round ${state.round} Payday settled`);

  state.phase = "ROUND_SLIP";
  state.activePlayerId = null;
  state.focalCard = null;
  state.activeAuction = null;
  state.activeBuyout = null;
  state.openLoanRequest = null;
  state.hasTradedIndexThisTurn = false;
  state.turnEndsAtMs = null;
  state.roundSlipEndsAtMs = nowMs + ROUND_SLIP_DURATION_MS;
}

function advanceTurn(state: GameState, nowMs: number): void {
  state.openLoanRequest = null;
  state.activeAuction = null;
  state.activeBuyout = null;
  state.hasTradedIndexThisTurn = false;

  if (state.turnIndex + 1 < state.players.length) {
    state.turnIndex += 1;
    const nextPlayer = state.players[state.turnIndex];
    state.activePlayerId = nextPlayer ? nextPlayer.id : null;
    state.phase = "TURN";
    drawNextCard(state);
    state.turnEndsAtMs = nowMs + TURN_AFK_TIMEOUT_MS;
    state.roundSlipEndsAtMs = null;
    return;
  }

  enterRoundSlip(state, nowMs);
}

function settleRoundSlipAdvance(state: GameState, nowMs: number): void {
  for (const player of state.players) {
    player.ready = false;
  }

  if (state.round >= state.maxRounds) {
    state.phase = "FINISHED";
    state.activePlayerId = null;
    state.focalCard = null;
    state.activeAuction = null;
    state.activeBuyout = null;
    state.openLoanRequest = null;
    state.turnEndsAtMs = null;
    state.roundSlipEndsAtMs = null;
    state.hasTradedIndexThisTurn = false;
    pushLog(state, "Final round complete — match finished");
    return;
  }

  const prevEconomy = getCurrentEconomy(state);
  state.round += 1;
  const nextEconomy = getCurrentEconomy(state);
  if (nextEconomy !== prevEconomy) {
    pushLog(state, `Economy shifted to ${ECONOMY_CONFIG[nextEconomy].label}`);
  }
  state.turnIndex = 0;
  state.activePlayerId = state.players[0]?.id ?? null;
  state.phase = "TURN";
  state.hasTradedIndexThisTurn = false;
  state.roundSlipEndsAtMs = null;
  state.turnEndsAtMs = nowMs + TURN_AFK_TIMEOUT_MS;
  drawNextCard(state);
}

function finalizeAuction(state: GameState, nowMs: number): void {
  const auction = state.activeAuction;
  if (!auction) {
    return;
  }

  if (auction.highBidderId === null || auction.currentBid === null) {
    state.discardPile.push(toDeedTableCard(auction.deed));
    pushLog(state, `Nobody bid on ${auction.deed.name} — discarded`);
  } else {
    const winner = findPlayer(state, auction.highBidderId);
    if (!winner) {
      state.discardPile.push(toDeedTableCard(auction.deed));
    } else {
      const indexPrice = getCurrentIndexPrice(state);
      if (winner.cash < auction.currentBid) {
        liquidateSharesForAmount(
          winner,
          auction.currentBid - winner.cash,
          indexPrice,
        );
      }
      winner.cash -= auction.currentBid;
      winner.deeds.push(auction.deed);
      pushLog(
        state,
        `${winner.name} won ${auction.deed.name} at auction for ${fmtMoney(auction.currentBid)}`,
      );
    }
  }

  state.activeAuction = null;
  state.focalCard = null;
  advanceTurn(state, nowMs);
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

  if (decision === "DEFEND" && target && target.cash >= buyout.defenseCost) {
    target.cash -= buyout.defenseCost;
    pushLog(
      state,
      `${target.name} ${autoTimedOut ? "auto-defended" : "defended"} ${buyout.deed.name} (${fmtMoney(buyout.defenseCost)})`,
    );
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
        pushLog(
          state,
          `${attacker.name} bought out ${target.name}'s ${transferred.name} for ${fmtMoney(buyout.offerPrice)}`,
        );
      }
    }
  }

  if (state.focalCard) {
    state.discardPile.push(state.focalCard);
    state.focalCard = null;
  }
  state.activeBuyout = null;
  advanceTurn(state, nowMs);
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
    hasTradedIndexThisTurn: false,
    activeAuction: null,
    activeBuyout: null,
    openLoanRequest: null,
    loans: [],
    lastRoundSlip: null,
    recentLog: [],
    turnEndsAtMs: null,
    roundSlipEndsAtMs: null,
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

export function getNextAlarmMs(state: GameState): number | null {
  switch (state.phase) {
    case "AUCTION":
      return state.activeAuction?.endsAtMs ?? null;
    case "BUYOUT":
      return state.activeBuyout?.endsAtMs ?? null;
    case "ROUND_SLIP":
      return state.roundSlipEndsAtMs;
    case "TURN":
      return state.turnEndsAtMs;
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
    state.phase === "ROUND_SLIP" &&
    state.roundSlipEndsAtMs !== null &&
    nowMs >= state.roundSlipEndsAtMs
  ) {
    const next = cloneState(state);
    settleRoundSlipAdvance(next, nowMs);
    next.revision += 1;
    return next;
  }

  if (
    state.phase === "TURN" &&
    state.turnEndsAtMs !== null &&
    nowMs >= state.turnEndsAtMs
  ) {
    const next = cloneState(state);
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
            `${actorName} timed out — skipped ${next.focalCard.headline}`,
          );
        }
      } else {
        pushLog(
          next,
          `${actorName} timed out — passed on ${next.focalCard.name}`,
        );
      }
      next.discardPile.push(next.focalCard);
      next.focalCard = null;
    }
    advanceTurn(next, nowMs);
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

      const scheduleStep = generateEconomySchedule(
        next.rngState,
        next.maxRounds,
      );
      next.rngState = scheduleStep.state;
      next.economySchedule = scheduleStep.value;

      const deckStep = shuffleArray(next.rngState, createStarterTableDeck());
      next.rngState = deckStep.state;
      next.drawPile = deckStep.value;
      next.discardPile = [];

      const goalsStep = shuffleArray(next.rngState, SECRET_GOAL_IDS);
      next.rngState = goalsStep.state;
      for (let i = 0; i < next.players.length; i += 1) {
        const player = next.players[i] as PlayerState;
        player.secretGoalId = goalsStep.value[i] ?? null;
        player.ready = false;
      }

      next.round = 1;
      next.turnIndex = 0;
      next.activePlayerId = next.players[0]?.id ?? null;
      next.phase = "TURN";
      next.hasTradedIndexThisTurn = false;
      next.openLoanRequest = null;
      next.activeAuction = null;
      next.activeBuyout = null;
      next.lastRoundSlip = null;
      next.recentLog = [];
      next.roundSlipEndsAtMs = null;
      next.turnEndsAtMs = nowMs + TURN_AFK_TIMEOUT_MS;
      pushLog(
        next,
        `Match started (${next.players.length} players, ${next.maxRounds} rounds)`,
      );
      drawNextCard(next);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "BUY_DEED": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only buy a deed during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (!state.focalCard) {
        return reject(state, "NO_FOCAL_CARD", "No deed is available to buy");
      }
      if (state.focalCard.cardKind !== "DEED") {
        return reject(
          state,
          "NOT_DEED_CARD",
          "Current card is an Event, not a Deed",
        );
      }
      if (actor.cash < state.focalCard.cost) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash to buy this deed",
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
      pushLog(
        next,
        `${nextActor.name} bought ${deed.name} for ${fmtMoney(deed.cost)}`,
      );
      next.focalCard = null;
      advanceTurn(next, nowMs);
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "SEND_TO_AUCTION": {
      if (state.phase !== "TURN") {
        return reject(
          state,
          "INVALID_PHASE",
          "Can only send a deed to auction during a turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      if (!state.focalCard) {
        return reject(
          state,
          "NO_FOCAL_CARD",
          "No deed is available to auction",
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
        startingBid: deed.auctionStartPrice,
        currentBid: null,
        highBidderId: null,
        nextBid: deed.auctionStartPrice,
        endsAtMs: nowMs + AUCTION_DURATION_MS,
        bidCount: 0,
      };
      next.turnEndsAtMs = null;
      pushLog(next, `${actor.name} sent ${deed.name} to auction`);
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
      if (state.focalCard?.cardKind === "EVENT") {
        return reject(
          state,
          "NOT_DEED_CARD",
          "Resolve the Event card instead of passing",
        );
      }

      const next = cloneState(state);
      const card = next.focalCard;
      if (card && card.cardKind === "DEED") {
        pushLog(next, `${actor.name} passed on ${card.name}`);
        next.discardPile.push(card);
        next.focalCard = null;
      } else {
        pushLog(next, `${actor.name} passed`);
      }
      advanceTurn(next, nowMs);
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
      applyStandardEventCard(next);
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
        next.focalCard = null;
      }
      advanceTurn(next, nowMs);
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
      if (event.shares > 0) {
        nextActor.cash -= totalCost;
        nextActor.indexShares += event.shares;
        pushLog(
          next,
          `${nextActor.name} bought ${event.shares} Index sh at ${fmtMoney(FLASH_DIP_PRICE)} (Flash Dip)`,
        );
      } else {
        pushLog(next, `${nextActor.name} skipped Flash Market Dip`);
      }
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
        next.focalCard = null;
      }
      advanceTurn(next, nowMs);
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
      for (const player of next.players) {
        const count = player.deeds.filter(
          (d) => d.neighborhood === event.neighborhood,
        ).length;
        const payout = count * DISTRICT_GRANT_PER_DEED;
        if (payout <= 0) continue;
        player.cash += payout;
        parts.push(`${player.name} +${fmtMoney(payout)}`);
      }
      pushLog(
        next,
        `Neighborhood Grant (${NEIGHBORHOOD_LABELS[event.neighborhood]}): ${formatSummaryParts(parts, "no deeds there")}`,
      );
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
        next.focalCard = null;
      }
      advanceTurn(next, nowMs);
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
          "Cannot target your own deed",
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
          "Target player does not own that deed",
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
      next.turnEndsAtMs = null;
      pushLog(
        next,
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
      pushLog(
        next,
        `${nextActor.name} skipped Hostile Buyout (+${fmtMoney(BUYOUT_FINDERS_FEE)})`,
      );
      if (next.focalCard) {
        next.discardPile.push(next.focalCard);
        next.focalCard = null;
      }
      advanceTurn(next, nowMs);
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
          `Need ${fmtMoney(state.activeBuyout.defenseCost)} cash to defend this deed`,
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
          "Can only sell a deed during your turn",
        );
      }
      if (playerId !== state.activePlayerId) {
        return reject(state, "NOT_ACTIVE_PLAYER", "It is not your turn");
      }
      const deedIndex = actor.deeds.findIndex(
        (deed) => deed.instanceId === event.deedId,
      );
      if (deedIndex === -1) {
        return reject(state, "DEED_NOT_OWNED", "You do not own that deed");
      }

      const next = cloneState(state);
      const nextActor = findPlayer(next, playerId) as PlayerState;
      const [sold] = nextActor.deeds.splice(deedIndex, 1);
      if (!sold) {
        return reject(state, "DEED_NOT_OWNED", "You do not own that deed");
      }
      const proceeds = getDeedPercentagePrice(
        sold.cost,
        VOLUNTARY_DEED_SALE_PCT,
      );
      nextActor.cash += proceeds;
      next.discardPile.push(toDeedTableCard(sold));
      pushLog(
        next,
        `${nextActor.name} sold ${sold.name} for ${fmtMoney(proceeds)}`,
      );
      next.revision += 1;
      return { ok: true, state: next };
    }

    case "PLACE_BID": {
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
          "You cannot bid on a deed you sent to auction",
        );
      }
      if (playerId === state.activeAuction.highBidderId) {
        return reject(
          state,
          "ALREADY_HIGH_BIDDER",
          "You are already the highest bidder",
        );
      }
      const indexPrice = getCurrentIndexPrice(state);
      const buyingPower = getPlayerAuctionBuyingPower(actor, indexPrice);
      if (buyingPower < state.activeAuction.nextBid) {
        return reject(
          state,
          "INSUFFICIENT_FUNDS",
          "Not enough cash and Index shares to place this bid",
        );
      }

      const next = cloneState(state);
      const auction = next.activeAuction as NonNullable<
        GameState["activeAuction"]
      >;
      auction.currentBid = auction.nextBid;
      auction.highBidderId = playerId;
      auction.nextBid = auction.currentBid + AUCTION_BID_INCREMENT;
      auction.bidCount += 1;
      if (auction.endsAtMs - nowMs < AUCTION_ANTI_SNIPE_WINDOW_MS) {
        auction.endsAtMs = nowMs + AUCTION_ANTI_SNIPE_WINDOW_MS;
      }
      pushLog(
        next,
        `${actor.name} bid ${fmtMoney(auction.currentBid)} on ${auction.deed.name}`,
      );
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
        state.activeAuction?.highBidderId === playerId &&
        state.activeAuction.currentBid !== null
      ) {
        const indexPrice = getCurrentIndexPrice(state);
        const remainingBuyingPower =
          actor.cash - request.principal + actor.indexShares * indexPrice;
        if (remainingBuyingPower < state.activeAuction.currentBid) {
          return reject(
            state,
            "INSUFFICIENT_FUNDS",
            "Cannot lend funds committed to your active high bid",
          );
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
        settleRoundSlipAdvance(next, nowMs);
      }
      next.revision += 1;
      return { ok: true, state: next };
    }
  }
}

export { getCurrentEconomy, getCurrentIndexDividend, getCurrentIndexPrice };
