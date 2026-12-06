import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  startTestServer,
  type TestServerHarness,
} from "./support/serverHarness.js";
import { openTab } from "./support/tabs.js";

test.describe("PR24 Disconnect, Recovery Takeover, and Server Restart", () => {
  let server: TestServerHarness;

  test.beforeEach(async () => {
    server = await startTestServer();
  });

  test.afterEach(async () => {
    if (server) {
      await server.cleanup();
    }
  });

  test("disconnect pauses game, reconnect does not auto-resume, host resumes legally", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const contextC = await browser.newContext();
    const contextD = await browser.newContext();

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();
    const pageD = await contextD.newPage();

    const pages = [pageA, pageB, pageC, pageD];

    try {
      // Host creates room
      await pageA.goto(server.origin);
      await pageA.fill("#create-nickname", "Alice");
      await pageA.click("#create-room-btn");
      await expect(pageA.getByTestId("recovery-code-display")).toBeVisible();
      await pageA.click("#dismiss-recovery-code-btn");

      const roomCode = (
        await pageA.getByTestId("room-code-display").textContent()
      )?.trim();

      // Guests join
      for (const { page, nickname } of [
        { page: pageB, nickname: "Bob" },
        { page: pageC, nickname: "Charlie" },
        { page: pageD, nickname: "Dana" },
      ]) {
        await page.goto(`${server.origin}/?room=${roomCode}`);
        await page.fill("#join-nickname", nickname);
        await page.click("#join-room-btn");
        await expect(page.getByTestId("recovery-code-display")).toBeVisible();
        await page.click("#dismiss-recovery-code-btn");
      }

      // Host starts game
      await expect(pageA.getByTestId("start-game-btn")).toBeEnabled();
      await pageA.click("#start-game-btn");

      // Select objectives
      for (const p of pages) {
        await expect(p.getByTestId("objective-selection-view")).toBeVisible();
        await p.locator('[data-testid^="objective-card-"]').first().click();
        await p.click('[data-testid="confirm-objective-btn"]');
      }

      // Verify at ROUND_START
      for (const p of pages) {
        await expect(p.getByTestId("round-start-view")).toBeVisible();
      }

      // Disconnect Player B by closing context
      const cookiesB = await contextB.cookies();
      await contextB.close();

      // Verify remaining players see DISCONNECTED_MEMBER pause banner
      await expect(pageA.getByTestId("pause-banner")).toBeVisible();
      await expect(pageA.getByText(/player has disconnected/i)).toBeVisible();

      // Invariant: gameplay controls are disabled during pause
      await expect(pageA.getByTestId("begin-round-btn")).toBeDisabled();

      // Host cannot resume while player is disconnected
      await expect(pageA.getByTestId("resume-match-btn")).toBeDisabled();

      // Reconnect Player B in a new context using the same session cookies
      const reconnectedContextB = await browser.newContext();
      await reconnectedContextB.addCookies(cookiesB);
      const reconnectedPageB = await reconnectedContextB.newPage();
      await reconnectedPageB.goto(`${server.origin}/?room=${roomCode}`);

      // Wait for Player B to reconnect and sync
      await expect(
        reconnectedPageB.getByTestId("round-start-view"),
      ).toBeVisible();

      // Invariant: reconnect alone does NOT auto-resume
      await expect(pageA.getByTestId("pause-banner")).toBeVisible();

      // Host resume button becomes available once all 4 are synchronized
      await expect(pageA.getByTestId("resume-match-btn")).toBeVisible();
      await pageA.click('[data-testid="resume-match-btn"]');

      // Pause banner disappears across all clients
      await expect(pageA.getByTestId("pause-banner")).toHaveCount(0);
      await expect(reconnectedPageB.getByTestId("pause-banner")).toHaveCount(0);

      // Verify all 4 clients converge cleanly and can act after host resumes
      await expect(pageA.getByTestId("begin-round-btn")).toBeEnabled();
      await pageA.click('[data-testid="begin-round-btn"]');

      for (const p of [pageA, reconnectedPageB, pageC, pageD]) {
        await expect(p.getByTestId("spotlight-view")).toBeVisible();
      }

      // The player holding the active spotlight can legally pass
      let passed = false;
      for (const p of [pageA, reconnectedPageB, pageC, pageD]) {
        const passBtn = p.getByTestId("pass-spotlight-btn");
        if ((await passBtn.count()) > 0) {
          await expect(passBtn).toBeEnabled();
          await passBtn.click();
          await expect(passBtn).toHaveCount(0);
          passed = true;
          break;
        }
      }
      expect(passed).toBe(true);

      await reconnectedContextB.close();
    } finally {
      await contextA.close();
      await contextC.close();
      await contextD.close();
    }
  });

  test("recovery code allows fresh browser context to reclaim seat in post-objective Q1 state and revokes previous controller", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const contextC = await browser.newContext();
    const contextD = await browser.newContext();

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();
    const pageD = await contextD.newPage();

    try {
      await pageA.goto(server.origin);
      await pageA.fill("#create-nickname", "Alice");
      await pageA.click("#create-room-btn");
      await pageA.click("#dismiss-recovery-code-btn");
      const roomCode = (
        await pageA.getByTestId("room-code-display").textContent()
      )?.trim();

      // Join B, C, D and capture C's recovery code
      let charlieRecoveryCode = "";
      for (const { page, nickname } of [
        { page: pageB, nickname: "Bob" },
        { page: pageC, nickname: "Charlie" },
        { page: pageD, nickname: "Dana" },
      ]) {
        await page.goto(`${server.origin}/?room=${roomCode}`);
        await page.fill("#join-nickname", nickname);
        await page.click("#join-room-btn");
        if (nickname === "Charlie") {
          charlieRecoveryCode =
            (
              await page.getByTestId("recovery-code-display").textContent()
            )?.trim() ?? "";
        }
        await page.click("#dismiss-recovery-code-btn");
      }

      expect(charlieRecoveryCode.length).toBeGreaterThan(0);

      // Start game
      await expect(pageA.getByTestId("start-game-btn")).toBeEnabled();
      await pageA.click("#start-game-btn");

      // Select objectives for all players and record each player's choice
      const selectedObjectiveByNickname: Record<string, string> = {};
      const selectedObjectiveNameByNickname: Record<string, string> = {};
      for (const { page, nickname } of [
        { page: pageA, nickname: "Alice" },
        { page: pageB, nickname: "Bob" },
        { page: pageC, nickname: "Charlie" },
        { page: pageD, nickname: "Dana" },
      ]) {
        await expect(
          page.getByTestId("objective-selection-view"),
        ).toBeVisible();
        const firstObj = page
          .locator('[data-testid^="objective-card-"]')
          .first();
        const testId = await firstObj.getAttribute("data-testid");
        const objId = testId?.replace("objective-card-", "") ?? "";
        expect(objId.length).toBeGreaterThan(0);
        selectedObjectiveByNickname[nickname] = objId;
        // The first <div> in the card is the player-visible objective name.
        const objName = (
          await firstObj.locator("div").first().textContent()
        )?.trim();
        expect(objName?.length).toBeGreaterThan(0);
        selectedObjectiveNameByNickname[nickname] = objName!;

        await firstObj.click();
        await page.click('[data-testid="confirm-objective-btn"]');
      }

      const charlieSelectedObjectiveId =
        selectedObjectiveByNickname["Charlie"]!;
      expect(charlieSelectedObjectiveId.length).toBeGreaterThan(0);
      const charlieSelectedObjectiveName =
        selectedObjectiveNameByNickname["Charlie"]!;

      // All 4 clients reach Quarter 1 ROUND_START
      for (const p of [pageA, pageB, pageC, pageD]) {
        await expect(p.getByTestId("round-start-view")).toBeVisible();
        await expect(p.getByTestId("quarter-heading")).toHaveText("Quarter 1");
      }

      // Record Charlie's private opportunity (Turn & Deals tab), then her
      // profile and starting cash (Receipt & Finances tab) from old pageC
      const charlieOpportunity = (
        await pageC.getByTestId("recurring-opportunity-panel").textContent()
      )?.trim();
      expect(charlieOpportunity).toBeTruthy();

      await openTab(pageC, "finances");
      const charlieProfile = (
        await pageC.getByTestId("self-profile-id").textContent()
      )?.trim();
      const charlieCash = (
        await pageC.getByTestId("self-available-cash").textContent()
      )?.trim();
      expect(charlieProfile).toBeTruthy();
      expect(charlieCash).toBeTruthy();

      // Open a fresh 5th BrowserContext with NO cookies
      const contextCharlieNew = await browser.newContext();
      const pageCharlieNew = await contextCharlieNew.newPage();

      await pageCharlieNew.goto(server.origin);
      await pageCharlieNew.click("#tab-recover");
      await pageCharlieNew.fill("#recover-room-code", roomCode!);
      await pageCharlieNew.fill("#recover-code", charlieRecoveryCode);
      await pageCharlieNew.click("#recover-room-btn");

      // Verify the new context enters directly into Q1 ROUND_START
      await expect(
        pageCharlieNew.getByTestId("round-start-view"),
      ).toBeVisible();
      await expect(pageCharlieNew.getByTestId("quarter-heading")).toHaveText(
        "Quarter 1",
      );

      // The recovered Turn & Deals tab shows the same private opportunity card
      await expect(
        pageCharlieNew.getByTestId("recurring-opportunity-panel"),
      ).toHaveText(charlieOpportunity!);

      // Verify recovered context receives the same private profile, cash, and selected objective
      await openTab(pageCharlieNew, "finances");
      await expect(pageCharlieNew.getByTestId("self-profile-id")).toHaveText(
        charlieProfile!,
      );
      await expect(
        pageCharlieNew.getByTestId("self-available-cash"),
      ).toHaveText(charlieCash!);
      await expect(
        pageCharlieNew.getByTestId("self-selected-objective"),
      ).toHaveText(`Objective: ${charlieSelectedObjectiveName}`);
      // The player sees the objective's name, not its raw id slug.
      expect(
        await pageCharlieNew
          .getByTestId("self-selected-objective")
          .textContent(),
      ).not.toContain(charlieSelectedObjectiveId);

      // Verify room has exactly four seats in spotlight order (Table tab)
      await openTab(pageCharlieNew, "table");
      await expect(pageCharlieNew.getByTestId("seat-1")).toBeVisible();
      await expect(pageCharlieNew.getByTestId("seat-2")).toBeVisible();
      await expect(pageCharlieNew.getByTestId("seat-3")).toBeVisible();
      await expect(pageCharlieNew.getByTestId("seat-4")).toBeVisible();
      await expect(pageCharlieNew.getByTestId("seat-5")).toHaveCount(0);

      // Verify Charlie is identified as self in turn order
      await expect(
        pageCharlieNew.locator(".seat-card", { hasText: "(You)" }),
      ).toContainText("Charlie");

      // Invariant: Privacy preserved — no other player's secret objectives or private details leaked
      const pageCharlieContent = await pageCharlieNew.content();
      expect(pageCharlieContent).not.toContain("Alice's Objective");
      expect(pageCharlieContent).not.toContain("Bob's Objective");
      expect(pageCharlieContent).not.toContain("Dana's Objective");

      // Assert that other players' concrete selected objective IDs do not appear in Charlie's
      // private objective DOM or authoritative HTTP match view (avoiding English prose false positives
      // such as "independent seller" inside recurring opportunity summaries).
      await openTab(pageCharlieNew, "finances");
      const charlieSelfObjText =
        (await pageCharlieNew
          .getByTestId("self-selected-objective")
          .textContent()) ?? "";
      const charlieMatchPayload = await pageCharlieNew.evaluate(
        async (code) => {
          const res = await fetch(`/api/rooms/${code}/match`);
          return await res.text();
        },
        roomCode,
      );
      for (const [otherNick, otherObjId] of Object.entries(
        selectedObjectiveByNickname,
      )) {
        if (otherNick !== "Charlie") {
          expect(charlieSelfObjText).not.toContain(otherObjId);
          expect(charlieMatchPayload).not.toContain(JSON.stringify(otherObjId));
        }
      }

      // Rival objective names must not appear in the places Charlie's own
      // objective and finances are rendered either.
      const financeText = await pageCharlieNew
        .getByTestId("self-finance-summary")
        .innerText();
      await openTab(pageCharlieNew, "objective");
      const charlieObjectiveText = [
        financeText,
        await pageCharlieNew.locator("#private-finances").innerText(),
      ].join("\n");
      for (const [otherNick, otherObjName] of Object.entries(
        selectedObjectiveNameByNickname,
      )) {
        if (
          otherNick !== "Charlie" &&
          otherObjName !== charlieSelectedObjectiveName
        ) {
          expect(charlieObjectiveText).not.toContain(otherObjName);
        }
      }

      // Verify old Page C receives replaced event / session replaced screen
      await expect(pageC.getByTestId("session-replaced-screen")).toBeVisible();

      // Old Page C cannot act (no gameplay buttons are available)
      await expect(pageC.getByTestId("round-start-view")).toHaveCount(0);
      await expect(pageC.getByTestId("begin-round-btn")).toHaveCount(0);
      await expect(pageC.getByTestId("pass-spotlight-btn")).toHaveCount(0);

      await contextCharlieNew.close();
    } finally {
      await contextA.close();
      await contextB.close();
      await contextC.close();
      await contextD.close();
    }
  });

  test("server restart during an active Q1 spotlight restores the same round and resumes the pass", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const contexts = await Promise.all(
      [0, 1, 2, 3].map(() => browser.newContext()),
    );
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const host = pages[0]!;
    try {
      await host.goto(server.origin);
      await host.fill("#create-nickname", "Alice");
      await host.click("#create-room-btn");
      await host.click("#dismiss-recovery-code-btn");
      const roomCode = (
        await host.getByTestId("room-code-display").textContent()
      )?.trim();
      for (const [index, page] of pages.slice(1).entries()) {
        await page.goto(`${server.origin}/?room=${roomCode}`);
        await page.fill("#join-nickname", `Seat ${index + 2}`);
        await page.click("#join-room-btn");
        await page.click("#dismiss-recovery-code-btn");
      }
      await expect(host.getByTestId("start-game-btn")).toBeEnabled();
      await host.click("#start-game-btn");
      for (const page of pages) {
        await page.locator('[data-testid^="objective-card-"]').first().click();
        await page.getByTestId("confirm-objective-btn").click();
      }
      await host.getByTestId("begin-round-btn").click();
      for (const page of pages)
        await expect(page.getByTestId("spotlight-view")).toBeVisible();
      const before = await host.evaluate(async (code) => {
        const match = (await (await fetch(`/api/rooms/${code}/match`)).json())
          .match;
        return {
          revision: match.revision as number,
          quarter: match.currentQuarter as number,
          stage: match.round.stage as string,
          active: match.round.activeSpotlightPlayerId as string,
        };
      }, roomCode);
      expect(before).toMatchObject({ quarter: 1, stage: "spotlight" });
      await server.restart();
      for (const page of pages) await page.reload();
      for (const page of pages) {
        await expect(page.getByTestId("pause-banner")).toBeVisible();
        await expect(
          page.getByText(/server recently restarted/i),
        ).toBeVisible();
      }
      const paused = await host.evaluate(async (code) => {
        const match = (await (await fetch(`/api/rooms/${code}/match`)).json())
          .match;
        return {
          revision: match.revision as number,
          quarter: match.currentQuarter as number,
          stage: match.round.stage as string,
          active: match.round.activeSpotlightPlayerId as string,
        };
      }, roomCode);
      expect(paused).toEqual(before);
      await expect(host.getByTestId("resume-match-btn")).toBeVisible();
      await host.click('[data-testid="resume-match-btn"]');
      await expect(host.getByTestId("pause-banner")).toHaveCount(0);
      let passed = false;
      for (const page of pages) {
        const pass = page.getByTestId("pass-spotlight-btn");
        if ((await pass.count()) > 0) {
          await pass.click();
          await expect(pass).toHaveCount(0);
          passed = true;
          break;
        }
      }
      expect(passed).toBe(true);
      await expect
        .poll(async () =>
          host.evaluate(async (code) => {
            const match = (
              await (await fetch(`/api/rooms/${code}/match`)).json()
            ).match;
            return match.revision as number;
          }, roomCode),
        )
        .toBe(before.revision + 1);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
});
