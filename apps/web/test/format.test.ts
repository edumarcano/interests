import { describe, expect, it } from "vitest";
import {
  bpsToPercentInput,
  centsToDollarsInput,
  formatBps,
  formatCaughtError,
  formatCents,
  formatCentsCompact,
  formatCommandError,
  formatErrorMessage,
  formatOwnershipPpm,
  humanizeSlug,
  isErrorCode,
  objectiveLabel,
  parseDollarsToCents,
  parsePercentToBps,
  parsePercentToPpm,
  ppmToPercentInput,
  profileLabel,
} from "../src/format";

describe("formatCents", () => {
  it("formats positive, zero and large amounts with commas", () => {
    expect(formatCents(125_000)).toBe("$1,250.00");
    expect(formatCents(123_456)).toBe("$1,234.56");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(123_456_789_012)).toBe("$1,234,567,890.12");
  });

  it("puts the minus sign before the dollar sign for negative amounts", () => {
    expect(formatCents(-50_000)).toBe("-$500.00");
    expect(formatCents(-1_250)).toBe("-$12.50");
    expect(formatCents(-5)).toBe("-$0.05");
    expect(formatCents(-50_000)).not.toContain("$-");
  });

  it("never shows a negative zero", () => {
    expect(formatCents(-0)).toBe("$0.00");
    expect(formatCents(-0.4)).toBe("$0.00");
  });

  it("prefixes positive amounts when signed", () => {
    expect(formatCents(25_000, { signed: true })).toBe("+$250.00");
    expect(formatCents(0, { signed: true })).toBe("$0.00");
    expect(formatCents(-25_000, { signed: true })).toBe("-$250.00");
    expect(formatCentsCompact(25_000, { signed: true })).toBe("+$250");
  });

  it("drops cents only from whole-dollar amounts when compact", () => {
    expect(formatCentsCompact(125_000)).toBe("$1,250");
    expect(formatCentsCompact(0)).toBe("$0");
    expect(formatCentsCompact(1_250)).toBe("$12.50");
    expect(formatCentsCompact(-50_000)).toBe("-$500");
    expect(formatCentsCompact(-1_250)).toBe("-$12.50");
  });

  it("is exact for the largest safe integer", () => {
    expect(formatCents(Number.MAX_SAFE_INTEGER)).toBe("$90,071,992,547,409.91");
  });

  it("renders non-finite input as an em dash", () => {
    expect(formatCents(Number.NaN)).toBe("\u2014");
    expect(formatCents(Number.POSITIVE_INFINITY)).toBe("\u2014");
  });
});

describe("formatBps and formatOwnershipPpm", () => {
  it("formats basis points as two-decimal percentages", () => {
    expect(formatBps(450)).toBe("4.50%");
    expect(formatBps(1000)).toBe("10.00%");
    expect(formatBps(0)).toBe("0.00%");
    expect(formatBps(5)).toBe("0.05%");
    expect(formatBps(-125)).toBe("-1.25%");
  });

  it("trims trailing zeros on request", () => {
    expect(formatBps(450, { trim: true })).toBe("4.5%");
    expect(formatBps(8000, { trim: true })).toBe("80%");
    expect(formatBps(9350, { trim: true })).toBe("93.5%");
  });

  it("formats ownership in ppm without trailing zeros", () => {
    expect(formatOwnershipPpm(250_000)).toBe("25%");
    expect(formatOwnershipPpm(125_000)).toBe("12.5%");
    expect(formatOwnershipPpm(1_000_000)).toBe("100%");
    expect(formatOwnershipPpm(333_333)).toBe("33.3333%");
    expect(formatOwnershipPpm(1)).toBe("0.0001%");
    expect(formatOwnershipPpm(0)).toBe("0%");
  });
});

