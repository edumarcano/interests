import { describe, expect, it } from "vitest";
import {
  formatCountdownSeconds,
  formatEconomyLabel,
  formatMoney,
  formatSignedMoney,
} from "../src/format";

describe("web formatters", () => {
  it("formats currency values cleanly without decimals when exact thousands", () => {
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(45_000)).toBe("$45k");
    expect(formatMoney(24_500)).toBe("$24.5k");
    expect(formatMoney(-10_000)).toBe("−$10k");
    expect(formatSignedMoney(8_000)).toBe("+$8k");
    expect(formatSignedMoney(-6_000)).toBe("−$6k");
    expect(formatSignedMoney(0)).toBe("$0");
  });

  it("formats countdown seconds and economy labels", () => {
    expect(formatCountdownSeconds(10_500, 10_000)).toBe(1);
    expect(formatCountdownSeconds(9_000, 10_000)).toBe(0);
    expect(formatCountdownSeconds(null, 10_000)).toBe(0);
    expect(formatEconomyLabel("BOOM")).toBe("Boom");
    expect(formatEconomyLabel("STEADY")).toBe("Steady");
    expect(formatEconomyLabel("CRUNCH")).toBe("Crunch");
  });
});
