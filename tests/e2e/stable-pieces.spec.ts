/**
 * The last fixes to the stable page's pieces before they are put together
 * (Equoria-7ho8q.6.12): what only layout can show. The footer keeps clear of Tonight's
 * Care and Refine at the page's end, inside the game's real shell; the level mark
 * clears the portrait in very large text; the longest pill fits its arch; every
 * button of the find line is pressed whole on a small phone; and many barns leave the
 * first horses in sight.
 *
 * No page holds them yet, so this mounts them beside the public sign-in page.
 *
 * The shell's ground, changed by Equoria-7ho8q.6.15. Old: the plain night with its
 * sparkles is the ground of the shell. New: Stacey's painting lies behind the shell,
 * which has no ground of its own (Q-DESK-1217 A).
 */
import { test, expect, type Page } from '@playwright/test';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const day = 86_400_000;

function makeHorses(
  count: number,
  fields: (_index: number) => Record<string, unknown> = () => ({})
) {
  const today = new Date().toISOString();
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Horse ${index + 1}`,
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Morgan' },
    imageUrl: '/images/breeds/morgan/whitegrey.webp',
    displayedHealth: 'Good',
    vetHealth: 'Good',
    feedHealth: 'Good',
    lastFedDate: index % 3 ? today : new Date(Date.now() - 2 * day).toISOString(),
    lastGroomed: today,
    lastShod: today,
    lastVettedDate: today,
    ...fields(index),
  }));
}

/** Mounts one of the harnesses' pages at a screen's size. */
async function open(
  page: Page,
  screen: Screen,
  harness: 'careSideHarness' | 'stableCardHarness' | 'stableToolsHarness',
  mount: string,
  stable: object,
  link = ''
) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto(`/login${link}`);
  // The shell asks for the signed-in player's messages and bank; nobody is signed in.
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.abort());
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/${harness}.tsx').then((harness) =>
      harness.${mount}(${JSON.stringify(stable)}))`
  );
  if (mount !== 'mountInShell') {
    await page.evaluate(() => document.querySelector('[data-harness]')!.classList.add('app-shell'));
  }
  await expect(page.getByRole('heading', { level: 1, name: /Starlight Meadows/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** At the page's end: what the side panel does not own of its own ground, and what it hides. */
const endFaults = (page: Page, panel: string) =>
  page.evaluate((query) => {
    scrollTo(0, document.documentElement.scrollHeight);
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) found.push(`page slides: ${root.scrollWidth}`);
    const side = document.querySelector<HTMLElement>(query)!;
    const box = side.getBoundingClientRect();
    for (let down = 0.02; down < 1; down += 0.06) {
      for (const across of [0.03, 0.5, 0.9]) {
        const hit = document.elementFromPoint(
          box.left + box.width * across,
          box.top + box.height * down
        );
        if (!side.contains(hit)) found.push(`${hit?.className} lies over the panel`);
      }
    }
    const footer = document.querySelector('.full-width-shell footer')!;
    if (footer.getBoundingClientRect().top > innerHeight) found.push('the footer is not in sight');
    for (const part of footer.querySelectorAll<HTMLElement>('p, a')) {
      const words = document.createRange();
      words.selectNodeContents(part);
      const { left, right, top, bottom } = words.getBoundingClientRect();
      if (right > box.left) found.push(`under the panel: ${part.textContent}`);
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (part.matches('a') && !part.contains(hit))
        found.push(`${part.textContent} is under ${hit?.outerHTML.slice(0, 90)}`);
    }
    return found;
  }, panel);

const footerMargin = (page: Page) =>
  page.evaluate(
    () => getComputedStyle(document.querySelector('.full-width-shell footer')!).marginRight
  );

test.describe('the end of the page, in the real shell', () => {
  for (const screen of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 1280, height: 720 },
    { width: 1200, height: 800 },
  ]) {
    test(`the footer is clear of Tonight's Care and Refine at ${screenName(screen)}`, async ({
      page,
    }) => {
      await open(page, screen, 'careSideHarness', 'mountInShell', {
        horses: makeHorses(40),
        shows: [],
      });
      expect(await endFaults(page, '.care-side'), "Tonight's Care").toEqual([]);

      await page.getByRole('button', { name: /^Refine/ }).click();
      await expect(page.locator('.refine-board')).toBeVisible();
      expect(await endFaults(page, '.refine-board'), 'Refine').toEqual([]);
      await expect(page.locator('.care-side')).toHaveAttribute('inert', '');
      await page.keyboard.press('Escape');
      await expect(page.locator('.care-side')).not.toHaveAttribute('inert', '');

      await page.getByRole('button', { name: 'List view' }).click();
      await expect(page.locator('.care-side')).toHaveCount(0);
      expect(await footerMargin(page), 'the list has the whole width').toBe('0px');
    });
  }

  test('the footer keeps the whole width where nothing stands beside it', async ({ page }) => {
    await open(page, { width: 1024, height: 768 }, 'careSideHarness', 'mountInShell', {
      horses: makeHorses(12),
      shows: [],
    });
    expect(await footerMargin(page)).toBe('0px');
  });

  test("Stacey's painting of the stable lies behind the shell", async ({ page }) => {
    await open(page, { width: 1440, height: 900 }, 'careSideHarness', 'mountInShell', {
      horses: makeHorses(12),
      shows: [],
    });
    const shell = page.locator('.full-width-shell');
    const ground = await shell.evaluate((part) => getComputedStyle(part).backgroundImage);
    expect(ground).toBe('none');
    await expect(shell.getByTestId('page-background')).toHaveCSS(
      'background-image',
      /bg-stable\.webp/
    );
  });
});

