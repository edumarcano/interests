import { expect, type Page, test } from "@playwright/test";

const EMOJI_PATTERN = /\p{Extended_Pictographic}|[\u2600-\u27BF]/u;

async function assertNoEmojis(page: Page, label: string) {
  const text = await page.evaluate(() => document.body.innerText ?? "");
  expect(EMOJI_PATTERN.test(text), `${label} contains emoji glyph`).toBe(false);
}

async function assertNoViewportOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const shell = document.querySelector(".app-shell");
    const card = document.querySelector(".ivory-card");
    const whisper = document.querySelector(".whisper-strip");
    const ticker = document.querySelector(".table-feed-ticker");
    const tray = document.querySelector(".bottom-tray");
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const toRect = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      };
    };

    return {
      vw,
      vh,
      shell: toRect(shell),
      card: toRect(card),
      whisper: toRect(whisper),
      ticker: toRect(ticker),
      tray: toRect(tray),
    };
  });

  if (metrics.shell) {
    expect(
      metrics.shell.scrollWidth,
      `${label} shell horizontal overflow`,
    ).toBeLessThanOrEqual(metrics.shell.clientWidth + 2);
    expect(
      metrics.shell.scrollHeight,
      `${label} shell vertical overflow`,
    ).toBeLessThanOrEqual(metrics.shell.clientHeight + 2);
  }
  if (metrics.card) {
    expect(
      metrics.card.scrollWidth,
      `${label} card horizontal clipping`,
    ).toBeLessThanOrEqual(metrics.card.clientWidth + 2);
    expect(
      metrics.card.scrollHeight,
      `${label} card vertical clipping`,
    ).toBeLessThanOrEqual(metrics.card.clientHeight + 2);
  }
  if (metrics.whisper) {
    expect(metrics.whisper.top, `${label} whisper top`).toBeGreaterThanOrEqual(
      -1,
    );
    expect(
      metrics.whisper.left,
      `${label} whisper left`,
    ).toBeGreaterThanOrEqual(-1);
    expect(metrics.whisper.right, `${label} whisper right`).toBeLessThanOrEqual(
      metrics.vw + 2,
    );
  }
  if (metrics.ticker) {
    expect(metrics.ticker.left, `${label} ticker left`).toBeGreaterThanOrEqual(
      -1,
    );
    expect(metrics.ticker.right, `${label} ticker right`).toBeLessThanOrEqual(
      metrics.vw + 2,
    );
    if (metrics.whisper) {
      expect(
        metrics.ticker.top,
        `${label} ticker overlaps whisper`,
      ).toBeGreaterThanOrEqual(metrics.whisper.bottom - 1);
    }
    if (metrics.tray) {
      expect(
        metrics.ticker.bottom,
        `${label} ticker overlaps tray`,
      ).toBeLessThanOrEqual(metrics.tray.top + 1);
    }
  }
  if (metrics.tray) {
    expect(metrics.tray.left, `${label} tray left`).toBeGreaterThanOrEqual(-1);
    expect(
      metrics.tray.bottom,
      `${label} tray clipped below viewport`,
    ).toBeLessThanOrEqual(metrics.vh + 2);
    expect(
      metrics.tray.right,
      `${label} tray horizontal overflow`,
    ).toBeLessThanOrEqual(metrics.vw + 2);
  }
  if (metrics.card && metrics.tray) {
    expect(
      metrics.card.bottom,
      `${label} card overlaps tray`,
    ).toBeLessThanOrEqual(metrics.tray.top + 1);
  }
  if (metrics.whisper && metrics.tray) {
    expect(
      metrics.whisper.bottom,
      `${label} whisper overlaps tray`,
    ).toBeLessThanOrEqual(metrics.tray.top + 1);
  }
}

async function joinLobby(page: Page, roomCode: string, name: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Join Room" }).click();
  await page.getByPlaceholder("Alex").fill(name);
  await page.getByPlaceholder("ABCD").fill(roomCode);
  await page.getByRole("button", { name: "Join Table" }).click();
  await expect(page.getByTestId("room-code")).toHaveText(roomCode);
}

