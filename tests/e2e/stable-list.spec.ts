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

test.use({
  storageState: { cookies: [], origins: [] },
  // With scroll bars that take room, as on Windows. Playwright hides them, and with
  // them everything they push out of sight (Equoria-7ho8q.6.8 review-1).
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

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
      headingBottom: box(board.querySelector('.roster-ledger__heading')!).bottom,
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

/** One horse in Bad health, whose sentence runs the width of the list. */
function oneInBadHealth(count: number) {
  const stable = makeStable(count);
  Object.assign(stable.horses[1], { displayedHealth: 'Bad', feedHealth: 'Bad' });
  return stable;
}

/** How far the list goes sideways, the width of its scroll bar, and the edge's shade. */
const sideways = (page: Page) =>
  list(page).evaluate((box) => ({
    over: box.scrollWidth - box.clientWidth,
    bar: (box as HTMLElement).offsetWidth - box.clientWidth,
    shaded: box.closest('.roster-ledger')!.hasAttribute('data-more-right'),
  }));

test.describe('a horse in Bad health brings no sideways scroll bar', () => {
  for (const screen of computers.slice(0, 3)) {
    test(`at ${screenName(screen)}`, async ({ page }) => {
      await openRosterHarness(page, screen, 'mountStableList', oneInBadHealth(60));
      await expect(page.locator('.roster-ledger__bad-health')).toBeVisible();
      const { over, bar, shaded } = await sideways(page);
      expect(bar, 'the scroll bar takes room').toBeGreaterThan(0);
      expect(over).toBe(0);
      expect(shaded, 'no column is out of sight').toBe(false);
    });
  }

  test('also when the scroll bar comes later', async ({ page }) => {
    await openRosterHarness(
      page,
      { width: 1280, height: 1000 },
      'mountStableList',
      oneInBadHealth(12)
    );
    await expect(page.locator('.roster-ledger__bad-health')).toBeVisible();
    expect(await sideways(page)).toEqual({ over: 0, bar: 0, shaded: false });
    await page.setViewportSize({ width: 1280, height: 600 });
    await expect.poll(async () => (await sideways(page)).bar).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const { over, shaded } = await sideways(page);
        return { over, shaded };
      })
      .toEqual({ over: 0, shaded: false });
  });
});

test('eight-figure earnings stay apart from Focus on a small laptop', async ({ page }) => {
  const stable = makeStable(60);
  stable.horses.forEach((horse) =>
    Object.assign(horse, { focus: 1871, totalEarnings: 12_345_678 })
  );
  await openRosterHarness(page, computers[0], 'mountStableList', stable);
  const apart = await page
    .locator('.roster-ledger__row')
    .first()
    .evaluate((row) => {
      const words = [...row.querySelectorAll('.roster-ledger__words')].slice(-2).map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect();
      });
      return words[1].left - words[0].right;
    });
  // Clearly wider than the space between two figures.
  expect(apart).toBeGreaterThanOrEqual(8);
  expect((await sideways(page)).over).toBe(0);
});

test('the arch shows the head, whichever way the painting looks, and holds it still', async ({
  page,
}) => {
  const breeds = [
    ...['Arabian', 'Lusitano', 'Morgan', 'American Bashkir Curly', 'American Cream Draft'],
    ...['American Saddlebred', 'Friesian', 'Thoroughbred'],
  ];
  const stable = makeStable(breeds.length);
  stable.horses.forEach((horse, index) =>
    Object.assign(horse, { breed: { id: index + 1, name: breeds[index] } })
  );
  await openRosterHarness(page, computers[0], 'mountStableList', stable);
  const pictures = page.locator('.roster-ledger__night img');
  await expect(pictures).toHaveCount(breeds.length);
  await expect
    .poll(() =>
      pictures.evaluateAll((all) =>
        all.every((each) => (each as HTMLImageElement).naturalWidth > 0)
      )
    )
    .toBe(true);
  const headAt = () =>
    pictures.evaluateAll((all) =>
      all.map((each) => {
        const arch = each.parentElement!.getBoundingClientRect();
        const picture = each.getBoundingClientRect();
        // The painting reaches past the arch at the tail; its other end is the head's.
        return arch.left - picture.left > picture.right - arch.right ? 'right' : 'left';
      })
    );
  const painted = breeds.map((_, index) => (index < 5 ? 'left' : 'right'));
  expect(await headAt()).toEqual(painted);

  // Bringing a picture into view, or marking text past it, must not move it in its arch.
  const moved = await pictures.evaluateAll((all) => {
    const placeOf = (each: Element) => {
      const arch = each.parentElement!.getBoundingClientRect();
      const { x, y } = each.getBoundingClientRect();
      return { x: x - arch.x, y: y - arch.y };
    };
    return all.map((each) => {
      const before = placeOf(each);
      each.scrollIntoView({ block: 'center', inline: 'center' });
      const after = placeOf(each);
      return Math.round(Math.hypot(after.x - before.x, after.y - before.y));
    });
  });
  expect(moved).toEqual(breeds.map(() => 0));
});

test.describe('for a finger', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [
    [390, 844],
    [1024, 768],
    [1280, 800],
  ]) {
    test(`every heading and name is at least 44 px each way, at ${width} px`, async ({ page }) => {
      await openRosterHarness(page, { width, height }, 'mountStableList', oneInBadHealth(20));
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      const small = await page
        .locator('.roster-ledger__sort, .roster-ledger__link')
        .evaluateAll((controls) =>
          controls
            .map((control) => ({
              name: control.textContent,
              width: control.getBoundingClientRect().width,
              height: control.getBoundingClientRect().height,
            }))
            .filter((size) => size.width < 43.99 || size.height < 43.99)
        );
      expect(small).toEqual([]);
    });
  }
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