test.describe('the name plate', () => {
  // Equoria-erliz: a named stable is renamed by the quill, which must not cost the
  // approved plate its height or push the name onto a second line.
  for (const width of [320, 340, 360, 390]) {
    test(`the quill takes no room from the plate at ${width} px`, async ({ page }) => {
      const stable = { horses: makeHorses(30), assignments: [] };
      await open(page, { width, height: 640 }, 'stableToolsHarness', 'mountStableTools', stable);
      const found = await page.evaluate(() => {
        const plate = document.querySelector('.stable-plate__body')!.getBoundingClientRect();
        const quill = document.querySelector('.stable-plate__rename')!;
        const pill = document.querySelector('.stable-plate__fed')!;
        const at = (part: Element, dx: number, dy: number) => {
          const box = part.getBoundingClientRect();
          const x = box.left + box.width / 2 + dx;
          return part.contains(document.elementFromPoint(x, box.top + box.height / 2 + dy));
        };
        const missed: string[] = [];
        for (const dx of [-20, 0, 20]) {
          for (const dy of [-34, -14, 4]) {
            if (!at(quill, dx, dy)) missed.push(`quill ${dx}, ${dy}`);
          }
        }
        // The pill under it keeps its own presses.
        for (const dy of [-10, 0, 10]) if (!at(pill, 0, dy)) missed.push(`pill 0, ${dy}`);
        return { height: plate.height, missed };
      });
      expect(found).toEqual({ height: 84, missed: [] });
    });
  }

  for (const screen of [
    { width: 390, height: 844 },
    { width: 390, height: 844, text: 24 },
    { width: 390, height: 844, text: 32 },
    { width: 320, height: 568, text: 32 },
  ]) {
    test(`the quill stands clear of the count at ${screenName(screen)}`, async ({ page }) => {
      const stable = { horses: makeHorses(30), assignments: [] };
      await open(page, screen, 'stableToolsHarness', 'mountStableTools', stable);
      const gap = await page.evaluate(() => {
        const drawn = document.querySelector('.stable-plate__rename path')!;
        const count = document.querySelector('.stable-plate__count')!;
        return count.getBoundingClientRect().top - drawn.getBoundingClientRect().bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
    });
  }

  const measure = (page: Page) =>
    page.evaluate(() => {
      const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
      const [picture, level, name, plate] = [
        box('.stable-plate__portrait img'),
        box('.stable-plate__level'),
        box('.stable-plate__name'),
        box('.stable-plate__body'),
      ];
      return {
        size: [picture.width, picture.height],
        covers: picture.bottom - level.top,
        toName: name.top - level.bottom,
        offCenter: Math.abs((picture.left + picture.right - level.left - level.right) / 2),
        hangsOut: Math.max(plate.left - level.left, level.right - plate.right),
      };
    });

  for (const screen of [
    { width: 320, height: 568, text: 32 },
    { width: 390, height: 844, text: 32 },
  ]) {
    test(`the level stands under the portrait at ${screenName(screen)}`, async ({ page }) => {
      const stable = { horses: makeHorses(4), trainable: {} };
      await open(page, screen, 'stableCardHarness', 'mountStableCards', stable);
      const plate = await measure(page);
      expect(plate.size).toEqual([64, 64]);
      expect(plate.covers).toBeLessThanOrEqual(0);
      expect(plate.toName).toBeGreaterThanOrEqual(0);
      expect(plate.offCenter).toBeLessThanOrEqual(1);
      expect(plate.hangsOut).toBeLessThanOrEqual(0);
    });
  }

  test('at 320 px and normal text it hangs on the portrait, as drawn', async ({ page }) => {
    const stable = { horses: makeHorses(4), trainable: {} };
    const screen = { width: 320, height: 568 };
    await open(page, screen, 'stableCardHarness', 'mountStableCards', stable);
    const plate = await measure(page);
    expect(plate.size).toEqual([64, 64]);
    expect(plate.covers).toBeGreaterThan(4);
    expect(plate.offCenter).toBeLessThanOrEqual(1);
  });
});

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
  { width: 320, height: 568 },
]) {
  test(`"Foaling Imminent" fits the foot of the arch at ${screenName(screen)}`, async ({
    page,
  }) => {
    const horses = makeHorses(12, () => ({
      breedingState: 'inFoal',
      inFoalSinceDate: new Date(Date.now() - 8 * day).toISOString(),
    }));
    await open(page, screen, 'stableCardHarness', 'mountStableCards', { horses, trainable: {} });
    const pills = await page.evaluate(() =>
      [...document.querySelectorAll('.stable-card__pill')].map((pill) => {
        const box = pill.getBoundingClientRect();
        const arch = pill.closest('.stable-card__frame')!.getBoundingClientRect();
        return {
          words: pill.textContent,
          left: box.left - arch.left,
          right: arch.right - box.right,
          lines: box.height,
        };
      })
    );
    expect(pills).toHaveLength(12);
    for (const pill of pills) {
      expect(pill.words).toBe('Foaling Imminent');
      expect(pill.left).toBeGreaterThanOrEqual(0);
      expect(pill.right).toBeGreaterThanOrEqual(0);
      expect(pill.lines).toBeLessThan(28);
    }
  });
}

