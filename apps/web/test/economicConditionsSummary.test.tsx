// @vitest-environment happy-dom

import type { MatchEconomicConditionsView } from "@interests/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { EconomicConditionsSummary } from "../src/components/EconomicConditionsSummary";

afterEach(cleanup);

const base: MatchEconomicConditionsView = {
  baseRateBps: 450,
  annualInflationBps: 300,
  creditEnvironment: "normal",
  baseRateChangeBps: 0,
  economicActivity: "steady",
  lastMarketReturnsBps: null,
};

it("shows base rate, inflation, credit and activity without a delta or returns before Q1 settles", () => {
  render(<EconomicConditionsSummary conditions={base} />);
  const text = screen.getByTestId("economic-conditions").textContent ?? "";
  expect(screen.getByTestId("economic-base-rate").textContent).toBe("4.50%");
  expect(text).toContain("Annual inflation");
  expect(text).toContain("3.00%");
  expect(text).toContain("Credit environment");
  expect(text).toContain("Normal");
  expect(screen.getByTestId("economic-activity").textContent).toBe("Steady");
  expect(screen.queryByTestId("economic-market-returns")).toBeNull();
});

it("shows the exact base-rate change when non-zero, signed both ways", () => {
  const { rerender } = render(
    <EconomicConditionsSummary
      conditions={{ ...base, baseRateChangeBps: 25 }}
    />,
  );
  expect(screen.getByTestId("economic-base-rate").textContent).toBe(
    "4.50% (+0.25%)",
  );
  rerender(
    <EconomicConditionsSummary
      conditions={{ ...base, baseRateChangeBps: -50 }}
    />,
  );
  expect(screen.getByTestId("economic-base-rate").textContent).toBe(
    "4.50% (-0.50%)",
  );
});

it.each([
  ["strong", "Strong"],
  ["steady", "Steady"],
  ["soft", "Soft"],
  ["weak", "Weak"],
] as const)("labels %s activity as %s", (activity, label) => {
  render(
    <EconomicConditionsSummary
      conditions={{ ...base, economicActivity: activity }}
    />,
  );
  expect(screen.getByTestId("economic-activity").textContent).toBe(label);
});

it("lists last quarter's fund returns once a quarter has settled", () => {
  render(
    <EconomicConditionsSummary
      conditions={{
        ...base,
        lastMarketReturnsBps: {
          "broad-market-fund": 250,
          "growth-fund": -400,
          "income-defensive-fund": 75,
        },
      }}
    />,
  );
  const returns = screen.getByTestId("economic-market-returns").textContent;
  expect(returns).toContain("Broad +2.50%");
  expect(returns).toContain("Growth -4.00%");
  expect(returns).toContain("Income +0.75%");
});

it("never renders the hidden regime, even if a view carried one", () => {
  render(
    <EconomicConditionsSummary
      conditions={
        {
          ...base,
          currentRegime: "recession",
          regimeUsed: "boom",
        } as MatchEconomicConditionsView
      }
    />,
  );
  const text = screen.getByTestId("economic-conditions").textContent ?? "";
  expect(text).not.toMatch(/regime|recession|boom/i);
});

it("renders nothing without conditions", () => {
  render(<EconomicConditionsSummary />);
  expect(screen.queryByTestId("economic-conditions")).toBeNull();
});
