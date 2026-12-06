import { expect, type Page } from "@playwright/test";

export type PlayerTab =
  | "turn"
  | "finances"
  | "portfolio"
  | "objective"
  | "table";

/**
 * Selects a player-view tab (Turn & Deals, Receipt & Finances, Portfolio &
 * Actions, Objective, Table) and waits until it is the active one. Pinned
 * deal panels, the sticky header and Pass Spotlight are visible on every tab.
 */
export async function openTab(page: Page, tab: PlayerTab) {
  const button = page.getByTestId(`player-tab-${tab}`);
  await button.click();
  await expect(button).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(`player-panel-${tab}`)).toBeVisible();
}