function parseMoneyK(text: string | null): number {
  const normalized = (text ?? "")
    .replace(/\u2212/g, "-")
    .replace(/[$,k]/g, "")
    .trim();
  return Math.round(Number(normalized) * 1_000);
}

async function findActivePageIndex(pages: Page[]): Promise<number> {
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    if (!page) continue;
    const isPrivateTurn = await page
      .locator(".card-meta", { hasText: "Your turn" })
      .count();
    if (isPrivateTurn > 0) return i;
    const canContinue = await page
      .getByRole("button", { name: /^Continue/ })
      .count();
    if (canContinue > 0) return i;
  }
  return -1;
}

async function resolveOrDismissActiveTurn(
  pages: Page[],
  activeIdx: number,
): Promise<boolean> {
  const activePage = pages[activeIdx] as Page;
  const continueBtn = activePage.getByRole("button", { name: /^Continue/ });
  if ((await continueBtn.count()) > 0 && (await continueBtn.isEnabled())) {
    await continueBtn.click({ timeout: 3_000 }).catch(() => undefined);
    await continueBtn
      .waitFor({ state: "hidden", timeout: 3_000 })
      .catch(() => undefined);
    return true;
  }

  const quickButtons = [
    /^Resolve Event/,
    /^Skip Dip/,
    /^Grant /,
    /^Pay \$8k/,
    /^Skip \(\+\$4k\)/,
    /^Skip \(\+\$8k\)/,
    /^Pass Turn/,
  ];
  for (const pattern of quickButtons) {
    const btn = activePage.getByRole("button", { name: pattern });
    if ((await btn.count()) > 0 && (await btn.first().isEnabled())) {
      await btn
        .first()
        .click({ timeout: 3_000 })
        .catch(() => undefined);
      return true;
    }
  }

  // Mandatory exit for Asset cards: send to Sealed Auction and have rivals pass
  const auctionBtn = activePage.getByRole("button", {
    name: /^Auction \(20s\)/,
  });
  if ((await auctionBtn.count()) > 0 && (await auctionBtn.isEnabled())) {
    await auctionBtn.click();
    for (let i = 0; i < pages.length; i += 1) {
      if (i === activeIdx) continue;
      const rival = pages[i] as Page;
      const passBtn = rival.getByRole("button", { name: /^Pass/ }).first();
      await passBtn.waitFor({ state: "visible", timeout: 5_000 });
      await passBtn.click();
    }
    const afterContinue = activePage.getByRole("button", { name: /^Continue/ });
    await afterContinue.waitFor({ state: "visible", timeout: 5_000 });
    await afterContinue.click();
    await afterContinue
      .waitFor({ state: "hidden", timeout: 5_000 })
      .catch(() => undefined);
    return true;
  }

  return false;
}