for (const width of [320, 340, 360, 390]) {
  test(`every tab and tool is pressed whole, all across, at ${width} px`, async ({ page }) => {
    const stable = { horses: makeHorses(30), assignments: [] };
    await open(page, { width, height: 640 }, 'stableToolsHarness', 'mountStableTools', stable);
    const missed = await page.evaluate(() => {
      const found: string[] = [];
      for (const press of document.querySelectorAll<HTMLElement>(
        '.stable-bar button, .stable-bar input'
      )) {
        const box = press.getBoundingClientRect();
        if (!box.width) continue;
        const middle = box.top + box.height / 2;
        for (const across of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          for (const down of [-21, 0, 21]) {
            const hit = document.elementFromPoint(box.left + box.width * across, middle + down);
            const label = press.closest('label');
            if (!press.contains(hit) && !(label && label.contains(hit))) {
              found.push(`${press.textContent || press.className} at ${across}, ${down}`);
            }
          }
        }
      }
      return found;
    });
    expect(missed).toEqual([]);
  });
}

test('many barns on a phone: title and count share a line, and a horse is in sight', async ({
  page,
}) => {
  const barns = Array.from({ length: 24 }, (_, index) => ({
    id: index + 1,
    name: index ? `Hill Barn ${index}` : 'Moonlit Broodmares',
    isActive: index === 1,
    horses: [],
  }));
  const stable = {
    horses: makeHorses(30),
    assignments: [],
    barns: { slots: 25, horses: [{ id: 1, name: 'Horse 1', customBarnId: null }], barns },
  };
  const screen = { width: 390, height: 844 };
  await open(page, screen, 'stableToolsHarness', 'mountStableTools', stable);
  const at = await page.evaluate(() => {
    const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
    return {
      title: box('.stable-barns__title'),
      words: box('.stable-barns__words'),
      row: box('.stable-barns').height,
      horse: box('main ul li').top,
      menu: box('[data-harness] nav[aria-label="Primary navigation"]').top,
    };
  });
  const middle = (at.words.top + at.words.bottom) / 2;
  expect(middle).toBeGreaterThan(at.title.top);
  expect(middle).toBeLessThan(at.title.bottom);
  expect(at.row).toBeLessThan(150);
  // The name and the head of the first horse, not only the top edge of its card.
  expect(at.menu - at.horse).toBeGreaterThan(130);
});
