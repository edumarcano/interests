// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  ConsentActionBar,
  canOfferDealFinale,
} from "../src/components/ConsentActionBar";
import { makeSelf } from "./fixtures/playerMatch";

afterEach(cleanup);

const labels = {
  confirm: "Confirm deal",
  withdraw: "Withdraw deal",
  close: "Close deal",
  cancel: "Cancel deal",
};

function bar(props: Partial<ComponentProps<typeof ConsentActionBar>> = {}) {
  const handlers = {
    onConfirm: vi.fn(),
    onWithdraw: vi.fn(),
    onClose: vi.fn(),
    onCancel: vi.fn(),
  };
  render(
    <ConsentActionBar
      confirmed={false}
      isInitiator={false}
      disabled={false}
      canClose={false}
      labels={labels}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

it("lets a counterparty confirm and then withdraw, with no close or cancel", () => {
  const handlers = bar();
  expect(screen.queryByRole("button", { name: "Close deal" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel deal" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirm deal" }));
  expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
  cleanup();
  const again = bar({ confirmed: true });
  fireEvent.click(screen.getByRole("button", { name: "Withdraw deal" }));
  expect(again.onWithdraw).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("consent-initiator-hint")).toBeNull();
});

it("shows an automatically confirmed initiator the withdraw, close and cancel controls", () => {
  const handlers = bar({ isInitiator: true, confirmed: true, canClose: true });
  expect(screen.getByTestId("consent-initiator-hint").textContent).toContain(
    "already recorded",
  );
  expect(screen.queryByRole("button", { name: "Confirm deal" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close deal" }));
  expect(handlers.onClose).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Cancel deal" }));
  expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Withdraw deal" }));
  expect(handlers.onWithdraw).toHaveBeenCalledTimes(1);
});

it("gates close until every participant has confirmed and when disabled", () => {
  bar({ isInitiator: true, confirmed: true, canClose: false });
  expect(
    (screen.getByRole("button", { name: "Close deal" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  cleanup();
  bar({ isInitiator: true, confirmed: true, canClose: true, disabled: true });
  for (const name of ["Close deal", "Cancel deal", "Withdraw deal"]) {
    expect(
      (screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
    ).toBe(true);
  }
});

it("blocks confirming unaffordable terms but never blocks withdrawing", () => {
  bar({ canConfirm: false });
  expect(
    (screen.getByRole("button", { name: "Confirm deal" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  cleanup();
  bar({ canConfirm: false, confirmed: true });
  expect(
    (screen.getByRole("button", { name: "Withdraw deal" }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});

it("offers Close as Finale only to an initiator when a finale handler is supplied", () => {
  bar({ isInitiator: true, confirmed: true, canClose: true });
  expect(screen.queryByRole("button", { name: "Close as Finale" })).toBeNull();
  cleanup();
  const onCloseAsFinale = vi.fn();
  bar({
    isInitiator: true,
    confirmed: true,
    canClose: true,
    onCloseAsFinale,
  });
  fireEvent.click(screen.getByRole("button", { name: "Close as Finale" }));
  expect(onCloseAsFinale).toHaveBeenCalledTimes(1);
  cleanup();
  bar({ isInitiator: false, onCloseAsFinale });
  expect(screen.queryByRole("button", { name: "Close as Finale" })).toBeNull();
});

it("renders initiator-only extras such as revising terms", () => {
  bar({
    isInitiator: true,
    confirmed: true,
    children: <button type="button">Revise terms</button>,
  });
  expect(screen.getByRole("button", { name: "Revise terms" })).toBeTruthy();
});

it("offers a finale only for the viewer's own eligible, supported objective", () => {
  const eligible = makeSelf({
    selectedObjectiveId: "founder",
    financialDetails: {
      ...makeSelf().financialDetails,
      objectiveEvaluation: {
        objectiveId: "founder",
        status: "eligible",
        checks: [],
      },
    },
  });
  expect(canOfferDealFinale(eligible, ["founder"])).toBe(true);
  expect(canOfferDealFinale(eligible, ["deal-maker"])).toBe(false);
  expect(canOfferDealFinale(makeSelf(), ["founder"])).toBe(false);
});
