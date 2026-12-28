import { expect, type Page, test } from "@playwright/test";

async function assertNoViewportOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const shell = document.querySelector(".app-shell");
    const card = document.querySelector(".ivory-card");
    const whisper = document.querySelector(".whisper-strip");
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

function parseMoneyK(text: string | null): number {
  const normalized = (text ?? "")
    .replace(/\u2212/g, "-")
    .replace(/[$,k]/g, "")
    .trim();
  return Math.round(Number(normalized) * 1_000);
}

async function joinLobby(page: Page, roomCode: string, name: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Join Room" }).click();
  await page.getByPlaceholder("Alex").fill(name);
  await page.getByPlaceholder("ABCD").fill(roomCode);
  await page.getByRole("button", { name: "Join Table" }).click();
  await expect(page.getByTestId("room-code")).toHaveText(roomCode);
}

async function findActivePageIndex(pages: Page[]): Promise<number> {
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    if (!page) continue;
    const turnTag = await page
      .locator(".card-meta", { hasText: "Your turn" })
      .count();
    if (turnTag > 0) return i;
  }
  return -1;
}

test("4-player full match smoke test with buy, auction, loan, multi-share index, Round Slip, reconnect, and podium", async ({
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

    // 1. Host creates room & verify zero overflow at 390x650
    await p1.goto("/");
    await assertNoViewportOverflow(p1, "entry 390x650");
    await p1.getByPlaceholder("Alex").fill("Alice");
    await p1.getByRole("button", { name: "Create Table" }).click();
    const roomCode = (await p1.getByTestId("room-code").textContent())?.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{4}$/);
    if (!roomCode) throw new Error("Missing room code");

    await expect(
      p1.getByRole("button", { name: /Need 2 more/ }),
    ).toBeDisabled();

    // 2. Join remaining 3 players (also verify 320x568 overflow on entry)
    await p2.goto("/");
    await assertNoViewportOverflow(p2, "entry 320x568");
    await joinLobby(p2, roomCode, "Bob");
    await joinLobby(p3, roomCode, "Carol");
    await joinLobby(p4, roomCode, "Dana");

    await expect(p1.getByText("Players (4/6)")).toBeVisible();
    await assertNoViewportOverflow(p1, "lobby 390x650");
    await assertNoViewportOverflow(p2, "lobby 320x568");

    // 3. Start match
    await p1.getByRole("button", { name: "Start Match" }).click();
    for (const page of pages) {
      await expect(page.getByTestId("focal-card")).toBeVisible();
      await expect(page.getByText("R1/12")).toBeVisible();
    }
    await assertNoViewportOverflow(p1, "turn 390x650");
    await assertNoViewportOverflow(p2, "turn 320x568");

    // Capture Bob's secret goal before reload check later
    await p2.getByRole("button", { name: "Goal" }).click();
    const bobGoalTitle = (
      await p2
        .getByRole("dialog", { name: "Secret Goal" })
        .locator(".serif")
        .textContent()
    )?.trim();
    expect(bobGoalTitle).toBeTruthy();
    await p2.getByRole("button", { name: "Done" }).click();

    // 4. Turn 1 (Alice): Buy deed if affordable, else pass
    const buyBtn = p1.getByRole("button", { name: /^Buy \$/ });
    if (await buyBtn.isEnabled()) {
      await buyBtn.click();
    } else {
      await p1.getByRole("button", { name: "Pass" }).click();
    }
    await expect(p2.getByText("Your turn")).toBeVisible();

    // 5. Turn 2 (Bob): Send deed to 15s Auction, Carol bids, DO Alarm awards deed
    await p2.getByRole("button", { name: "Auction 15s" }).click();
    await expect(p3.getByTestId("auction-seconds")).toBeVisible();
    await assertNoViewportOverflow(p2, "auction 320x568");
    const bidBtn = p3.getByRole("button", { name: /^Bid \$/ });
    await expect(bidBtn).toBeEnabled();
    await bidBtn.click();
    await expect(p3.getByRole("button", { name: "High Bidder" })).toBeVisible();

    // Wait for real 15s Durable Object alarm to settle auction and advance to Carol
    await expect(p3.getByText("Your turn")).toBeVisible({ timeout: 22_000 });

    // 6. Turn 3 (Carol): Request $15k 1-tap loan, verify ping overflow, Dana funds it atomically
    const p3CashBeforeLoan = parseMoneyK(
      await p3.getByTestId("my-cash").textContent(),
    );
    const p4CashBeforeLoan = parseMoneyK(
      await p4.getByTestId("my-cash").textContent(),
    );
    await p3.getByRole("button", { name: "Loan" }).click();
    await p3.getByRole("button", { name: /\$15k/ }).click();
    await expect(p4.getByTestId("loan-ping")).toBeVisible();
    await assertNoViewportOverflow(p4, "loan-ping 320x568");
    await p4.getByRole("button", { name: "Fund $15k" }).click();
    await expect(p4.getByTestId("loan-ping")).toHaveCount(0);
    await expect
      .poll(async () =>
        parseMoneyK(await p3.getByTestId("my-cash").textContent()),
      )
      .toBe(p3CashBeforeLoan + 15_000);
    await expect
      .poll(async () =>
        parseMoneyK(await p4.getByTestId("my-cash").textContent()),
      )
      .toBe(p4CashBeforeLoan - 15_000);

    // Carol passes, Dana buys 2 Index shares in ONE trade via stepper, verifies cash delta, then passes
    await p3.getByRole("button", { name: "Pass" }).click();
    await expect(p4.getByText("Your turn")).toBeVisible();
    const p4CashBeforeIndex = parseMoneyK(
      await p4.getByTestId("my-cash").textContent(),
    );
    await p4.getByRole("button", { name: "Hand" }).click();
    await p4.getByRole("button", { name: "Increase shares" }).click();
    await expect(p4.getByTestId("index-qty")).toHaveText("2");
    await p4.getByRole("button", { name: /^Buy 2/ }).click();
    await expect(p4.getByText("Index trade used this turn.")).toBeVisible();
    await expect
      .poll(async () =>
        parseMoneyK(await p4.getByTestId("my-cash").textContent()),
      )
      .toBe(p4CashBeforeIndex - 20_000);
    await p4.getByRole("button", { name: "Done" }).click();
    await p4.getByRole("button", { name: "Pass" }).click();

    // 7. Round Slip appears on all 4 screens
    for (const page of pages) {
      await expect(page.getByText("Payday")).toBeVisible();
    }
    await assertNoViewportOverflow(p1, "round-slip 390x650");
    await assertNoViewportOverflow(p2, "round-slip 320x568");

    for (const page of pages) {
      const readyBtn = page.getByRole("button", {
        name: "Ready for Next Round",
      });
      if (await readyBtn.isVisible()) {
        await readyBtn.click();
      }
    }
    await expect(p1.getByText("R2/12")).toBeVisible();

    // 8. Reconnect mid-match (reload Bob's tab and verify seat + Secret Goal persist)
    const bobCashBeforeReload = await p2.getByTestId("my-cash").textContent();
    await p2.reload();
    await expect(p2.getByText("R2/12")).toBeVisible();
    await expect(p2.getByTestId("my-cash")).toHaveText(
      bobCashBeforeReload ?? "",
    );
    await p2.getByRole("button", { name: "Goal" }).click();
    await expect(p2.getByRole("dialog", { name: "Secret Goal" })).toContainText(
      bobGoalTitle ?? "",
    );
    await p2.getByRole("button", { name: "Done" }).click();

    // 9. Play out Rounds 2–12 to Final Podium
    for (let safety = 0; safety < 140; safety += 1) {
      const done = await p1.getByText("Final Podium").count();
      if (done > 0) break;

      const onRoundSlip = await p1.getByText("Payday").count();
      if (onRoundSlip > 0) {
        for (const page of pages) {
          const readyBtn = page.getByRole("button", {
            name: "Ready for Next Round",
          });
          if (await readyBtn.count()) {
            if (await readyBtn.isEnabled()) {
              await readyBtn.click();
            }
          }
        }
        await p1.waitForTimeout(80);
        continue;
      }

      const activeIdx = await findActivePageIndex(pages);
      if (activeIdx >= 0) {
        const activePage = pages[activeIdx];
        if (!activePage) continue;
        const passBtn = activePage.getByRole("button", {
          name: /^(Pass|Pass Turn)$/,
        });
        if (await passBtn.count()) {
          await passBtn.first().click();
          await p1.waitForTimeout(60);
          continue;
        }
      }
      await p1.waitForTimeout(80);
    }

    for (const page of pages) {
      await expect(page.getByText("Final Podium")).toBeVisible({
        timeout: 15_000,
      });
    }
    await assertNoViewportOverflow(p1, "podium 390x650");
    await assertNoViewportOverflow(p2, "podium 320x568");
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
});
