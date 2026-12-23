/**
 * The Horse Roster's Ledger in a real browser (Equoria-1sx3d.7): what only layout
 * can show. The page is never wider than the screen, every horse can be reached
 * wherever the columns are pushed, and a focused heading is seen whole.
 *
 * The Ledger is on no live page yet (Equoria-1sx3d.9 puts it on /stable), so the
 * spec opens the public sign-in page and mounts the real frame and Ledger beside
 * it with rosterLedgerHarness.tsx from the roster's __tests__ folder. No route
 * is added for it.
 */
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const statNames = [
  ...['precision', 'strength', 'speed', 'agility', 'intelligence'],
  ...['stamina', 'balance', 'flexibility', 'obedience', 'focus'],
];

function makeStable(count: number, { gaps = false } = {}) {
  const today = new Date().toISOString();
  const horses = Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    // With gaps: every third horse has no training answer, every fourth no facts
    // for the far columns, and every fifth is in Bad health.
    const inBadHealth = gaps && id % 5 === 0;
    const noFacts = gaps && id % 4 === 0;
    return {
      id,
      name: `Horse ${id}`,
      breed: noFacts ? undefined : { id: 3, name: 'American Saddlebred' },
      ageYears: 7,
      sex: 'Mare',
      displayedHealth: inBadHealth ? 'Bad' : 'Good',
      feedHealth: inBadHealth ? 'Bad' : 'Good',
      lastFedDate: today,
      lastShod: today,
      lastGroomed: today,
      lastVettedDate: today,
      breedingState: 'breedable',
      temperament: noFacts ? undefined : 'Spirited',
      phenotype: noFacts ? undefined : { colorName: 'Blood Bay', shade: 'standard' },
      totalEarnings: noFacts ? undefined : id * 100,
      ...Object.fromEntries(statNames.map((stat) => [stat, id % 90])),
    };
  });
  const trainable = Object.fromEntries(
    horses
      .filter(({ id }) => !gaps || id % 3 !== 0)
      .map(({ id }) => [id, { age: 7, canTrain: true }])
  );
  return { horses, trainable };
}

interface Screen {
  width: number;
  height: number;
  /** The player's text size in the browser, in px; 16 is normal. */
  text?: number;
}

const screenName = ({ width, text = 16 }: Screen) => `${width} px, ${text} px text`;

/**
 * The browser's own text size, so that rem and em both follow it, as for a
 * player. Only Chromium can be told; elsewhere the page's own size is set.
 */
async function setTextSize(page: Page, px: number) {
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: px, fixed: 13 } });
    return;
  }
  await page.addInitScript((size) => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = `${size}px`;
    });
  }, px);
}