describe("parseDollarsToCents", () => {
  it.each([
    ["19.99", 1999],
    ["0.10", 10],
    ["1,250.05", 125_005],
    ["1,250.50", 125_050],
    ["$500", 50_000],
    ["$ 500.5", 50_050],
    ["100", 10_000],
    ["  42  ", 4_200],
    ["5.", 500],
    ["1.00", 100],
  ])("parses %j as %i cents", (raw, cents) => {
    expect(parseDollarsToCents(raw)).toBe(cents);
  });

  it("is exact where float multiplication is not", () => {
    // Number("1.15") * 100 === 114.99999999999999
    expect(parseDollarsToCents("1.15")).toBe(115);
    expect(parseDollarsToCents("0.07")).toBe(7);
    expect(parseDollarsToCents("4.35")).toBe(435);
    expect(parseDollarsToCents("8.2")).toBe(820);
  });

  it.each([
    "",
    "   ",
    "-5",
    "$-5",
    "1.234",
    "1.005",
    "abc",
    "1e3",
    "1,25",
    "1,2500",
    ".5",
    "1.2.3",
    "5%",
    "9999999999999999",
    "90071992547409.92",
  ])("rejects %j", (raw) => {
    expect(parseDollarsToCents(raw)).toBeNull();
  });

  it("accepts the largest safe amount and rejects one cent more", () => {
    expect(parseDollarsToCents("90071992547409.91")).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(parseDollarsToCents("90071992547409.92")).toBeNull();
  });

  it("rejects zero unless allowed", () => {
    expect(parseDollarsToCents("0")).toBeNull();
    expect(parseDollarsToCents("0.00")).toBeNull();
    expect(parseDollarsToCents("0", { allowZero: true })).toBe(0);
    expect(parseDollarsToCents("0.00", { allowZero: true })).toBe(0);
  });
});

describe("percent parsers", () => {
  it("parses percentages with up to two decimals into basis points", () => {
    expect(parsePercentToBps("7.5")).toBe(750);
    expect(parsePercentToBps("6.25%")).toBe(625);
    expect(parsePercentToBps("12")).toBe(1200);
    expect(parsePercentToBps("0.29")).toBe(29);
    expect(parsePercentToBps("0", { allowZero: true })).toBe(0);
    expect(parsePercentToBps("0")).toBeNull();
    expect(parsePercentToBps("6.255")).toBeNull();
    expect(parsePercentToBps("-1")).toBeNull();
    expect(parsePercentToBps("")).toBeNull();
  });

  it("parses percentages with up to four decimals into ppm", () => {
    expect(parsePercentToPpm("12.5")).toBe(125_000);
    expect(parsePercentToPpm("33.3333%")).toBe(333_333);
    expect(parsePercentToPpm("100")).toBe(1_000_000);
    expect(parsePercentToPpm("0.0001")).toBe(1);
    expect(parsePercentToPpm("40.57")).toBe(405_700);
    expect(parsePercentToPpm("33.33333")).toBeNull();
    expect(parsePercentToPpm("abc")).toBeNull();
    expect(parsePercentToPpm("0")).toBeNull();
  });
});

describe("prefilling inputs", () => {
  it("round-trips integers exactly", () => {
    expect(centsToDollarsInput(2_300_000)).toBe("23000");
    expect(centsToDollarsInput(2_305)).toBe("23.05");
    expect(centsToDollarsInput(2_350)).toBe("23.5");
    expect(bpsToPercentInput(675)).toBe("6.75");
    expect(ppmToPercentInput(400_000)).toBe("40");
    expect(ppmToPercentInput(333_333)).toBe("33.3333");
    for (const cents of [1, 7, 115, 1999, 125_005, 99_999_999]) {
      expect(parseDollarsToCents(centsToDollarsInput(cents))).toBe(cents);
    }
    for (const ppm of [1, 125_000, 333_333, 999_999]) {
      expect(parsePercentToPpm(ppmToPercentInput(ppm))).toBe(ppm);
    }
  });
});

describe("names for ids", () => {
  it("humanizes slugs as a last resort", () => {
    expect(humanizeSlug("capital-allocator")).toBe("Capital Allocator");
    expect(humanizeSlug("high_income professional")).toBe(
      "High Income Professional",
    );
    expect(humanizeSlug("")).toBe("");
  });

  it("prefers names already present in the player view", () => {
    expect(
      profileLabel({
        profileId: "corporate-climber",
        profile: { name: "Corporate Climber" },
      }),
    ).toBe("Corporate Climber");
    expect(profileLabel({ profileId: "corporate-climber" })).toBe(
      "Corporate Climber",
    );
    const self = {
      selectedObjective: { id: "founder", name: "Founder" },
      offeredObjectives: [
        { id: "founder", name: "Founder" },
        { id: "independent", name: "Independent Operator" },
      ],
    };
    expect(objectiveLabel(self, "founder")).toBe("Founder");
    expect(objectiveLabel(self, "independent")).toBe("Independent Operator");
    expect(objectiveLabel({}, "property-magnate")).toBe("Property Magnate");
  });
});