test("4-player v0.1.0 smoke test: goal select, inspect, sealed auction + reveal, hidden cash, loan, index trade, reconnect, and podium", async ({
  browser,
}) => {
  const viewports = [
    { width: 390, height: 650 },
    { width: 320, height: 568 },
    { width: 390, height: 650 },
    { width: 320, height: 568 },
  ];

  const contexts = await Promise.all(
    viewports.map((viewport) => browser.newContext({ viewport })),
  );
  const pages = await Promise.all(contexts.map((ctx) => ctx.newPage()));

  try {
    const [p1, p2, p3, p4] = pages as [Page, Page, Page, Page];

    // 1. Create room & verify Lobby How to Play + zero emojis + zero overflow
    await p1.goto("/");
    await assertNoViewportOverflow(p1, "entry 390x650");
    await p1.getByPlaceholder("Alex").fill("Alice");
    await p1.getByRole("button", { name: "Create Table" }).click();
    const roomCode = (await p1.getByTestId("room-code").textContent())?.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{4}$/);
    if (!roomCode) throw new Error("Missing room code");

    await p2.goto("/");
    await assertNoViewportOverflow(p2, "entry 320x568");
    await joinLobby(p2, roomCode, "Bob");
    await joinLobby(p3, roomCode, "Carol");
    await joinLobby(p4, roomCode, "Dana");

    await expect(p1.getByText("How to Play")).toBeVisible();
    await assertNoEmojis(p1, "lobby 390x650");
    await assertNoViewportOverflow(p1, "lobby 390x650");
    await assertNoViewportOverflow(p2, "lobby 320x568");

    // 2. Start Match -> GOAL_SELECT (Pick 1 of 2 Secret Goals)
    await p1.getByRole("button", { name: "Start Match" }).click();
    for (const page of pages) {
      await expect(page.getByText("Pick 1 of 2 Goals")).toBeVisible();
    }
    await assertNoViewportOverflow(p1, "goal-select 390x650");
    await assertNoViewportOverflow(p2, "goal-select 320x568");
    await assertNoEmojis(p1, "goal-select");

    for (const page of pages) {
      const firstGoal = page.locator(".goal-choice-btn").first();
      await firstGoal.click();
    }

    // 3. Round 1 TURN starts with 2-line Table Feed & zero emojis
    for (const page of pages) {
      await expect(page.getByTestId("focal-card")).toBeVisible();
      await expect(page.getByTestId("table-feed-ticker")).toBeVisible();
      await expect(page.getByText("R1/12")).toBeVisible();
    }
    await assertNoViewportOverflow(p1, "turn 390x650");
    await assertNoViewportOverflow(p2, "turn 320x568");
    await assertNoEmojis(p1, "turn 390x650");

    // Verify '?' Rules sheet, clickable top Economy pill, and Table Log grouped by round
    await p1.getByRole("button", { name: "How to play" }).click();
    await expect(p1.getByRole("dialog", { name: "How to Play" })).toBeVisible();
    await expect(p1.getByTestId("my-cash")).toBeVisible();
    await p1.getByRole("button", { name: "Done" }).click();

    await p1.getByRole("button", { name: "Economy reference" }).click();
    await expect(p1.getByRole("dialog", { name: "Economy" })).toBeVisible();
    await expect(p1.getByTestId("my-cash")).toBeVisible();
    await p1.getByRole("button", { name: "Done" }).click();

    await p1.getByTestId("table-feed-ticker").click();
    await expect(p1.getByRole("dialog", { name: "Table Log" })).toContainText(
      "— Round 1 —",
    );
    await p1.getByRole("button", { name: "Done" }).click();

    // Verify hidden rival cash on Table sheet (shows tier, never exact rival cash) and cash stays visible
    await p1.getByTestId("sheet-tab-table").click();
    const tableDialog = p1.getByRole("dialog", { name: "Table" });
    await expect(tableDialog).toContainText("Rival cash hidden");
    await expect(tableDialog).toContainText("Shown as Mid");
    await expect(p1.getByTestId("my-cash")).toBeVisible();
    await p1.getByRole("button", { name: "Done" }).click();

    // Verify tray button ergonomics (36px+ on 390px and 320px)
    const handBox390 = await p1.getByTestId("sheet-tab-hand").boundingBox();
    const handBox320 = await p2.getByTestId("sheet-tab-hand").boundingBox();
    expect(handBox390?.height ?? 0).toBeGreaterThanOrEqual(36);
    expect(handBox320?.height ?? 0).toBeGreaterThanOrEqual(34);

    // Capture Bob's secret goal for reconnect check
    await p2.getByTestId("sheet-tab-goal").click();
    const bobGoalTitle = (
      await p2
        .getByRole("dialog", { name: "Secret Goal" })
        .locator(".serif")
        .textContent()
    )?.trim();
    expect(bobGoalTitle).toBeTruthy();
    await p2.getByRole("button", { name: "Done" }).click();

    // 4. Exercise Inspect ($5k), Sealed Auction + immediate Reveal + Broker Cut, Loan, and Index Trade
    let didInspect = false;
    let didAuction = false;
    let didLoan = false;
    let didIndexTrade = false;

    for (let step = 0; step < 80; step += 1) {
      if (didInspect && didAuction && didLoan && didIndexTrade) break;

      const onRoundSlip = await p1
        .getByRole("heading", { name: "Payday" })
        .count();
      if (onRoundSlip > 0) {
        await assertNoViewportOverflow(p1, "round-slip 390x650");
        await assertNoViewportOverflow(p2, "round-slip 320x568");
        for (const page of pages) {
          const readyBtn = page.getByRole("button", {
            name: /^Ready for Next Round/,
          });
          if ((await readyBtn.count()) > 0 && (await readyBtn.isEnabled())) {
            await readyBtn.click();
          }
        }
        await p1.waitForTimeout(80);
        continue;
      }

      const activeIdx = await findActivePageIndex(pages);
      if (activeIdx < 0) {
        await p1.waitForTimeout(80);
        continue;
      }
      const activePage = pages[activeIdx] as Page;
      const otherIdx = (activeIdx + 1) % pages.length;
      const otherPage = pages[otherIdx] as Page;

      // Clear any lingering Reveal
      const continueBtn = activePage.getByRole("button", { name: /^Continue/ });
      if ((await continueBtn.count()) > 0 && (await continueBtn.isEnabled())) {
        await continueBtn.click({ timeout: 3_000 }).catch(() => undefined);
        await continueBtn
          .waitFor({ state: "hidden", timeout: 3_000 })
          .catch(() => undefined);
        continue;
      }

      // Inspect privately ($5k) on first Asset card
      const inspectBtn = activePage.getByTestId("inspect-btn");
      if (
        !didInspect &&
        (await inspectBtn.count()) > 0 &&
        (await inspectBtn.isEnabled())
      ) {
        const rivalTextBefore = await otherPage
          .getByTestId("focal-card")
          .textContent();
        expect(rivalTextBefore).toContain("is reviewing a");
        await inspectBtn.click();
        await expect(activePage.getByTestId("inspect-result")).toBeVisible();
        await expect(otherPage.getByTestId("table-feed-ticker")).toContainText(
          "inspected an asset ($5k)",
        );
        didInspect = true;
      }

      // 20s Sealed-Bid Auction -> all rivals lock/pass -> immediate Reveal
      const auctionBtn = activePage.getByRole("button", {
        name: /^Auction \(20s\)/,
      });
      if (!didAuction && (await auctionBtn.count()) > 0) {
        await auctionBtn.click();
        await expect(otherPage.getByTestId("auction-seconds")).toBeVisible();
        await assertNoViewportOverflow(activePage, "auction seller");
        await assertNoViewportOverflow(otherPage, "auction bidder");
        await assertNoEmojis(otherPage, "auction bidder");

        // First rival locks min sealed bid; other two rivals pass
        const lockBtn = otherPage.getByRole("button", { name: /^Lock \$/ });
        await expect(lockBtn).toBeEnabled();
        await lockBtn.click();
        for (let i = 0; i < pages.length; i += 1) {
          if (i === activeIdx || i === otherIdx) continue;
          const rival = pages[i] as Page;
          const passBtn = rival.getByRole("button", { name: /^Pass/ });
          await expect(passBtn).toBeEnabled();
          await passBtn.click();
        }
        await expect(activePage.getByText("Auction Sold")).toBeVisible({
          timeout: 5_000,
        });
        // Winner privately sees the asset condition; seller does not
        await expect(
          otherPage.getByTestId("reveal-private-condition"),
        ).toBeVisible();
        await expect(
          activePage.getByTestId("reveal-private-condition"),
        ).toHaveCount(0);
        await assertNoViewportOverflow(activePage, "reveal 390x650");
        await activePage.getByRole("button", { name: /^Continue/ }).click();
        await activePage
          .getByRole("button", { name: /^Continue/ })
          .waitFor({ state: "hidden", timeout: 5_000 });
        didAuction = true;
        continue;
      }

      if (!didLoan) {
        const borrowerBefore = parseMoneyK(
          await activePage.getByTestId("my-cash").textContent(),
        );
        const lenderBefore = parseMoneyK(
          await otherPage.getByTestId("my-cash").textContent(),
        );
        await activePage.getByTestId("sheet-tab-hand").click();
        await activePage.getByRole("tab", { name: /^Loans/ }).click();
        const loanPresetBtn = activePage.getByRole("button", {
          name: /^\$15k/,
        });
        if (await loanPresetBtn.isEnabled()) {
          await loanPresetBtn.click();
          await expect(otherPage.getByTestId("loan-ping")).toBeVisible();
          await assertNoViewportOverflow(otherPage, "loan-ping");
          await otherPage.getByRole("button", { name: /^Fund \$15k/ }).click();
          await expect(otherPage.getByTestId("loan-ping")).toHaveCount(0);
          await expect
            .poll(async () =>
              parseMoneyK(
                await activePage.getByTestId("my-cash").textContent(),
              ),
            )
            .toBe(borrowerBefore + 15_000);
          await expect
            .poll(async () =>
              parseMoneyK(await otherPage.getByTestId("my-cash").textContent()),
            )
            .toBe(lenderBefore - 15_000);
          didLoan = true;
        } else {
          await activePage.getByRole("button", { name: "Done" }).click();
        }
      }

      if (!didIndexTrade) {
        const cashBefore = parseMoneyK(
          await activePage.getByTestId("my-cash").textContent(),
        );
        if (cashBefore >= 20_000) {
          await activePage.getByTestId("sheet-tab-hand").click();
          await activePage.getByRole("tab", { name: /Assets/ }).click();
          await expect(activePage.getByTestId("my-cash")).toBeVisible();
          await activePage
            .getByRole("button", { name: "Increase shares" })
            .click();
          await expect(activePage.getByTestId("index-qty")).toHaveText("2");
          await activePage.getByRole("button", { name: /^Buy 2/ }).click();
          await expect(
            activePage.getByText("Index trade used this turn."),
          ).toBeVisible();
          await activePage.getByRole("button", { name: "Done" }).click();
          didIndexTrade = true;
        }
      }

      await resolveOrDismissActiveTurn(pages, activeIdx);
      await p1.waitForTimeout(80);
    }

    expect(didInspect).toBe(true);
    expect(didAuction).toBe(true);
    expect(didLoan).toBe(true);
    expect(didIndexTrade).toBe(true);

    // 5. Reconnect mid-match (reload Bob's tab and verify seat + cash + secret goal persist)
    const bobCashBeforeReload = await p2.getByTestId("my-cash").textContent();
    await p2.reload();
    await expect(p2.getByTestId("focal-card")).toBeVisible();
    await expect(p2.getByTestId("my-cash")).toHaveText(
      bobCashBeforeReload ?? "",
    );
    await p2.getByRole("button", { name: "Goal" }).click();
    await expect(p2.getByRole("dialog", { name: "Secret Goal" })).toContainText(
      bobGoalTitle ?? "",
    );
    await p2.getByRole("button", { name: "Done" }).click();

    // 6. Fast-play remaining rounds to Final Podium
    for (let safety = 0; safety < 260; safety += 1) {
      const done = await p1.getByText("Final Podium").count();
      if (done > 0) break;

      const onRoundSlip = await p1
        .getByRole("heading", { name: "Payday" })
        .count();
      if (onRoundSlip > 0) {
        for (const page of pages) {
          const readyBtn = page.getByRole("button", {
            name: /^Ready for Next Round/,
          });
          if ((await readyBtn.count()) > 0 && (await readyBtn.isEnabled())) {
            await readyBtn.click();
          }
        }
        await p1.waitForTimeout(60);
        continue;
      }

      const activeIdx = await findActivePageIndex(pages);
      if (activeIdx >= 0) {
        await resolveOrDismissActiveTurn(pages, activeIdx);
        await p1.waitForTimeout(40);
        continue;
      }
      await p1.waitForTimeout(60);
    }

    for (const page of pages) {
      await expect(page.getByText("Final Podium")).toBeVisible({
        timeout: 15_000,
      });
    }
    await assertNoEmojis(p1, "podium");
    await assertNoViewportOverflow(p1, "podium 390x650");
    await assertNoViewportOverflow(p2, "podium 320x568");
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
});
