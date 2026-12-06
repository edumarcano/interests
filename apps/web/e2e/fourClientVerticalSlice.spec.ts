import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  startTestServer,
  type TestServerHarness,
} from "./support/serverHarness.js";
import { openTab } from "./support/tabs.js";

test.describe("Standard V1 four-client quarter", () => {
  let server: TestServerHarness;

  test.beforeAll(async () => {
    server = await startTestServer();
  });

  test.afterAll(async () => {
    if (server) await server.cleanup();
  });

  test("four clients reach Q2 after one market action and a full spotlight pass", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    test.setTimeout(120_000);
    const contexts = await Promise.all(
      [1280, 390, 390, 320].map((width) =>
        browser.newContext({ viewport: { width, height: 800 } }),
      ),
    );
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const host = pages[0]!;
    const nicknames = ["Alice", "Bob", "Charlie", "Dana"];
    try {
      await host.goto(server.origin);
      await host.fill("#create-nickname", nicknames[0]!);
      await host.click("#create-room-btn");
      await expect(host.getByTestId("recovery-code-display")).toBeVisible();
      const hostRecovery =
        (
          await host.getByTestId("recovery-code-display").textContent()
        )?.trim() ?? "";
      expect(hostRecovery.length).toBeGreaterThan(0);
      await host.click("#dismiss-recovery-code-btn");
      const roomCode = (
        await host.getByTestId("room-code-display").textContent()
      )?.trim();
      expect(roomCode).toBeTruthy();
      await expect(host.getByTestId("lobby-share-block")).toBeVisible();
      const joinUrl = await host.getByTestId("join-url-input").inputValue();
      expect(joinUrl).toContain(`?room=${roomCode}`);
      expect(joinUrl).not.toContain(hostRecovery);
      expect(joinUrl).not.toContain("session");

      for (let index = 1; index < 4; index++) {
        const page = pages[index]!;
        await page.goto(`${server.origin}/?room=${roomCode}`);
        await expect(page.locator("#join-room-code")).toHaveValue(roomCode!);
        await page.fill("#join-nickname", nicknames[index]!);
        await page.click("#join-room-btn");
        await expect(page.getByTestId("recovery-code-display")).toBeVisible();
        await page.click("#dismiss-recovery-code-btn");
      }

      await expect(host.getByTestId("start-game-btn")).toBeEnabled();
      await host.click("#start-game-btn");
      for (const page of pages) {
        await expect(
          page.getByTestId("objective-selection-view"),
        ).toBeVisible();
        await page.locator('[data-testid^="objective-card-"]').first().click();
        await page.getByTestId("confirm-objective-btn").click();
      }
      for (const page of pages) {
        await expect(page.getByTestId("round-start-view")).toBeVisible();
        await expect(
          page.getByTestId("recurring-opportunity-panel"),
        ).toBeVisible();
      }

      const read = (page: Page) =>
        page.evaluate(async (code) => {
          const match = (await (await fetch(`/api/rooms/${code}/match`)).json())
            .match;
          return {
            revision: match.revision as number,
            quarter: match.currentQuarter as number,
            stage: match.round?.stage as string,
            focus: match.self.financialDetails.focus as string,
          };
        }, roomCode);

      await host
        .getByLabel("Focus for future opportunities")
        .selectOption("business");
      await host.getByTestId("set-focus-btn").click();
      await expect.poll(async () => (await read(host)).focus).toBe("business");

      await host.getByTestId("begin-round-btn").click();
      for (const page of pages)
        await expect(page.getByTestId("spotlight-view")).toBeVisible();

      const opening = await read(host);
      expect(opening).toMatchObject({ quarter: 1, stage: "spotlight" });

      let buyer: Page | undefined;
      for (let step = 0; step < 4; step++) {
        let active: Page | undefined;
        await expect
          .poll(async () => {
            const counts = await Promise.all(
              pages.map((page) =>
                page.getByTestId("pass-spotlight-btn").count(),
              ),
            );
            active = pages.find((_, index) => counts[index] === 1);
            return active !== undefined;
          })
          .toBe(true);
        if (!active) throw new Error("Missing spotlight");
        if (step === 0) {
          buyer = active;
          await openTab(active, "portfolio");
          await active
            .getByLabel("Growth Fund amount", { exact: true })
            .fill("100");
          await active
            .getByRole("button", { name: "Preview market trades" })
            .click();
          await expect(
            active.getByTestId("market-trade-preview"),
          ).toBeVisible();
          if (active === pages[3]) {
            const widths = await active.evaluate(() => ({
              client: document.documentElement.clientWidth,
              scroll: document.documentElement.scrollWidth,
            }));
            expect(widths.scroll).toBeLessThanOrEqual(widths.client);
          }
          await active
            .getByRole("button", {
              name: "Confirm trades and finish spotlight",
            })
            .click();
          await expect
            .poll(async () => (await read(active!)).revision)
            .toBe(opening.revision + step + 1);
          await expect(active.getByTestId("pass-spotlight-btn")).toHaveCount(0);
        } else {
          if (active === pages[3]) {
            const widths = await active.evaluate(() => ({
              client: document.documentElement.clientWidth,
              scroll: document.documentElement.scrollWidth,
            }));
            expect(widths.scroll).toBeLessThanOrEqual(widths.client);
          }
          const pass = active.getByTestId("pass-spotlight-btn");
          await pass.click();
          await expect
            .poll(async () => (await read(active!)).revision)
            .toBe(opening.revision + step + 1);
          await expect(pass).toHaveCount(0);
        }
      }

      await openTab(host, "turn");
      await expect(host.getByTestId("round-start-view")).toBeVisible();
      const settled = await read(host);
      expect(settled.quarter).toBe(2);
      expect(settled.stage).toBe("round-start");
      expect(settled.revision).toBeGreaterThan(opening.revision);
      const own = await buyer!.evaluate(async (code) => {
        const match = (await (await fetch(`/api/rooms/${code}/match`)).json())
          .match;
        return match.self.financialDetails.publicMarkets.find(
          (fund: { id: string }) => fund.id === "growth-fund",
        );
      }, roomCode);
      expect(own.valueCents).toBeGreaterThan(0);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
});