describe("formatErrorMessage", () => {
  it("translates engine codes into player-friendly sentences", () => {
    expect(formatErrorMessage("INSUFFICIENT_AVAILABLE_CASH")).toBe(
      "You don't have enough available cash for that action.",
    );
    expect(formatErrorMessage("NOT_ACTIVE_SPOTLIGHT")).toBe(
      "Wait for your spotlight turn to take this action.",
    );
    expect(formatErrorMessage("STALE_TERMS_REVISION")).toBe(
      "These deal terms changed \u2014 review the latest terms and try again.",
    );
    expect(formatErrorMessage("FINALE_INELIGIBLE")).toBe(
      "The finale requirements are not met for this attempt. No changes were made.",
    );
  });

  it("translates server and room codes", () => {
    expect(formatErrorMessage("STALE_REVISION")).toContain("moved on");
    expect(formatErrorMessage("ROOM_PAUSED")).toContain("paused");
    expect(formatErrorMessage("ROOM_FULL")).toBe(
      "That room already has four players.",
    );
    expect(formatErrorMessage("NOT_ROOM_HOST")).toBe(
      "Only the room host can do that.",
    );
  });

  it("never returns a known code verbatim", () => {
    for (const code of [
      "INVALID_PROPERTY_TERMS",
      "BANK_UNDERWRITING_FAILED",
      "AUCTION_BID_TOO_LOW",
      "UNAUTHENTICATED",
      "COUNTER_EXHAUSTED",
      "ACTIVE_TRANSACTION_EXISTS",
    ]) {
      const text = formatErrorMessage(code);
      expect(text).not.toBe(code);
      expect(isErrorCode(text)).toBe(false);
      expect(text).toMatch(/[a-z]/);
    }
  });

  it("humanizes unknown codes and prefers a readable fallback", () => {
    expect(formatErrorMessage("SOMETHING_NEW_HAPPENED")).toBe(
      "That action could not be completed (something new happened).",
    );
    expect(formatErrorMessage("SOMETHING_NEW_HAPPENED", "Try later.")).toBe(
      "Try later.",
    );
    expect(
      formatErrorMessage("SOMETHING_NEW_HAPPENED", "ANOTHER_RAW_CODE"),
    ).toBe("That action could not be completed (something new happened).");
  });

  it("passes readable text through and handles empty input", () => {
    expect(formatErrorMessage("Nickname is required")).toBe(
      "Nickname is required",
    );
    expect(formatErrorMessage("", "Fallback")).toBe("Fallback");
    expect(formatErrorMessage("")).toBe(
      "Something went wrong. Please try again.",
    );
  });
});

describe("formatCommandError", () => {
  it("reads the engine code from gameplay rejections", () => {
    expect(
      formatCommandError({
        code: "GAMEPLAY_REJECTED",
        message: "INSUFFICIENT_AVAILABLE_CASH",
      }),
    ).toBe("You don't have enough available cash for that action.");
  });

  it("uses the server code for other rejections", () => {
    expect(
      formatCommandError({
        code: "STALE_REVISION",
        message: "Expected revision 3 but current revision is 5",
      }),
    ).toContain("moved on");
  });

  it("accepts a bare code in the message and unknown codes with readable text", () => {
    expect(formatCommandError({ message: "WRONG_PHASE" })).toBe(
      "That action is not available in this phase of the game.",
    );
    expect(
      formatCommandError({
        code: "BRAND_NEW_CODE",
        message: "Something specific happened.",
      }),
    ).toBe("Something specific happened.");
    expect(
      formatCommandError({ code: "BRAND_NEW_CODE", message: "BRAND_NEW_CODE" }),
    ).not.toContain("BRAND_NEW_CODE");
  });
});

describe("formatCaughtError", () => {
  it("uses API error codes, plain messages and the fallback", () => {
    expect(
      formatCaughtError(
        Object.assign(new Error("Room already has four players."), {
          code: "ROOM_FULL",
        }),
        "Failed",
      ),
    ).toBe("That room already has four players.");
    expect(
      formatCaughtError(
        Object.assign(new Error("Basket cannot be executed"), {
          code: "INVALID_MARKET_TRADE",
        }),
        "Failed",
      ),
    ).toContain("market trade");
    expect(
      formatCaughtError(new Error("Enter a valid amount."), "Failed"),
    ).toBe("Enter a valid amount.");
    expect(formatCaughtError(new Error("INSUFFICIENT_FUNDS"), "Failed")).toBe(
      "You don't have enough cash for that.",
    );
    expect(formatCaughtError(new Error(""), "Failed")).toBe("Failed");
    expect(formatCaughtError("boom", "Failed")).toBe("Failed");
    expect(formatCaughtError(null, "Failed")).toBe("Failed");
  });
});
