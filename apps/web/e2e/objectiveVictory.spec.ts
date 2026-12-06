import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import type { MatchPlayerView } from "@interests/shared";
import { expect, type Page, test } from "@playwright/test";
import { startTestServer } from "./support/serverHarness";
import { openTab } from "./support/tabs";

test("four ordinary browser clients produce one explicit Executive Owner winner and recover it after restart", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  // Ordinary play under the M8 career bounds: a verified engine run of this exact plan wins at Q20.
  const seed = "m8-acceptance-executive-owner-3";
  const MAJOR_QUARTERS = [1, 3, 5, 8, 10, 12];
  const EXECUTIVE_QUARTER = 6;
  const FINALE_QUARTER = 20;
  const FUND_BUYS: Readonly<Record<number, string>> = {
    11: "77024.00",
    13: "119288.00",
    14: "71992.00",
    15: "73408.00",
    16: "73852.00",
    17: "74980.00",
    18: "75948.00",
    19: "76844.00",
  };
  const server = await startTestServer({ ordinarySeed: seed });
  const contexts = await Promise.all(
    [320, 390, 768, 1280].map((width) =>
      browser.newContext({ viewport: { width, height: 800 } }),
    ),
  );
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const host = pages[0]!;
  let roomCode = "";
  async function view(page: Page): Promise<MatchPlayerView> {
    const response = await page.request.get(
      `${server.origin}/api/rooms/${roomCode}/match`,
    );
    expect(response.ok()).toBe(true);
    return (await response.json()).match;
  }

  async function buyFund(page: Page, fund: string, dollars: string) {
    await openTab(page, "portfolio");
    await page.getByLabel(`${fund} amount`, { exact: true }).fill(dollars);
    await page
      .getByRole("button", { name: "Preview market trades", exact: true })
      .click();
    await expect(page.getByTestId("market-trade-preview")).toBeVisible();
    await page
      .getByRole("button", {
        name: "Confirm trades and finish spotlight",
        exact: true,
      })
      .click();
  }

  try {
    await host.goto(server.origin);
    await host.fill("#create-nickname", "Morgan");
    await host.click("#create-room-btn");
    await host.click("#dismiss-recovery-code-btn");
    roomCode = (await host
      .getByTestId("room-code-display")
      .textContent())!.trim();
    for (let index = 1; index < pages.length; index++) {
      const page = pages[index]!;
      await page.goto(`${server.origin}/?room=${roomCode}`);
      await page.fill("#join-nickname", `Player ${index + 1}`);
      await page.click("#join-room-btn");
      await page.click("#dismiss-recovery-code-btn");
    }
    await host.getByTestId("start-game-btn").click();
    await host.getByTestId("objective-card-executive-owner").click();
    await host.getByTestId("confirm-objective-btn").click();
    for (const page of pages.slice(1)) {
      await page.locator('[data-testid^="objective-card-"]').first().click();
      await page.getByTestId("confirm-objective-btn").click();
    }
    await expect(host.getByTestId("round-start-view")).toBeVisible();
    const opening = await Promise.all(pages.map(view));
    expect(opening.map((match) => match.self.playerId)).toEqual([
      "player-1",
      "player-2",
      "player-3",
      "player-4",
    ]);
    await host
      .getByLabel("Focus for future opportunities")
      .selectOption("business");
    await host.getByTestId("set-focus-btn").click();
    await expect
      .poll(async () => (await view(host)).self.financialDetails.focus)
      .toBe("business");

    let beforeFinale: MatchPlayerView | undefined;
    for (let quarter = 1; quarter <= FINALE_QUARTER; quarter++) {
      await openTab(host, "turn");
      await expect(host.getByTestId("quarter-heading")).toHaveText(
        `Quarter ${quarter}`,
      );
      await host.getByTestId("begin-round-btn").click();
      await expect
        .poll(async () => (await view(host)).round?.stage)
        .toBe("spotlight");
      for (let turn = 0; turn < 4; turn++) {
        const current = await view(host);
        const index = opening.findIndex(
          (player) =>
            player.self.playerId === current.round?.activeSpotlightPlayerId,
        );
        if (index < 0) throw new Error("Expected a synchronized active seat");
        const page = pages[index]!;
        // Career, market and finale controls live in Portfolio & Actions.
        if (
          index === 0 &&
          (MAJOR_QUARTERS.includes(quarter) ||
            quarter === EXECUTIVE_QUARTER ||
            FUND_BUYS[quarter] ||
            quarter === FINALE_QUARTER)
        )
          await openTab(page, "portfolio");
        if (index === 0 && MAJOR_QUARTERS.includes(quarter)) {
          await page
            .getByRole("button", {
              name: "Accept Major promotion",
              exact: true,
            })
            .click();
        } else if (index === 0 && quarter === EXECUTIVE_QUARTER) {
          await page
            .getByRole("button", {
              name: "Accept Executive ownership position",
              exact: true,
            })
            .click();
        } else if (index === 0 && FUND_BUYS[quarter]) {
          await buyFund(page, "Income / Defensive Fund", FUND_BUYS[quarter]!);
        } else if (index === 0 && quarter === FINALE_QUARTER) {
          beforeFinale = current;
          expect(
            current.self.financialDetails.objectiveEvaluation?.status,
          ).toBe("eligible");
          await expect(
            page.getByRole("button", {
              name: "Accept Executive ownership position",
              exact: true,
            }),
          ).toHaveCount(0);
          const finaleButton = page.getByRole("button", {
            name: /^Attempt Executive Owner finale/,
          });
          await expect(finaleButton).toBeEnabled();
          await finaleButton.click();
        } else {
          await page.getByTestId("pass-spotlight-btn").click();
        }
        await expect
          .poll(async () => (await view(host)).revision)
          .toBe(current.revision + 1);
        if (beforeFinale) break;
        expect((await view(host)).result).toBeNull();
      }
    }
    if (!beforeFinale)
      throw new Error(
        `Expected an ordinary explicit finale in Q${FINALE_QUARTER}`,
      );
    const result = {
      kind: "objective-victory",
      winnerPlayerId: "player-1",
      completedQuarter: FINALE_QUARTER,
    };
    for (const page of pages) {
      await expect(page.getByTestId("final-result-description")).toHaveText(
        `Morgan won in Quarter ${FINALE_QUARTER}.`,
      );
      await expect(page.getByTestId("winning-economic-action")).toHaveText(
        "Accepted an ownership-linked executive position.",
      );
      await expect(page.getByTestId("pause-banner")).toHaveCount(0);
      await expect(page.getByTestId("pass-spotlight-btn")).toHaveCount(0);
      await expect(
        page.getByRole("region", { name: "Your objective progress" }),
      ).toHaveCount(0);
    }
    const terminal = await Promise.all(pages.map(view));
    for (const match of terminal) {
      expect(match.result).toEqual(result);
      expect(match.phase).toBe("finished");
      expect(match.round).toBeNull();
      expect(match.self.lastSettlement?.quarter).toBe(FINALE_QUARTER - 1);
    }
    expect(terminal[0]!.self.cashCents).toBe(
      beforeFinale.self.cashCents - 10_200_000,
    );
    expect(terminal[0]!.self.ownedAssets?.length).toBe(
      (beforeFinale.self.ownedAssets?.length ?? 0) + 1,
    );
    const newCompany = terminal[0]!.self.ownedAssets!.find(
      (asset) =>
        !beforeFinale!.self.ownedAssets?.some((old) => old.id === asset.id),
    );
    expect(newCompany?.enterpriseValueCents).toBe(10_000_000);
    for (const rival of terminal.slice(1)) {
      expect(
        rival.players.find((player) => player.playerId === "player-1")
          ?.publicPosition,
      ).toMatchObject({
        assets: expect.arrayContaining([
          {
            assetId: newCompany?.id,
            kind: "business",
            ownershipPpm: 1_000_000,
            partnerIds: [],
          },
        ]),
        latestAction: { kind: "executive-ownership", quarter: FINALE_QUARTER },
      });
      expect(
        rival.self.ownedAssets?.some((asset) => asset.id === newCompany?.id),
      ).toBeFalsy();
      expect(
        rival.players.every(
          (player) =>
            !Object.hasOwn(player, "selectedObjectiveId") &&
            !Object.hasOwn(player, "financialDetails"),
        ),
      ).toBe(true);
    }
    const width = await host.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(width.scroll).toBeLessThanOrEqual(width.client);
    await test.info().attach("ordinary-winner-320px", {
      body: await host.screenshot({
        path: test.info().outputPath("ordinary-winner-320px.png"),
        fullPage: true,
      }),
      contentType: "image/png",
    });
    await server.restart();
    await Promise.all(pages.map((page) => page.reload()));
    for (const page of pages) {
      await expect(page.getByTestId("finished-match-view")).toBeVisible();
      await expect(page.getByTestId("winning-economic-action")).toBeVisible();
    }
    expect(await Promise.all(pages.map(view))).toEqual(terminal);
    for (const context of contexts.slice(1)) await context.close();
    await host.reload();
    await expect(host.getByTestId("finished-match-view")).toBeVisible();
    await expect(host.getByTestId("pause-banner")).toHaveCount(0);
    expect(await view(host)).toEqual(terminal[0]);

    const stored = JSON.parse(
      execFileSync(
        process.execPath,
        [
          createRequire(import.meta.url).resolve("tsx/cli"),
          "apps/server/test/support/readWinnerAcceptance.ts",
          server.dbPath,
          terminal[0]!.matchId,
        ],
        { encoding: "utf8" },
      ),
    );
    expect(stored).toMatchObject({
      matchStatus: "FINISHED",
      roomStatus: "FINISHED",
      result,
      lastSettledQuarter: FINALE_QUARTER - 1,
      revision: terminal[0]!.revision,
      receipts: [{ outcome: "ACCEPTED", revision: terminal[0]!.revision }],
    });
    expect(stored.events.map((event: { kind: string }) => event.kind)).toEqual([
      "journal-entry",
      "journal-entry",
      "match-result",
    ]);
    expect(stored.events[2].payload).toEqual(result);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.cleanup();
  }
});
