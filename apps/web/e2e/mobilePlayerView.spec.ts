import type { MatchPlayerView } from "@interests/shared";
import { expect, type Page, test } from "@playwright/test";
import { startTestServer } from "./support/serverHarness";
import { openTab, type PlayerTab } from "./support/tabs";

const TABS: readonly PlayerTab[] = [
  "turn",
  "finances",
  "portfolio",
  "objective",
  "table",
];

const SEATS = [
  { label: "desktop host", width: 1280, height: 800 },
  { label: "iPhone", width: 390, height: 844 },
  { label: "small phone", width: 320, height: 568 },
  { label: "tablet", width: 768, height: 1024 },
] as const;

async function expectNoHorizontalOverflow(page: Page, where: string) {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(
    widths.scroll,
    `no horizontal overflow: ${where} (scrollWidth ${widths.scroll} > innerWidth ${widths.inner})`,
  ).toBeLessThanOrEqual(widths.inner);
}

/** Mirrors the web formatter: grouped dollars with cents, optional sign. */
function dollars(cents: number, signed = false): string {
  const body = `$${(Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  if (cents < 0) return `-${body}`;
  return signed && cents > 0 ? `+${body}` : body;
}

test("four phone, tablet and desktop players see tabbed views, inline rules and a private Last Quarter Receipt", async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const server = await startTestServer({
    ordinarySeed: "m8-mobile-player-view-1",
  });
  const contexts = await Promise.all(
    SEATS.map((seat) =>
      browser.newContext({
        viewport: { width: seat.width, height: seat.height },
      }),
    ),
  );
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const [host, iphone, smallPhone, tablet] = pages as [Page, Page, Page, Page];
  let roomCode = "";
  const matchUrl = () => `${server.origin}/api/rooms/${roomCode}/match`;
  const read = async (
    page: Page,
  ): Promise<{ match: MatchPlayerView; raw: string }> => {
    const response = await page.request.get(matchUrl());
    expect(response.status()).toBe(200);
    const raw = await response.text();
    return { match: JSON.parse(raw).match as MatchPlayerView, raw };
  };

  try {
    // 1. Lobby and LAN join: clean room code, QR and join link on the host.
    await host.goto(server.origin);
    await host.fill("#create-nickname", "Seat One");
    await host.click("#create-room-btn");
    await host.click("#dismiss-recovery-code-btn");
    roomCode = (await host
      .getByTestId("room-code-display")
      .textContent())!.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{4,12}$/);
    await expect(host.getByTestId("lobby-qr-code")).toBeVisible();
    await expect(host.getByTestId("join-url-input")).toHaveValue(
      new RegExp(`room=${roomCode}`),
    );
    for (let i = 1; i < pages.length; i++) {
      const page = pages[i]!;
      await page.goto(`${server.origin}/?room=${roomCode}`);
      await page.fill("#join-nickname", `Seat ${i + 1}`);
      await page.click("#join-room-btn");
      await page.click("#dismiss-recovery-code-btn");
      await expect(page.getByTestId("room-code-display")).toHaveText(roomCode);
    }
    await expect(host.getByTestId("start-game-btn")).toBeEnabled();
    for (const [index, page] of pages.entries())
      await expectNoHorizontalOverflow(page, `lobby on ${SEATS[index]!.label}`);
    await host.click("#start-game-btn");

    // 2. Objective selection shows Build and Finale rules inline.
    for (const [index, page] of pages.entries()) {
      const cards = page.locator('[data-testid^="objective-card-"]');
      await expect(cards).toHaveCount(2);
      await expect(
        page.locator('[data-testid^="objective-summary-"]'),
      ).toHaveCount(2);
      await expect(
        page.locator('[data-testid^="objective-finale-summary-"]'),
      ).toHaveCount(2);
      for (const card of await cards.all()) {
        await expect(card).toContainText("Build:");
        await expect(card).toContainText("Finale:");
      }
      await expectNoHorizontalOverflow(
        page,
        `objective selection on ${SEATS[index]!.label}`,
      );
    }

    // Seat 1 picks an objective that no other seat was offered, so the
    // paired privacy check below cannot be satisfied by coincidence.
    const offerSets = await Promise.all(
      pages.map(async (page) => {
        const { match } = await read(page);
        return (
          match.self.offeredObjectives?.map((objective) => objective.id) ?? []
        );
      }),
    );
    const others = new Set(offerSets.slice(1).flat());
    const unique = offerSets[0]!.filter((id) => !others.has(id));
    expect(
      unique.length,
      "seat 1 has an objective no one else is offered",
    ).toBeGreaterThan(0);
    const seat1ObjectiveId = unique[0]!;
    await host.getByTestId(`objective-card-${seat1ObjectiveId}`).click();
    await host.getByTestId("confirm-objective-btn").click();
    for (const page of pages.slice(1)) {
      await page.locator('[data-testid^="objective-card-"]').first().click();
      await page.getByTestId("confirm-objective-btn").click();
    }
    for (const page of pages)
      await expect(page.getByTestId("round-start-view")).toBeVisible();
    expect((await read(host)).match.self.selectedObjectiveId).toBe(
      seat1ObjectiveId,
    );

    // 3. Quarter 1 tabbed view.
    await host.getByTestId("begin-round-btn").click();
    for (const page of pages) {
      const header = page.getByTestId("player-sticky-header");
      await expect(header).toBeVisible();
      await expect(header).toContainText("Quarter 1");
      await expect(header.getByTestId("header-available-cash")).toContainText(
        "$",
      );
      await expect(header.getByTestId("header-turn-badge")).toBeVisible();
    }
    // Pass Spotlight exists only on the active player's screen.
    await expect
      .poll(async () => {
        let count = 0;
        for (const page of pages)
          count += await page.getByTestId("pass-spotlight-btn").count();
        return count;
      })
      .toBe(1);
    for (const page of pages) {
      const mine = (await page.getByTestId("pass-spotlight-btn").count()) === 1;
      await expect(page.getByTestId("header-turn-badge")).toHaveText(
        mine ? "Your Turn" : /'s Turn$/,
      );
    }

    for (const [index, page] of pages.entries()) {
      const seat = SEATS[index]!;
      for (const tab of TABS) {
        await openTab(page, tab);
        await expectNoHorizontalOverflow(page, `Q1 ${tab} on ${seat.label}`);
        if (seat.width >= 1024) {
          await expect(page.getByTestId("snapshot-rail")).toBeVisible();
          await expect(page.getByTestId(`player-panel-${tab}`)).toBeVisible();
        } else {
          await expect(page.getByTestId("snapshot-rail")).toBeHidden();
        }
      }
      await openTab(page, "finances");
      await expect(page.getByTestId("last-quarter-receipt")).toBeVisible();
      await expect(page.getByTestId("receipt-empty")).toContainText(
        "No quarter has settled yet",
      );
      await openTab(page, "objective");
      const panel = page.getByTestId("player-panel-objective");
      expect(await panel.getByRole("progressbar").count()).toBeGreaterThan(0);
      await expect(
        panel.locator('[data-testid^="objective-current-"]').first(),
      ).toBeVisible();
      await expect(
        panel.locator('[data-testid^="objective-target-"]').first(),
      ).toBeVisible();
      const objectiveText = (await panel.textContent()) ?? "";
      expect(objectiveText).not.toMatch(/NaN|Infinity/);
      await openTab(page, "turn");
    }
    const hostSnapshot = host.getByTestId("snapshot-rail");
    await expect(hostSnapshot).toContainText("Not settled yet");

    // 4. Settle Q1 through real actions: host and small phone buy $1,000 of
    //    the Broad Market Fund on their spotlight; the others pass.
    const buyers = new Set<Page>([host, smallPhone]);
    for (let turn = 0; turn < pages.length; turn++) {
      let active: Page | undefined;
      await expect
        .poll(async () => {
          const holders: Page[] = [];
          for (const page of pages)
            if ((await page.getByTestId("pass-spotlight-btn").count()) === 1)
              holders.push(page);
          active = holders.length === 1 ? holders[0] : undefined;
          return holders.length;
        })
        .toBe(1);
      const page = active!;
      const before = (await read(page)).match.revision;
      if (buyers.has(page)) {
        await openTab(page, "portfolio");
        await page
          .getByLabel("Broad Market Fund amount", { exact: true })
          .fill("1000");
        await page
          .getByRole("button", { name: "Preview market trades" })
          .click();
        await expect(page.getByTestId("market-trade-preview")).toBeVisible();
        await page
          .getByRole("button", { name: "Confirm trades and finish spotlight" })
          .click();
      } else {
        await page.getByTestId("pass-spotlight-btn").click();
      }
      await expect
        .poll(async () => (await read(page)).match.revision)
        .toBeGreaterThan(before);
    }
    for (const page of pages)
      await expect(page.getByTestId("header-quarter")).toHaveText("Quarter 2");

    // 5. Q2: populated Last Quarter Receipt, conditions and privacy.
    const hostRead = await read(host);
    const settlement = hostRead.match.self.lastSettlement;
    expect(settlement?.quarter).toBe(1);
    for (const raw of [
      hostRead.raw,
      (await read(iphone)).raw,
      (await read(smallPhone)).raw,
      (await read(tablet)).raw,
    ]) {
      expect(raw).not.toContain("currentRegime");
      expect(raw).not.toContain("regimeUsed");
    }

    for (const page of [host, smallPhone]) {
      const { match } = await read(page);
      const cash = match.self.lastSettlement!.cashSummary!;
      const markets = match.self.lastSettlement!.marketRevaluation ?? [];
      expect(markets.some((l) => l.instrumentId === "broad-market-fund")).toBe(
        true,
      );
      await openTab(page, "finances");
      const receipt = page.getByTestId("last-quarter-receipt");
      await expect(receipt).toContainText("Quarter 1 receipt");
      await expect(page.getByTestId("receipt-opening-cash")).toHaveText(
        dollars(cash.openingCashCents),
      );
      await expect(page.getByTestId("receipt-net-change")).toHaveText(
        dollars(cash.netCashChangeCents, true),
      );
      await expect(page.getByTestId("receipt-closing-cash")).toHaveText(
        dollars(cash.closingCashCents),
      );
      await expect(receipt).toContainText("Public markets revaluation");
      await expect(
        page.getByTestId("receipt-market-broad-market-fund"),
      ).toContainText("Broad Market Fund");
      for (const line of markets)
        await expect(
          page.getByTestId(`receipt-market-${line.instrumentId}`),
        ).toBeVisible();

      const conditions = page.getByTestId("economic-conditions");
      await expect(conditions).toBeVisible();
      await expect(conditions).toContainText("Base rate");
      await expect(conditions).toContainText("Annual inflation");
      await expect(conditions).toContainText("Credit environment");
      await expect(conditions).toContainText("Economic activity");
      await expect(page.getByTestId("economic-market-returns")).toContainText(
        "Broad",
      );
      await expect(conditions).not.toContainText(/regime/i);
      const html = await page.content();
      expect(html).not.toContain("currentRegime");
      expect(html).not.toContain("regimeUsed");
    }
    await expect(host.getByTestId("snapshot-receipt")).toContainText("net");
    await expect(host.getByTestId("snapshot-receipt")).not.toContainText(
      "Not settled yet",
    );

    // Paired privacy: seat 2 never receives seat 1's objective.
    const seat2 = await read(iphone);
    expect(seat2.raw).not.toContain(JSON.stringify(seat1ObjectiveId));
    expect(seat2.match.self.selectedObjectiveId).not.toBe(seat1ObjectiveId);
    await openTab(iphone, "finances");
    const seat2Dom = await iphone.content();
    expect(seat2Dom).not.toContain(seat1ObjectiveId);
    expect(seat2Dom).not.toContain("currentRegime");
    expect(seat2Dom).not.toContain("regimeUsed");
    await expect(
      iphone.getByTestId("last-quarter-receipt").getByText("Quarter 1 receipt"),
    ).toBeVisible();

    // Zero overflow on the populated Q2 receipt tab on narrow viewports.
    for (const [page, label] of [
      [smallPhone, "320x568"],
      [iphone, "390x844"],
      [host, "1280x800"],
      [tablet, "768x1024"],
    ] as const) {
      await openTab(page, "finances");
      await expectNoHorizontalOverflow(page, `Q2 receipt on ${label}`);
    }
    await openTab(smallPhone, "finances");
    await smallPhone.screenshot({
      path: testInfo.outputPath("m8-last-quarter-receipt-320.png"),
      fullPage: true,
    });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.cleanup();
  }
});