async function openLedger(page: Page, stable: ReturnType<typeof makeStable>, screen: Screen) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.goto('/login');
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable-roster/__tests__/rosterLedgerHarness.tsx').then((harness) =>
      harness.mountRosterLedger(${JSON.stringify(stable)}))`
  );
  await expect(page.getByRole('table', { name: 'Horse ledger' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test.describe('the page is no wider than the screen', () => {
  const screens: Screen[] = [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 375, height: 667, text: 32 },
    { width: 1280, height: 800 },
  ];
  for (const screen of screens) {
    test(`with unknown values and horses in Bad health, at ${screenName(screen)}`, async ({
      page,
    }) => {
      await openLedger(page, makeStable(50, { gaps: true }), screen);
      await expect(page.getByText('not known yet').first()).toBeAttached();

      const size = await page.evaluate(() => {
        const { scrollWidth, scrollHeight, clientWidth } = document.documentElement;
        const content = document.querySelector('[data-harness]')!.getBoundingClientRect();
        return { scrollWidth, scrollHeight, clientWidth, pageEnd: content.bottom + scrollY };
      });
      expect.soft(size.scrollWidth, 'page width').toBeLessThanOrEqual(size.clientWidth);
      // Nothing below the Ledger either: the rows scroll inside it.
      expect
        .soft(size.scrollHeight, 'page height')
        .toBeLessThanOrEqual(Math.max(screen.height, Math.ceil(size.pageEnd) + 1));
    });
  }
});

test.describe('all 300 horses can be reached', () => {
  const screens: Screen[] = [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 375, height: 667, text: 32 },
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
    { width: 1280, height: 800, text: 32 },
    { width: 1440, height: 900 },
  ];
  for (const screen of screens) {
    test(`wherever the columns are pushed, at ${screenName(screen)}`, async ({ page }) => {
      test.setTimeout(90_000);
      await openLedger(page, makeStable(300), screen);
      const scroll = page.getByRole('region', { name: 'Horse ledger' });
      const rows = page.locator('.roster-ledger__row');

      for (const column of ['Horse', 'Speed', 'Earnings']) {
        for (const side of [0, 0.5, 1]) {
          const where = `${column}, pushed ${side * 100}% sideways`;
          // A new order starts again at the top with a hundred rows.
          await page.getByRole('button', { name: column, exact: true }).press('Enter');
          await expect(rows, where).toHaveCount(100);
          await scroll.evaluate((box, part) => {
            box.scrollLeft = (box.scrollWidth - box.clientWidth) * part;
          }, side);

          await expect
            .poll(
              async () => {
                await scroll.evaluate((box) => {
                  box.scrollTop = box.scrollHeight;
                });
                return rows.count();
              },
              { message: where, timeout: 10_000 }
            )
            .toBe(300);
        }
      }
    });
  }
});

test.describe('a focused heading is seen whole', () => {
  const screens: Screen[] = [
    { width: 320, height: 568 },
    { width: 320, height: 568, text: 26 },
    { width: 375, height: 667, text: 26 },
    { width: 375, height: 667, text: 32 },
    { width: 390, height: 844, text: 26 },
    { width: 390, height: 844, text: 32 },
  ];
  for (const screen of screens) {
    test(`going along them with Tab, at ${screenName(screen)}`, async ({ page }) => {
      await openLedger(page, makeStable(3), screen);
      const headings = page.locator('.roster-ledger__sort');
      const count = await headings.count();
      await headings.first().focus();

      const cut: string[] = [];
      for (let index = 1; index < count; index += 1) {
        await page.keyboard.press('Tab');
        await expect(headings.nth(index)).toBeFocused();
        const over = await headings.nth(index).evaluate((button) => {
          const box = button.closest<HTMLElement>('.roster-ledger__scroll')!;
          const horse = box.querySelector('.roster-ledger__heading--horse')!;
          const heading = button.getBoundingClientRect();
          const right = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
          return {
            name: button.textContent,
            left: horse.getBoundingClientRect().right - heading.left,
            right: heading.right - right,
          };
        });
        // Half a pixel is rounding.
        if (over.left > 0.5 || over.right > 0.5) {
          cut.push(`${over.name}: ${over.left.toFixed(1)} left, ${over.right.toFixed(1)} right`);
        }
      }
      expect(cut).toEqual([]);
    });
  }
});

test.describe('the Bad health sentence covers no other words', () => {
  // A short name beside a long breed and a long Breeding answer: other cells
  // stand taller than the horse's own.
  function makeTallLine() {
    const { horses, trainable } = makeStable(2);
    const longAgo = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
    const ash = {
      ...horses[0],
      name: 'Ash',
      breed: { id: 4, name: 'Kentucky Mountain Saddle Horse' },
      displayedHealth: 'Bad',
      feedHealth: 'Bad',
      breedingState: 'inFoal',
      inFoalSinceDate: longAgo,
    };
    return { horses: [ash, { ...horses[1], name: 'Birch' }], trainable };
  }

  const screens: Screen[] = [375, 1280].flatMap((width) =>
    [16, 20, 32].map((text) => ({ width, height: width === 375 ? 667 : 800, text }))
  );
  for (const screen of screens) {
    test(`in a line with taller cells, at ${screenName(screen)}`, async ({ page }, testInfo) => {
      await openLedger(page, makeTallLine(), screen);
      await expect(page.getByText('In Foal, foaling imminent')).toBeVisible();
      await page.locator('.roster-ledger').evaluate((ledger) => ledger.scrollIntoView());
      await page.screenshot({ path: testInfo.outputPath('bad-health.png') });

      const textNodes = 4; // the walker's text-only filter
      const covered = await page.evaluate((textOnly) => {
        const sentence = document.querySelector('.roster-ledger__bad-health')!;
        const line = sentence.closest('tr')!;
        const warning = sentence.getBoundingClientRect();
        const found: string[] = [];
        // Half a pixel is rounding.
        if (warning.bottom > line.getBoundingClientRect().bottom + 0.5) {
          found.push('runs into the next line');
        }
        const texts = document.createTreeWalker(line, textOnly);
        for (let text = texts.nextNode(); text; text = texts.nextNode()) {
          if (sentence.contains(text) || text.parentElement!.closest('.roster-spoken')) continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          // Height only: the sentence stays put while columns pass sideways.
          const over = Math.max(...[...range.getClientRects()].map((r) => r.bottom)) - warning.top;
          if (over > 0.5) found.push(`${text.textContent}: ${over.toFixed(1)} px`);
        }
        return found;
      }, textNodes);
      expect(covered).toEqual([]);
    });
  }
});
