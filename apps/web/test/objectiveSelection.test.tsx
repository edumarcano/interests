// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ObjectiveSelection } from "../src/components/ObjectiveSelection";
import { makeMatch, makeSelf } from "./fixtures/playerMatch";

afterEach(cleanup);

const unlocked = makeMatch({
  phase: "objective-choosing",
  round: null,
  self: makeSelf({ selectedObjectiveId: null, selectedObjective: null }),
});

it("shows both Build and Finale rules inline on each offered objective", () => {
  render(<ObjectiveSelection match={unlocked} onSendCommand={vi.fn()} />);
  const founder = screen.getByTestId("objective-card-founder");
  expect(founder.textContent).toContain("Founder");
  expect(screen.getByTestId("objective-summary-founder").textContent).toBe(
    "Build: Own a company worth at least $1,000,000.",
  );
  expect(
    screen.getByTestId("objective-finale-summary-founder").textContent,
  ).toBe("Finale: Expand your company to close the finale.");
  expect(
    screen.getByTestId("objective-card-property-magnate").textContent,
  ).toContain("Property Magnate");
  expect(
    screen.getByTestId("objective-summary-property-magnate").textContent,
  ).toContain("$2,000,000 of property value");
  expect(
    screen.getByTestId("objective-finale-summary-property-magnate").textContent,
  ).toContain("Buy a property");
});

it("lets the player compare, choose and lock one objective", () => {
  const send = vi.fn().mockResolvedValue({
    ok: true,
    commandId: "c",
    outcome: "ACCEPTED",
    revision: 6,
  });
  render(<ObjectiveSelection match={unlocked} onSendCommand={send} />);
  fireEvent.click(screen.getByTestId("objective-card-property-magnate"));
  fireEvent.click(screen.getByTestId("confirm-objective-btn"));
  expect(send).toHaveBeenCalledWith({
    type: "CHOOSE_OBJECTIVE",
    objectiveId: "property-magnate",
  });
});

it("falls back to a readable title when only ids are available", () => {
  const bare = makeMatch({
    phase: "objective-choosing",
    round: null,
    self: makeSelf({
      offeredObjectives: undefined,
      selectedObjectiveId: null,
      selectedObjective: null,
    }),
  });
  render(<ObjectiveSelection match={bare} onSendCommand={vi.fn()} />);
  expect(screen.getByTestId("objective-card-founder").textContent).toContain(
    "Founder",
  );
  expect(screen.queryByTestId("objective-summary-founder")).toBeNull();
});
