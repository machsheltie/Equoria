/**
 * The stable page's list view in a real browser (Equoria-7ho8q.6.8): what only
 * layout can show. The board stands between the name plate and the bottom menu with
 * nothing under either, a laptop shows all 20 columns, and the keyboard never stops
 * at something covered. The menu is the real one, measured where it is drawn.
 *
 * No live page has the list before Equoria-7ho8q.6.9, so it is mounted beside the
 * sign-in page, as in roster-ledger.spec.ts.
 */
import { test, expect, type Page } from '@playwright/test';
import { makeStable, openRosterHarness, screenName, type Screen } from './helpers/rosterPage';

test.use({ storageState: { cookies: [], origins: [] } });

const computers: Screen[] = [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const others: Screen[] = [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 320, height: 568 },
  { width: 1280, height: 720, text: 24 },
  { width: 390, height: 844, text: 32 },
];

const list = (page: Page) => page.getByRole('region', { name: 'Horse ledger' });

async function openList(page: Page, screen: Screen, count = 60) {
  await openRosterHarness(page, screen, 'mountStableList', makeStable(count, { gaps: true }));
  await expect(page.getByRole('table', { name: 'Horse ledger' })).toBeVisible();
}

/** Measured on the screen; the menu's top is that of its highest part. */
function measure(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const menu = document.querySelector('[data-harness] .equoria-bottom-ribbon-wrap')!;
    const parts = [...menu.querySelectorAll('*')].map(box).filter((b) => b.width && b.height);
    const board = document.querySelector('.roster-ledger')!;
    const scroll = board.querySelector('.roster-ledger__scroll')!;
    const rows = [...board.querySelectorAll('.roster-ledger__row')];
    const { scrollWidth, clientWidth } = document.documentElement;
    return {
      menuTop: Math.min(...parts.map((b) => b.top)),
      rowBottom: box(document.querySelector('[data-harness-row]')!).bottom,
      board: { top: box(board).top, bottom: box(board).bottom },
      headingBottom: box(board.querySelector('thead')!).bottom,
      lastRow: box(rows[rows.length - 1]).bottom,
      wholeRows: rows.filter((row) => box(row).bottom <= box(scroll).bottom + 0.5).length,
      sideways: scroll.scrollWidth - scroll.clientWidth,
      pageOver: scrollWidth - clientWidth,
    };
  });
}

test.describe('nothing stands under the menu', () => {
  for (const screen of [...computers, ...others]) {
    test(`at ${screenName(screen)} by ${screen.height}`, async ({ page }, testInfo) => {
      await openList(page, screen);
      await page.screenshot({ path: testInfo.outputPath('list.png') });
      const first = await measure(page);
      expect.soft(first.pageOver, 'page wider than the screen').toBeLessThanOrEqual(0);

      // To the end of the page, and of the list inside it.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await list(page).evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      const end = await measure(page);
      expect.soft(end.board.bottom, 'the board').toBeLessThanOrEqual(end.menuTop);
      expect.soft(end.lastRow, 'the last horse').toBeLessThanOrEqual(end.menuTop);
      expect.soft(end.board.top, 'under the pinned row').toBeGreaterThanOrEqual(end.rowBottom - 1);
      await page.screenshot({ path: testInfo.outputPath('list-end.png') });
    });
  }
});

test.describe('on a computer', () => {
  for (const screen of computers) {
    test(`all 20 columns are in sight, at ${screenName(screen)}`, async ({ page }) => {
      await openList(page, screen);
      await expect(page.getByRole('columnheader')).toHaveCount(20);
      const { sideways, board, menuTop, wholeRows } = await measure(page);
      expect(sideways).toBeLessThanOrEqual(0);
      // No page scroll is needed to see it whole, and it uses the room there is.
      expect(board.bottom).toBeLessThanOrEqual(menuTop);
      expect(menuTop - board.bottom).toBeLessThan(24);
      expect(wholeRows).toBeGreaterThanOrEqual(8);
    });
  }

  test('it gives way when a line comes in above it', async ({ page }) => {
    await openList(page, computers[0]);
    await page.locator('[data-harness-row]').evaluate((row) => {
      row.style.height = '120px';
    });
    await expect
      .poll(async () => {
        const { board, menuTop } = await measure(page);
        return board.bottom <= menuTop && menuTop - board.bottom < 24;
      })
      .toBe(true);
  });
});

test('the horses stay at the left and the headings at the top', async ({ page }) => {
  await openList(page, { width: 390, height: 844 });
  const horse = page.locator('.roster-ledger__horse').nth(20);
  const heading = page.locator('.roster-ledger__heading--horse');
  const [left, top] = await heading.evaluate((each) => {
    const { x, y } = each.getBoundingClientRect();
    return [x, y];
  });
  await list(page).evaluate((box) => box.scrollTo(500, 600));
  await expect.poll(() => list(page).evaluate((box) => box.scrollLeft)).toBe(500);
  expect((await horse.boundingBox())?.x).toBeCloseTo(left, 0);
  expect((await heading.boundingBox())?.y).toBeCloseTo(top, 0);
});

test.describe('the keyboard never stops at something covered', () => {
  const screens: Screen[] = [
    computers[0],
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 1280, height: 720, text: 24 },
  ];
  for (const screen of screens) {
    test(`down the list and back, at ${screenName(screen)}`, async ({ page }) => {
      test.setTimeout(90_000);
      await openList(page, screen, 40);
      await page.locator('.roster-ledger__sort').first().focus();
      const covered: string[] = [];
      const check = async () => {
        const at = await page.evaluate(() => {
          const focused = document.activeElement!;
          const { top, bottom } = focused.getBoundingClientRect();
          return {
            name: focused.textContent!,
            inList: !!focused.closest('.roster-ledger'),
            isHeading: !!focused.closest('thead'),
            top,
            bottom,
          };
        });
        if (!at.inList) return;
        const { rowBottom, headingBottom, menuTop } = await measure(page);
        const above = at.isHeading ? rowBottom : Math.max(rowBottom, headingBottom);
        // Half a pixel is rounding.
        if (at.top < above - 0.5) covered.push(`${at.name}: ${above - at.top} px above`);
        if (at.bottom > menuTop + 0.5) covered.push(`${at.name}: under the menu`);
      };
      for (let press = 0; press < 59; press += 1) {
        await page.keyboard.press('Tab');
        await check();
      }
      await expect(page.locator('.roster-ledger__link').last()).toBeFocused();
      for (let press = 0; press < 59; press += 1) {
        await page.keyboard.press('Shift+Tab');
        await check();
      }
      expect(covered).toEqual([]);
    });
  }
});
