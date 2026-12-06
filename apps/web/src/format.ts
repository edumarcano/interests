/**
 * Presentation helpers shared by every web component.
 *
 * Money is safe-integer cents, rates are basis points (1 bps = 0.01%) and
 * ownership is parts-per-million of a whole (1_000_000 = 100%). Every helper
 * here works on integers or digit strings; none multiplies or divides a
 * floating-point dollar value, so formatting and parsing stay exact.
 */

const UNAVAILABLE = "\u2014";

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function splitUnits(value: number, scale: number) {
  const magnitude = Math.abs(Math.trunc(value));
  return {
    negative: value < 0 && magnitude > 0,
    whole: Math.floor(magnitude / scale),
    fraction: magnitude % scale,
  };
}

function fractionDigits(fraction: number, precision: number, trim: boolean) {
  const padded = String(fraction).padStart(precision, "0");
  return trim ? padded.replace(/0+$/, "") : padded;
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export interface FormatCentsOptions {
  /** Drop ".00" from whole-dollar amounts ($1,250 instead of $1,250.00). */
  readonly compact?: boolean;
  /** Prefix positive amounts with "+" (negative amounts always show "-"). */
  readonly signed?: boolean;
}

/**
 * Formats integer cents as US dollars. Negative amounts render as `-$500`
 * (never `$-500`). Non-finite input renders as an em dash.
 */
export function formatCents(
  cents: number,
  options: FormatCentsOptions = {},
): string {
  if (!Number.isFinite(cents)) return UNAVAILABLE;
  const { negative, whole, fraction } = splitUnits(cents, 100);
  const decimals =
    options.compact && fraction === 0 ? "" : fractionDigits(fraction, 2, false);
  const body = `$${groupThousands(String(whole))}${decimals ? `.${decimals}` : ""}`;
  if (negative) return `-${body}`;
  return options.signed && whole + fraction > 0 ? `+${body}` : body;
}

/** `formatCents` with whole-dollar amounts shown without cents: $1,250 / $12.50. */
export function formatCentsCompact(
  cents: number,
  options: Omit<FormatCentsOptions, "compact"> = {},
): string {
  return formatCents(cents, { ...options, compact: true });
}

// ---------------------------------------------------------------------------
// Rates and ownership
// ---------------------------------------------------------------------------

/**
 * Formats basis points as a percentage: 450 -> "4.50%". `signed` prefixes
 * positive values with "+" (25 -> "+0.25%").
 */
export function formatBps(
  bps: number,
  options: { readonly trim?: boolean; readonly signed?: boolean } = {},
): string {
  if (!Number.isFinite(bps)) return UNAVAILABLE;
  const { negative, whole, fraction } = splitUnits(bps, 100);
  const decimals = fractionDigits(fraction, 2, options.trim === true);
  const body = `${groupThousands(String(whole))}${decimals ? `.${decimals}` : ""}%`;
  if (negative) return `-${body}`;
  return options.signed && whole + fraction > 0 ? `+${body}` : body;
}

/**
 * Formats parts-per-million ownership as a percentage with up to four
 * decimals and no trailing zeros: 250_000 -> "25%", 125_000 -> "12.5%".
 */
export function formatOwnershipPpm(ppm: number): string {
  if (!Number.isFinite(ppm)) return UNAVAILABLE;
  const { negative, whole, fraction } = splitUnits(ppm, 10_000);
  const decimals = fractionDigits(fraction, 4, true);
  const body = `${whole}${decimals ? `.${decimals}` : ""}%`;
  return negative ? `-${body}` : body;
}

// ---------------------------------------------------------------------------
// Parsing player input (string/regex only; no float multiplication)
// ---------------------------------------------------------------------------

export interface ParseOptions {
  /** Accept 0 as a valid amount. Defaults to false (positive amounts only). */
  readonly allowZero?: boolean;
}

const DECIMAL_PATTERN = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/;
const MAX_WHOLE_DIGITS = 16;

function parseDecimalUnits(
  raw: string,
  precision: number,
  symbol: "$" | "%",
  options: ParseOptions,
): number | null {
  let text = raw.trim();
  if (symbol === "$" && text.startsWith("$")) text = text.slice(1).trimStart();
  if (symbol === "%" && text.endsWith("%")) text = text.slice(0, -1).trimEnd();
  const match = DECIMAL_PATTERN.exec(text);
  if (!match) return null;
  const whole = (match[1] ?? "").replace(/,/g, "").replace(/^0+(?=\d)/, "");
  const fraction = match[2] ?? "";
  if (fraction.length > precision || whole.length > MAX_WHOLE_DIGITS)
    return null;
  const units =
    Number(whole) * 10 ** precision + Number(fraction.padEnd(precision, "0"));
  if (!Number.isSafeInteger(units)) return null;
  if (units === 0 && !options.allowZero) return null;
  return units;
}

/**
 * Parses "100", "1,250.50", "$500" or "19.99" into integer cents. Returns
 * null for empty, negative, non-numeric, more than two decimals, zero (unless
 * `allowZero`) or amounts beyond the safe-integer range.
 */
export function parseDollarsToCents(
  raw: string,
  options: ParseOptions = {},
): number | null {
  return parseDecimalUnits(raw, 2, "$", options);
}

/** Parses a percentage with up to two decimals ("7.5", "6.25%") into bps. */
export function parsePercentToBps(
  raw: string,
  options: ParseOptions = {},
): number | null {
  return parseDecimalUnits(raw, 2, "%", options);
}

/** Parses a percentage with up to four decimals ("12.5", "33.3333%") into ppm. */
export function parsePercentToPpm(
  raw: string,
  options: ParseOptions = {},
): number | null {
  return parseDecimalUnits(raw, 4, "%", options);
}

function unitsToInput(units: number, precision: number): string {
  const { negative, whole, fraction } = splitUnits(units, 10 ** precision);
  const decimals = fractionDigits(fraction, precision, true);
  return `${negative ? "-" : ""}${whole}${decimals ? `.${decimals}` : ""}`;
}

/** Exact text for prefilling a dollar input: 2305 -> "23.05", 2300000 -> "23000". */
export function centsToDollarsInput(cents: number): string {
  return unitsToInput(cents, 2);
}

/** Exact text for prefilling a percent input from bps: 675 -> "6.75". */
export function bpsToPercentInput(bps: number): string {
  return unitsToInput(bps, 2);
}

/** Exact text for prefilling a percent input from ppm: 125_000 -> "12.5". */
export function ppmToPercentInput(ppm: number): string {
  return unitsToInput(ppm, 4);
}

// ---------------------------------------------------------------------------
// Names for ids
// ---------------------------------------------------------------------------

/** Last-resort label for an id slug: "capital-allocator" -> "Capital Allocator". */
export function humanizeSlug(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Display name for the player's own starting profile. */
export function profileLabel(self: {
  readonly profileId: string;
  readonly profile?: { readonly name: string } | null;
}): string {
  return self.profile?.name ?? humanizeSlug(self.profileId);
}

/** Display name for an objective id, preferring names already in the view. */
export function objectiveLabel(
  self: {
    readonly selectedObjective?: {
      readonly id: string;
      readonly name: string;
    } | null;
    readonly offeredObjectives?: readonly {
      readonly id: string;
      readonly name: string;
    }[];
  },
  objectiveId: string,
): string {
  if (self.selectedObjective?.id === objectiveId)
    return self.selectedObjective.name;
  return (
    self.offeredObjectives?.find((objective) => objective.id === objectiveId)
      ?.name ?? humanizeSlug(objectiveId)
  );
}

const FUND_SHORT_LABELS: Readonly<Record<string, string>> = {
  "broad-market-fund": "Broad",
  "growth-fund": "Growth",
  "income-defensive-fund": "Income",
};

/** Short public-fund label: "broad-market-fund" -> "Broad". */
export function fundShortLabel(instrumentId: string): string {
  return (
    FUND_SHORT_LABELS[instrumentId] ??
    humanizeSlug(instrumentId.replace(/-fund$/, ""))
  );
}

const ACTIVITY_LABELS = {
  strong: "Strong",
  steady: "Steady",
  soft: "Soft",
  weak: "Weak",
} as const;

/** Public economic-activity bucket as player-facing text. */
export function formatEconomicActivity(
  activity: keyof typeof ACTIVITY_LABELS,
): string {
  return ACTIVITY_LABELS[activity] ?? humanizeSlug(String(activity));
}

/** "easy" -> "Easy". */
export function formatCreditEnvironment(environment: string): string {
  return humanizeSlug(environment);
}

/**
 * Formats an authoritative objective-check number by its unit. Booleans
 * render as Met / Needed (a non-zero value means met).
 */
export function formatObjectiveValue(
  unit: "cents" | "bps" | "count" | "boolean",
  value: number,
): string {
  switch (unit) {
    case "cents":
      return formatCentsCompact(value);
    case "bps":
      return formatBps(value, { trim: true });
    case "boolean":
      return value ? "Met" : "Needed";
    default:
      return Number.isFinite(value)
        ? groupThousands(String(value))
        : UNAVAILABLE;
  }
}

/**
 * Display-only bar fill (0-100) for an objective check. Returns null when the
 * target is zero or any input is not finite, so callers show an em dash.
 */
export function objectiveFillPercent(
  actual: number,
  target: number,
): number | null {
  if (!Number.isFinite(actual) || !Number.isFinite(target) || target === 0)
    return null;
  const ratio = (actual / target) * 100;
  if (!Number.isFinite(ratio)) return null;
  return Math.min(100, Math.max(0, Math.round(ratio)));
}

// ---------------------------------------------------------------------------
// Error copy
// ---------------------------------------------------------------------------

const GENERIC_ERROR = "Something went wrong. Please try again.";
const CAPACITY_REACHED =
  "The match has reached an internal limit and cannot record that action.";
const NUMBER_TOO_LARGE = "A value in this action is too large to process.";
const NOT_OPEN_DEAL = "That deal is no longer open. Refresh and try again.";
const NO_LONGER_VALID = "Those terms are not valid. Check them and try again.";

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  // Connection, room and session codes (server).
  UNAUTHENTICATED: "Your session has expired. Rejoin the room to continue.",
  NOT_A_ROOM_MEMBER: "You are not a member of this room.",
  NOT_A_MATCH_PLAYER: "You are not a player in this match.",
  INCOMPATIBLE_PROTOCOL: "This page is out of date. Refresh to continue.",
  INVALID_INPUT:
    "Some of the details entered are not valid. Check them and try again.",
  NOT_CURRENT_CONTROLLER:
    "Another tab or device is controlling your seat. Reload to take it back.",
  NOT_ROOM_HOST: "Only the room host can do that.",
  ROOM_NOT_READY:
    "All four players must be connected and in sync before that can happen.",
  ROOM_NOT_FOUND: "We could not find a room with that code.",
  ROOM_NOT_OPEN: "That room is no longer open for joining.",
  ROOM_FULL: "That room already has four players.",
  ROOM_CODE_EXHAUSTED: "No room codes are available right now. Try again soon.",
  NICKNAME_TAKEN: "That nickname is already taken in this room.",
  ALREADY_MEMBER: "This browser is already seated in that room.",
  INVALID_RECOVERY_CREDENTIAL: "That recovery code does not match this room.",
  FORBIDDEN: "You do not have permission to do that.",
  RATE_LIMITED: "Too many requests. Wait a moment and try again.",
  NOT_FOUND: "We could not find what you were looking for.",
  INTERNAL_ERROR: "Something went wrong on our side. Please try again.",
  UNKNOWN_ERROR: GENERIC_ERROR,
  REJECTED: "That action was rejected. Review the game and try again.",

  // Match lifecycle (server).
  NO_ACTIVE_MATCH: "There is no active match in this room.",
  MATCH_NOT_FOUND: "We could not find that match.",
  MATCH_ALREADY_EXISTS: "A match has already started in this room.",
  MATCH_FINISHED: "This match has already finished.",
  MATCH_INCOMPATIBLE:
    "This match was saved by a different game version and cannot be loaded.",
  ROOM_PAUSED: "The game is paused. Resume it before taking actions.",
  SYSTEM_FAULT:
    "The match hit a problem and is paused. Ask the host to check on it.",
  STALE_REVISION:
    "The game moved on while you were deciding. Review the latest state and try again.",
  COMMAND_ID_REUSED: "That request was already used. Try the action again.",
  GAMEPLAY_REJECTED: "That action is not allowed right now.",
  INVALID_SNAPSHOT: "The saved match could not be read.",
  INVALID_MATCH_ENVELOPE: "The saved match does not match this room.",
  INVALID_MATCH_MEMBERS: "The saved match does not match this room's players.",
  INVALID_REVISION_TRANSITION: "The match could not record that change.",
  INVALID_TERMINAL_STATE: "The match could not record its final result.",

  // Turn order and phases (engine).
  WRONG_PHASE: "That action is not available in this phase of the game.",
  WRONG_ROUND_STAGE: "That action is not available at this stage of the round.",
  NOT_ACTIVE_SPOTLIGHT: "Wait for your spotlight turn to take this action.",
  INVALID_ACTION: "That action is not valid.",
  UNKNOWN_PLAYER: "That player could not be found.",
  ALREADY_CHOSEN: "You have already locked in an objective.",
  OBJECTIVE_NOT_OFFERED: "That objective was not offered to you.",
  INVALID_QUARTER: "That action does not match the current quarter.",
  WRONG_QUARTER: "That action does not match the current quarter.",
  QUARTER_ALREADY_SETTLED: "This quarter has already been settled.",
  FINALE_INELIGIBLE:
    "The finale requirements are not met for this attempt. No changes were made.",
  FINALE_ACTION_UNAVAILABLE:
    "This finale action is unavailable. No changes were made.",

  // Cash and obligations (engine).
  INSUFFICIENT_AVAILABLE_CASH:
    "You don't have enough available cash for that action.",
  INSUFFICIENT_FUNDS: "You don't have enough cash for that.",
  INSUFFICIENT_HOLDINGS:
    "You don't hold enough of that fund to sell this much.",
  INVALID_AMOUNT: "Enter a valid amount.",
  INVALID_PRICE: "That price is not valid.",
  INVALID_PRINCIPAL: "That loan amount is not valid.",
  INVALID_RATE: "That interest rate is not valid.",
  INVALID_TERM: "That repayment term is not valid.",
  INVALID_RESERVATION: "The cash for this deal could not be set aside.",
  INVALID_ENDPOINT: "That payment could not be routed.",
  SAME_ACCOUNT: "Money cannot be moved to the same account.",
  SAME_PLAYER: "A loan needs two different players.",
  SAME_PARTY: "A deal needs two different players.",
  DESTINATION_OVERFLOW: "That amount is too large for the receiving account.",
  MARKET_VALUE_OVERFLOW: NUMBER_TOO_LARGE,
  OBLIGATION_OVERFLOW: NUMBER_TOO_LARGE,
  UNRELEASED_RESERVATIONS:
    "Release the cash held for the open deal before doing that.",
  PAYMENT_NOT_DUE: "No payment is due on that loan.",
  LOAN_ALREADY_REPAID: "That loan has already been repaid.",
  UNKNOWN_LOAN: "That loan could not be found.",
  WRONG_LOAN_KIND: "That action does not apply to this kind of loan.",

  // Bank financing (engine).
  BANK_UNDERWRITING_FAILED:
    "The bank will not approve that financing. Try a smaller loan or different terms.",
  NPC_BORROWER_UNAVAILABLE: "The bank cannot offer that loan right now.",
  BORROWER_OVERDUE: "Clear overdue payments before borrowing more.",
  PERSONAL_RESERVE_SHORTFALL:
    "You need more personal cash in reserve to cover upcoming payments.",
  ASSET_RESERVE_SHORTFALL:
    "The company needs more cash in reserve to cover its first loan payment.",
  EXCESS_BANK_FUNDING: "The bank loan is larger than this purchase needs.",
  UNSCHEDULED_BUSINESS_DEBT:
    "The company has debt that must be settled before this can happen.",
  UNSUPPORTED_TERMS: "Those loan terms are not supported.",
  INVALID_TERMS: NO_LONGER_VALID,
  QUOTE_CHANGED: "The quote changed. Review the latest quote and try again.",

  // Properties (engine).
  PROPERTY_UNAVAILABLE: "That property is not available.",
  PROPERTY_QUOTE_CHANGED:
    "The property quote changed. Review the latest quote and try again.",
  PROPERTY_OWNER_REQUIRED: "Only an owner of the property can do that.",
  OWNER_CONSENT_REQUIRED: "Every owner must agree before this can go ahead.",
  ALREADY_RENOVATED: "This property has already been renovated.",
  INVALID_PROPERTY_TERMS:
    "Check the cash and ownership split. Cash must match the quote and ownership must total 100%.",
  PROPERTY_CONFIRMATIONS_REQUIRED:
    "Every buyer must confirm the exact terms first.",
  PROPERTY_ALREADY_CONFIRMED: "You have already confirmed these terms.",
  PROPERTY_NOT_CONFIRMED: "You have not confirmed these terms.",

  // Deals and transactions (engine).
  ACTIVE_TRANSACTION: "Finish or cancel the open deal before doing that.",
  ACTIVE_TRANSACTION_EXISTS:
    "Finish or cancel the open deal before starting another.",
  NO_ACTIVE_TRANSACTION: NOT_OPEN_DEAL,
  TRANSACTION_ID_MISMATCH: NOT_OPEN_DEAL,
  INVALID_TRANSACTION_KIND: "That kind of deal is not supported here.",
  STALE_TERMS_REVISION:
    "These deal terms changed \u2014 review the latest terms and try again.",
  FINANCING_NOT_READY: "Financing for this deal is not ready yet.",
  INVALID_FINANCING_REQUEST: "That financing request is not valid.",
  NO_FINANCING_REQUEST: "This deal has no financing request.",
  OFFER_ALREADY_EXISTS: "You have already made an offer for that.",
  OFFER_ALREADY_ACCEPTED: "That offer has already been accepted.",
  NO_OFFER: "There is no offer to act on.",
  UNAUTHORIZED_BUYER: "Only the buyer can do that.",

  // Business capital, auctions and exits (engine).
  UNKNOWN_ASSET: "That asset could not be found.",
  UNKNOWN_BUSINESS: "That business could not be found.",
  UNSUPPORTED_ASSET: "That asset cannot be used for this deal.",
  ENCUMBERED_ASSET: "That asset has debt or claims attached.",
  SELLER_NOT_SOLE_OWNER: "Only the sole owner can sell the whole asset.",
  INVALID_CAPITAL_CONSIDERATION:
    "Those terms cannot be used. Check the amounts, ownership and company obligations.",
  CAPITAL_PARTICIPANT_REQUIRED: "Only people in this deal can do that.",
  CAPITAL_CONFIRMATIONS_REQUIRED: "Everyone in the deal must confirm first.",
  CAPITAL_ALREADY_CONFIRMED: "You have already confirmed these terms.",
  CAPITAL_NOT_CONFIRMED: "You have not confirmed these terms.",
  INVALID_EXPANSION:
    "That company expansion is not valid. Check the amount and try again.",
  EXPANSION_CAP_EXCEEDED:
    "That expansion is above this quarter's limit. A company can add up to the larger of $10,000 or 25% of its enterprise value each quarter.",
  TRANSACTION_PARTICIPANT_REQUIRED: "Only people in this deal can do that.",
  BUSINESS_EXPANSION_REQUIRES_CONSENT:
    "Expanding a company with other owners needs every owner to agree.",
  AUCTION_SEAT_INELIGIBLE: "You cannot bid in this auction.",
  AUCTION_ALREADY_RESPONDED: "You have already responded to this auction.",
  AUCTION_BID_TOO_LOW: "Your bid is below the minimum bid.",
  INVALID_MATCHED_BUYER: "The matched buyer for this sale is not valid.",
  INSUFFICIENT_PAYOFF:
    "The sale does not raise enough to pay off the company's debts.",

  // Markets, careers and opportunities (engine).
  INVALID_MARKET_TRADE:
    "That market trade is not valid. Check the amounts and try again.",
  CAREER_OFFER_UNAVAILABLE: "That career offer is no longer available.",
  CAREER_RAISE_COOLDOWN:
    "A raise needs two quarters since your last one. Try again later.",
  CAREER_SALARY_CAP_REACHED:
    "Your salary is already at the career cap, so no further raise is available.",
  NOT_WORKING: "You are not currently working a job.",
  OPPORTUNITY_NOT_AVAILABLE: "That opportunity is no longer available.",
  ALREADY_INVESTIGATED: "You have already investigated that opportunity.",
  NOT_FOUND_OR_NOT_VISIBLE: "That item is not available to you.",

  // Deterministic counters (engine).
  COUNTER_EXHAUSTED: CAPACITY_REACHED,
  JOURNAL_ID_EXHAUSTED: CAPACITY_REACHED,
  SETTLEMENT_ID_EXHAUSTED: CAPACITY_REACHED,
  OPPORTUNITY_ID_EXHAUSTED: CAPACITY_REACHED,
  TRANSACTION_ID_EXHAUSTED: CAPACITY_REACHED,
  LOAN_ID_EXHAUSTED: CAPACITY_REACHED,
};

const CODE_PATTERN = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$|^[A-Z]{3,}$/;

/** True when the text looks like a raw SCREAMING_SNAKE_CASE enum code. */
export function isErrorCode(text: string): boolean {
  return CODE_PATTERN.test(text);
}

/**
 * Turns an engine or server error code into player-facing copy. Known codes
 * map to a plain-English sentence. Unknown codes use `fallback` when it is
 * already readable, and otherwise a humanized generic message, so a raw enum
 * string never reaches the player. Text that is not a code passes through.
 */
export function formatErrorMessage(code: string, fallback?: string): string {
  const known = ERROR_MESSAGES[code];
  if (known) return known;
  if (!isErrorCode(code)) return code.trim() || fallback || GENERIC_ERROR;
  if (fallback?.trim() && !isErrorCode(fallback)) return fallback;
  return `That action could not be completed (${code.toLowerCase().replace(/_/g, " ")}).`;
}

/**
 * Copy for a rejected command acknowledgement. Gameplay rejections carry the
 * engine code in `message`; every other rejection carries its own code.
 */
export function formatCommandError(error: {
  readonly code?: string;
  readonly message?: string;
}): string {
  const message = error.message?.trim() ?? "";
  const key =
    error.code && error.code !== "GAMEPLAY_REJECTED" ? error.code : message;
  return formatErrorMessage(
    key || "GAMEPLAY_REJECTED",
    message && !isErrorCode(message) ? message : undefined,
  );
}

/** Copy for anything thrown while sending a request (API, transport or parse). */
export function formatCaughtError(cause: unknown, fallback: string): string {
  if (typeof cause === "object" && cause !== null) {
    const { code, message } = cause as { code?: unknown; message?: unknown };
    const text = typeof message === "string" ? message : "";
    if (typeof code === "string" && code) return formatErrorMessage(code, text);
    if (text) return formatErrorMessage(text, fallback);
  }
  return fallback;
}
