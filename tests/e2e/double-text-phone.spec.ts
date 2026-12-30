/**
 * Phones with double-size browser text (Equoria-kzp5o).
 *
 * At 320 px with 32 px (200%) browser text:
 * - Horse Trader, Market search, My results, Bank and Settings must not scroll
 *   sideways (Settings also at 390 px).
 * - The whole six-digit prize amount must be readable inside the prize
 *   celebration popup without clipping or overlap.
 * - Cost and Your balance on Horse Trader must not touch at 320 px, at normal
 *   (16 px) or double (32 px) text, with a seven-digit balance.
 *
 * Uses the browser's own default font size in Chromium via CDP (same as
 * top-hud-large-text.spec.ts), and scales root font size + em/rem media rules
 * in Firefox and WebKit. Real backend, real DB, real auth, zero stubs.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import {
  removeSeededPrizeResult,
  seedPrizeResult,
  type SeededPrizeResult,
} from './fixtures/prizeHistory';
import { csrfMutate } from './helpers/api';

const sevenDigitBalance = 1_234_567;
const sixDigitPrize = 125_000;

type DoubleTextFixture = {
  player: SeededPlayerSession;
  seller: SeededPlayerSession;
  prize: SeededPrizeResult;
  listedHorseId: number;
  listedHorseName: string;
};

const test = base.extend<object, { phoneData: DoubleTextFixture }>({
  phoneData: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await fillTopBar(player.userId, sevenDigitBalance, 0);
      const prize = await seedPrizeResult(player.starterHorseId, player.userId, {
        prizeWon: sixDigitPrize,
        horsePointsAwarded: 30,
        viewedAt: new Date(),
        showName: 'Moonlit Valley Autumn Invitational Dressage Championship',
      });

      const seller = await createSeededPlayerSession(browser);
      const breedsRes = await seller.request.get('/api/v1/breeds');
      expect(breedsRes.ok(), `GET /api/v1/breeds returned ${breedsRes.status()}`).toBe(true);
      const breedsBody = (await breedsRes.json()) as { data: Array<{ id: number }> };
      const listedHorseName = `Starlight Meadow ${Date.now()}`;
      const listedHorse = await seedOwnedHorse(seller, {
        breedId: breedsBody.data[0].id,
        name: listedHorseName,
        sex: 'Mare',
        age: 5,
      });
      const listRes = await csrfMutate(seller, 'POST', '/api/v1/marketplace/list', {
        horseId: listedHorse.id,
        price: 2500,
      });
      expect(listRes.ok(), `listing horse failed: ${listRes.status()}`).toBe(true);

      try {
        await use({
          player,
          seller,
          prize,
          listedHorseId: listedHorse.id,
          listedHorseName,
        });
      } finally {
        await csrfMutate(seller, 'DELETE', `/api/v1/marketplace/list/${listedHorse.id}`).catch(
          () => {}
        );
        await removeSeededPrizeResult(prize);
        await seller.context.close();
        await player.context.close();
      }
    },
    { scope: 'worker' },
  ],
  storageState: async ({ phoneData }, use) => {
    await use(phoneData.player.storageStatePath);
  },
});

async function setRootTextSize(page: Page, textSize: number): Promise<void> {
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
    return;
  }

  await page.addInitScript((size) => {
    document.addEventListener(
      'readystatechange',
      () => (document.documentElement.style.fontSize = `${size}px`),
      { once: true }
    );
  }, textSize);
}

async function applyTextBreakpoints(page: Page, textSize: number): Promise<void> {
  if (textSize === 16 || page.context().browser()?.browserType().name() === 'chromium') return;

  await page.evaluate((size) => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) {
          const query = rule.conditionText.replace(
            /(\d+(?:\.\d+)?)r?em\b/g,
            (_, length: string) => `${Number(length) * size}px`
          );
          if (query !== rule.conditionText) rule.media.mediaText = query;
        }
      }
    }
  }, textSize);
}

async function openAtTextSize(
  page: Page,
  path: string,
  width: number,
  textSize: number
): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await setRootTextSize(page, textSize);
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('coins-display')).toHaveText(
    `${sevenDigitBalance.toLocaleString('en-US')} EQ`,
    { timeout: 20000 }
  );
  await applyTextBreakpoints(page, textSize);
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  ).toBe(textSize);
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const measured = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    const offenders: string[] = [];
    if (scrollWidth > clientWidth) {
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > clientWidth + 1) {
          const testId = el.getAttribute('data-testid');
          const cls = typeof el.className === 'string' ? el.className.slice(0, 80) : '';
          const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
          offenders.push(
            `<${el.tagName.toLowerCase()}${testId ? ` data-testid="${testId}"` : ''}${cls ? ` class="${cls}"` : ''}> right=${Math.round(rect.right)} width=${Math.round(rect.width)} "${txt}"`
          );
        }
      }
    }
    return { scrollWidth, clientWidth, offenders: offenders.slice(0, 20) };
  });

  expect(
    measured.scrollWidth,
    `${label}: scrollWidth ${measured.scrollWidth} > clientWidth ${measured.clientWidth}; offenders:\n${measured.offenders.join('\n')}`
  ).toBeLessThanOrEqual(measured.clientWidth);
}

test.describe('Phones with double-size browser text (Equoria-kzp5o)', () => {
  test('Horse Trader does not scroll sideways at 320 px with double text', async ({ page }) => {
    await openAtTextSize(page, '/marketplace/horse-trader', 320, 32);
    await expect(page.getByTestId('horse-trader-page')).toBeVisible();
    await expect(page.getByTestId('price-balance-row')).toContainText('1,234,567 EQ');

    await expectNoHorizontalOverflow(page, 'Horse Trader 320px 200%');
  });

  for (const textSize of [16, 32]) {
    test(`Horse Trader Cost and Your balance do not touch at 320 px (${textSize} px text)`, async ({
      page,
    }) => {
      await openAtTextSize(page, '/marketplace/horse-trader', 320, textSize);
      const row = page.getByTestId('price-balance-row');
      await expect(row).toContainText('1,000 EQ');
      await expect(row).toContainText('1,234,567 EQ');

      const layout = await row.evaluate((container) => {
        const items = Array.from(container.children) as HTMLElement[];
        const rowBox = container.getBoundingClientRect();
        const clientWidth = document.documentElement.clientWidth;
        const boxes = items.map((el) => el.getBoundingClientRect());
        const currencies = Array.from(container.querySelectorAll('[data-testid="currency"]')).map(
          (el) => {
            // 4 = DOM text-node filter
            const walker = document.createTreeWalker(el, 4);
            const rects: DOMRect[] = [];
            let node: Node | null;
            while ((node = walker.nextNode())) {
              if (!node.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              rects.push(...Array.from(range.getClientRects()).filter((r) => r.width > 0));
            }
            const lines = new Set(rects.map((r) => Math.round(r.top))).size;
            return { text: el.textContent?.trim() ?? '', lines, rect: el.getBoundingClientRect() };
          }
        );
        return {
          count: items.length,
          clientWidth,
          rowBox: {
            left: rowBox.left,
            right: rowBox.right,
            top: rowBox.top,
            bottom: rowBox.bottom,
          },
          first: boxes[0]
            ? {
                left: boxes[0].left,
                right: boxes[0].right,
                top: boxes[0].top,
                bottom: boxes[0].bottom,
              }
            : null,
          second: boxes[1]
            ? {
                left: boxes[1].left,
                right: boxes[1].right,
                top: boxes[1].top,
                bottom: boxes[1].bottom,
              }
            : null,
          currencies,
        };
      });

      expect(layout.count, 'price-balance-row has Cost and Your balance items').toBe(2);
      const first = layout.first!;
      const second = layout.second!;

      // Both fit inside the price-balance row and the viewport.
      expect(first.left).toBeGreaterThanOrEqual(layout.rowBox.left - 1);
      expect(first.right).toBeLessThanOrEqual(
        Math.min(layout.rowBox.right, layout.clientWidth) + 1
      );
      expect(second.left).toBeGreaterThanOrEqual(layout.rowBox.left - 1);
      expect(second.right).toBeLessThanOrEqual(
        Math.min(layout.rowBox.right, layout.clientWidth) + 1
      );

      // Separated either vertically (wrapped) or horizontally (same line) with breathing room.
      const verticalGap = Math.max(second.top - first.bottom, first.top - second.bottom);
      const horizontalGap = Math.max(second.left - first.right, first.left - second.right);
      expect(
        Math.max(verticalGap, horizontalGap),
        `Cost (${JSON.stringify(first)}) and Your balance (${JSON.stringify(second)}) touch or overlap`
      ).toBeGreaterThanOrEqual(4);

      // Currency amounts never break across lines.
      expect(layout.currencies.length).toBe(2);
      for (const curr of layout.currencies) {
        expect(curr.lines, `Currency "${curr.text}" broke across lines`).toBe(1);
      }
    });
  }

  test('Market search does not scroll sideways at 320 px with double text', async ({
    page,
    phoneData,
  }) => {
    await openAtTextSize(page, '/marketplace/horses', 320, 32);
    await expect(page.getByTestId('horse-marketplace-page')).toBeVisible();
    await page.getByLabel('Search horses by name').fill(phoneData.listedHorseName);
    await expect(page.getByRole('link', { name: phoneData.listedHorseName })).toBeVisible({
      timeout: 15000,
    });

    await expectNoHorizontalOverflow(page, 'Market search (default) 320px 200%');

    await page.getByRole('button', { name: 'Advanced filters' }).click();
    await expect(page.getByLabel('Max Stud Fee (EQ)')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'Market search (advanced filters) 320px 200%');
  });

  test('My results does not scroll sideways at 320 px with double text', async ({
    page,
    phoneData,
  }) => {
    await openAtTextSize(page, '/competition-results', 320, 32);
    await expect(page.getByTestId('competition-results-page')).toBeVisible();
    await expect(
      page.getByTestId('result-card').filter({ hasText: phoneData.prize.showName })
    ).toBeVisible({ timeout: 20000 });

    await expectNoHorizontalOverflow(page, 'My results 320px 200%');
  });

  test('Prize celebration shows the whole six-digit prize amount at 320 px with double text', async ({
    page,
    phoneData,
  }) => {
    await openAtTextSize(page, '/competition-results', 320, 32);
    const card = page.getByTestId('result-card').filter({ hasText: phoneData.prize.showName });
    await expect(card).toBeVisible({ timeout: 20000 });
    await card.click();

    const modal = page.getByTestId('prize-notification-modal');
    await expect(modal).toBeVisible({ timeout: 15000 });
    const prizeMoney = modal.getByTestId('prize-money');
    await expect(prizeMoney).toContainText('125,000 EQ');
    await page.evaluate(() => document.fonts.ready);

    const check = await modal.evaluate((dialogEl) => {
      const moneyEl = dialogEl.querySelector('[data-testid="prize-money"]') as HTMLElement;
      const currencyEl =
        (moneyEl.querySelector('[data-testid="currency"]') as HTMLElement) ?? moneyEl;
      const textRectsOf = (root: Element): DOMRect[] => {
        // 4 = DOM text-node filter
        const walker = document.createTreeWalker(root, 4);
        const found: DOMRect[] = [];
        let node: Node | null;
        while ((node = walker.nextNode())) {
          if (!node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          found.push(
            ...Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
          );
        }
        return found;
      };
      const rects = textRectsOf(currencyEl);
      const lines = new Set(rects.map((r) => Math.round(r.top))).size;

      const textLeft = Math.min(...rects.map((r) => r.left));
      const textRight = Math.max(...rects.map((r) => r.right));
      const textTop = Math.min(...rects.map((r) => r.top));
      const textBottom = Math.max(...rects.map((r) => r.bottom));

      const dialogBox = dialogEl.getBoundingClientRect();
      let clipLeft = Math.max(0, dialogBox.left);
      let clipRight = Math.min(document.documentElement.clientWidth, dialogBox.right);
      for (
        let node: Element | null = currencyEl;
        node && node !== document.body;
        node = node.parentElement
      ) {
        const ox = getComputedStyle(node).overflowX;
        if (ox !== 'visible') {
          const box = node.getBoundingClientRect();
          clipLeft = Math.max(clipLeft, box.left);
          clipRight = Math.min(clipRight, box.right);
        }
      }

      // Scroll the prize amount into view inside the dialog before hit-testing.
      currencyEl.scrollIntoView({ block: 'center', inline: 'nearest' });
      const liveRects = textRectsOf(currencyEl);
      const liveLeft = Math.min(...liveRects.map((r) => r.left));
      const liveRight = Math.max(...liveRects.map((r) => r.right));
      const liveMidY =
        (Math.min(...liveRects.map((r) => r.top)) + Math.max(...liveRects.map((r) => r.bottom))) /
        2;

      const sampleXs = [
        liveLeft + 2,
        (liveLeft + liveRight) / 2,
        Math.max(liveLeft + 2, liveRight - 2),
      ];
      const coveredAt = sampleXs
        .map((x) => {
          const hit = document.elementFromPoint(x, liveMidY);
          const ok = Boolean(hit && (moneyEl.contains(hit) || hit.contains(moneyEl)));
          return ok
            ? null
            : `x=${Math.round(x)} hit=${hit ? `${hit.tagName}.${hit.className}` : 'null'}`;
        })
        .filter(Boolean);

      return {
        text: currencyEl.textContent?.trim() ?? '',
        lines,
        textLeft: Math.round(textLeft),
        textRight: Math.round(textRight),
        textTop: Math.round(textTop),
        textBottom: Math.round(textBottom),
        clipLeft: Math.round(clipLeft),
        clipRight: Math.round(clipRight),
        dialogLeft: Math.round(dialogBox.left),
        dialogRight: Math.round(dialogBox.right),
        coveredAt,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });

    expect(check.text).toBe('125,000 EQ');
    expect(check.lines, 'prize amount must stay on one line').toBe(1);
    expect(
      check.textLeft,
      `prize amount left ${check.textLeft} clipped by ${check.clipLeft}`
    ).toBeGreaterThanOrEqual(check.clipLeft - 1);
    expect(
      check.textRight,
      `prize amount right ${check.textRight} clipped by ${check.clipRight} (dialog ${check.dialogLeft}..${check.dialogRight})`
    ).toBeLessThanOrEqual(check.clipRight + 1);
    expect(check.coveredAt, 'prize amount is covered').toEqual([]);
    expect(check.scrollWidth, 'page scrolls sideways with prize modal open').toBeLessThanOrEqual(
      check.clientWidth
    );
  });

  test('Bank does not scroll sideways at 320 px with double text', async ({ page }) => {
    await openAtTextSize(page, '/bank', 320, 32);
    await expect(page.getByTestId('bank-page')).toBeVisible();
    const claimButton = page.getByTestId('claim-button');
    await expect(claimButton).toBeEnabled({ timeout: 15000 });

    await expectNoHorizontalOverflow(page, 'Bank 320px 200%');

    // The Collect button's label stays completely inside its own box.
    const claimFit = await claimButton.evaluate((btn) => {
      const box = btn.getBoundingClientRect();
      // 4 = DOM text-node filter
      const walker = document.createTreeWalker(btn, 4);
      const rects: DOMRect[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()).filter((r) => r.width > 0));
      }
      const textLeft = Math.min(...rects.map((r) => r.left));
      const textRight = Math.max(...rects.map((r) => r.right));
      return {
        boxLeft: Math.round(box.left),
        boxRight: Math.round(box.right),
        textLeft: Math.round(textLeft),
        textRight: Math.round(textRight),
      };
    });
    expect(claimFit.textLeft).toBeGreaterThanOrEqual(claimFit.boxLeft - 1);
    expect(claimFit.textRight).toBeLessThanOrEqual(claimFit.boxRight + 1);
  });

  for (const width of [320, 390]) {
    test(`Settings does not scroll sideways at ${width} px with double text`, async ({ page }) => {
      await openAtTextSize(page, '/settings', width, 32);
      await expect(page.getByTestId('settings-account')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Use a different address' })).toBeVisible({
        timeout: 15000,
      });

      await expectNoHorizontalOverflow(page, `Settings (default) ${width}px 200%`);

      await page.getByTestId('settings-show-password-form').click();
      await expect(page.getByTestId('settings-password-form')).toBeVisible();
      await expectNoHorizontalOverflow(page, `Settings (password form) ${width}px 200%`);

      await page.getByRole('button', { name: 'Use a different address' }).click();
      await expect(page.getByTestId('recovery-address-submit')).toBeVisible();
      await expectNoHorizontalOverflow(page, `Settings (recovery form) ${width}px 200%`);
    });
  }
});
