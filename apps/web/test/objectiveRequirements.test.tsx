// @vitest-environment happy-dom

import type { ObjectiveEvaluationView } from "@interests/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ObjectiveRequirements } from "../src/components/ObjectiveRequirements";
import { formatObjectiveValue, objectiveFillPercent } from "../src/format";
import { makeSelf } from "./fixtures/playerMatch";

afterEach(cleanup);

type Check = ObjectiveEvaluationView["checks"][number];

function selfWith(checks: readonly Check[]) {
  const base = makeSelf();
  return makeSelf({
    financialDetails: {
      ...base.financialDetails,
      objectiveEvaluation: {
        objectiveId: "founder",
        status: "ineligible",
        checks,
      },
      objectiveRequirements: [
        {
          objectiveId: "founder",
          instructionsVersion: "1",
          instructions: ["Build a company, then expand it."],
          summary: "Own a company worth $1,000,000.",
          finaleSummary: "Expand the company for the win.",
          targets: { enterpriseValueCents: 100_000_000 },
        },
      ],
    },
  });
}

const checks: readonly Check[] = [
  {
    id: "cash",
    label: "Cash on hand",
    unit: "cents",
    met: false,
    actual: 250_000,
    target: 1_000_000,
    comparison: "minimum",
  },
  {
    id: "leverage",
    label: "Leverage ceiling",
    unit: "bps",
    met: true,
    actual: 2_500,
    target: 5_000,
    comparison: "maximum",
  },
  {
    id: "assets",
    label: "Owned assets",
    unit: "count",
    met: false,
    actual: 1,
    target: 3,
    comparison: "minimum",
  },
  {
    id: "independence",
    label: "Independence confirmed",
    unit: "boolean",
    met: false,
    actual: 0,
    target: 1,
    comparison: "required",
  },
];

it("renders Current / Target for cents, bps, count and boolean checks", () => {
  render(<ObjectiveRequirements self={selfWith(checks)} />);
  const text = (id: string, part: string) =>
    screen.getByTestId(`objective-${part}-${id}`).textContent;
  expect(text("cash", "current")).toBe("$2,500");
  expect(text("cash", "target")).toBe("$10,000");
  expect(text("cash", "percent")).toBe("25%");
  expect(text("leverage", "current")).toBe("25%");
  expect(text("leverage", "target")).toBe("50%");
  expect(screen.getByTestId("objective-check-leverage").textContent).toContain(
    "Target (max)",
  );
  expect(text("assets", "current")).toBe("1");
  expect(text("assets", "target")).toBe("3");
  expect(text("independence", "current")).toBe("Needed");
  expect(text("independence", "target")).toBe("Met");
});

it("sizes bars from the server values and clamps them to 0-100%", () => {
  render(
    <ObjectiveRequirements
      self={selfWith([
        { ...checks[0]!, id: "over", actual: 9_000_000, target: 1_000_000 },
        { ...checks[0]!, id: "negative", actual: -500, target: 1_000_000 },
      ])}
    />,
  );
  expect(screen.getByTestId("objective-fill-over").style.width).toBe("100%");
  expect(screen.getByTestId("objective-fill-negative").style.width).toBe("0%");
});

it("shows an em dash instead of NaN or Infinity when the target is zero", () => {
  render(
    <ObjectiveRequirements
      self={selfWith([
        { ...checks[0]!, id: "zero", actual: 0, target: 0 },
        { ...checks[0]!, id: "zero-nonzero", actual: 500, target: 0 },
      ])}
    />,
  );
  expect(screen.getByTestId("objective-percent-zero").textContent).toBe(
    "\u2014",
  );
  expect(screen.getByTestId("objective-percent-zero-nonzero").textContent).toBe(
    "\u2014",
  );
  expect(screen.getByTestId("objective-fill-zero").style.width).toBe("0%");
  expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
});

it("separates Build and Finale text above the collapsed full rules", () => {
  render(<ObjectiveRequirements self={selfWith(checks)} />);
  expect(screen.getByTestId("objective-build-summary").textContent).toBe(
    "Build: Own a company worth $1,000,000.",
  );
  expect(screen.getByTestId("objective-finale-summary").textContent).toBe(
    "Finale: Expand the company for the win.",
  );
  const brief = screen.getByTestId("objective-brief");
  const details = document.querySelector("details");
  expect(details).toBeTruthy();
  expect(
    brief.compareDocumentPosition(details as Node) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(details?.open).toBe(false);
});

it("exposes the pure formatting helpers used by the bars", () => {
  expect(formatObjectiveValue("cents", 100_000_000)).toBe("$1,000,000");
  expect(formatObjectiveValue("bps", 1_250)).toBe("12.5%");
  expect(formatObjectiveValue("count", 12_000)).toBe("12,000");
  expect(formatObjectiveValue("boolean", 1)).toBe("Met");
  expect(objectiveFillPercent(1, 3)).toBe(33);
  expect(objectiveFillPercent(1, 0)).toBeNull();
  expect(objectiveFillPercent(Number.NaN, 5)).toBeNull();
});
