/**
 * The keyboard's place is never under a bar (Equoria-15h6t; WCAG 2.4.11).
 *
 * The top bar is pinned over the page and the ribbon (on a horse page, the
 * action bar above it) is fixed over its foot. The page only made room for them
 * at its two ends, so Tab could leave a control mid-page behind the ribbon,
 * Shift+Tab could leave one behind the top bar, and "Skip to main content" put
 * the page's title partly under it.
 *
 * Every control a player meets with Tab and Shift+Tab is measured against the
 * bars as they stand on the screen, on real pages, at three widths and a phone
 * held sideways, at normal and double text size (the browser's own setting, so
 * rem and em both follow it).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import {
  removeSeededPrizeResult,
  seedPrizeResult,
  type SeededPrizeResult,
} from './fixtures/prizeHistory';

const test = base.extend<object, { player: SeededPlayerSession }>({
  player: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ player }, use) => {
    await use(player.storageStatePath);
  },
});

interface Screen {
  width: number;
  height: number;
  text: number;
}

const screens: Screen[] = [
  { width: 320, height: 568 },
  { width: 375, height: 664 },
  { width: 1280, height: 650 },
  { width: 667, height: 375 },
].flatMap((size) => [16, 32].map((text) => ({ ...size, text })));

const screenName = ({ width, height, text }: Screen) => `${width}x${height}, ${text} px text`;

const pages = [
  { name: 'Bank', path: () => '/bank', ready: '[data-testid="claim-button"]' },
  { name: 'Stable', path: () => '/stable', ready: 'main [role="tabpanel"] img' },
  {
    name: 'horse page',
    path: (player: SeededPlayerSession) => `/horses/${player.starterHorseId}`,
    ready: '[data-testid="contextual-bottom-actions"] button',
  },
  { name: 'Guide', path: () => '/guide', ready: '.guide-section' },
  { name: 'Settings', path: () => '/settings', ready: 'main input, main [role="switch"]' },
];

async function useScreen(page: Page, screen: Screen): Promise<void> {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  // Nothing glides, so a box can be measured as soon as the key is up.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text } });
}

async function open(page: Page, path: string, ready: string, screen: Screen): Promise<void> {
  await useScreen(page, screen);
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator(ready).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settled(page);
}

/** Wait until the page has kept its height and place for half a second. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = '';
        let still = 0;
        const tick = () => {
          const now = `${window.scrollY} ${document.documentElement.scrollHeight}`;
          still = now === last ? still + 1 : 0;
          last = now;
          if (still >= 30) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
}

interface Stop {
  /** Null where the keyboard is on no control (the end of the page). */
  id: string | null;
  /** How the bars are in the way of it; empty when it is seen. */
  problem: string;
}

/** Where the focused control stands against the bars. */
async function focusedStop(page: Page): Promise<Stop> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return { id: null, problem: '' };
    const marked = window as unknown as { focusCount?: number };
    element.dataset.focusId ??= String((marked.focusCount = (marked.focusCount ?? 0) + 1));
    const label = (element.getAttribute('aria-label') ?? element.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const id = `${element.dataset.focusId} ${element.tagName.toLowerCase()} "${label}"`;

    const header = document.querySelector('.equoria-top-hud')!;
    const ribbon = document.querySelector('.equoria-bottom-ribbon')!;
    const actions = document.querySelector('[data-testid="contextual-bottom-actions"]');
    if ([header, ribbon, actions].some((bar) => bar?.contains(element))) return { id, problem: '' };
    // What is itself fixed to the screen (the skip link) lies over the bars.
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') return { id, problem: '' };
    }

    const top = header.getBoundingClientRect().bottom;
    const bottom = Math.min(
      ribbon.getBoundingClientRect().top,
      actions?.getBoundingClientRect().top ?? window.innerHeight
    );
    const box = element.getBoundingClientRect();
    const under = Math.max(0, top - box.top);
    const behind = Math.max(0, box.bottom - bottom);
    // Competition results' filter box sticks too (Equoria-lmcnc): what is neither
    // in it nor around it (the tab panel) must not be under it.
    const filters = document
      .querySelector('[data-testid="filter-status"]')
      ?.closest('.glass-panel');
    if (filters && !filters.contains(element) && !element.contains(filters)) {
      const over = filters.getBoundingClientRect();
      const across = Math.min(box.right, over.right) - Math.max(box.left, over.left);
      const down = Math.min(box.bottom, over.bottom) - Math.max(box.top, over.top);
      if (across > 0.5 && down > 0.5) {
        return { id, problem: `${id}: ${down.toFixed(0)} px under the filter box` };
      }
    }
    // Half a pixel is rounding. A control taller than the space between the
    // bars cannot clear both: it must fill at least half of that space.
    const room = bottom - top;
    const seen = Math.min(box.bottom, bottom) - Math.max(box.top, top);
    const covered = box.height <= room ? under > 0.5 || behind > 0.5 : seen < room / 2;
    return {
      id,
      problem: covered
        ? `${id}: ${under.toFixed(0)} px under the top bar, ${behind.toFixed(0)} px behind the ` +
          `ribbon or action bar (${box.height.toFixed(0)} px tall, ${room.toFixed(0)} px free)`
        : '',
    };
  });
}

/** Press the key until the keyboard leaves the page; every covered control on the way. */
async function walk(page: Page, key: 'Tab' | 'Shift+Tab'): Promise<string[]> {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let press = 0; press < 400; press += 1) {
    await page.keyboard.press(key);
    const { id, problem } = await focusedStop(page);
    if (id === null || seen.has(id)) break;
    seen.add(id);
    if (problem) problems.push(`${key} ${problem}`);
  }
  expect(seen.size, `${key} met no controls`).toBeGreaterThan(5);
  return problems;
}

test.describe('Tab and Shift+Tab never leave a control under a bar (Equoria-15h6t)', () => {
  for (const screen of screens) {
    for (const { name, path, ready } of pages) {
      test(`${name} at ${screenName(screen)}`, async ({ page, player }, testInfo) => {
        test.setTimeout(120_000);
        await open(page, path(player), ready, screen);

        const forward = await walk(page, 'Tab');
        const backward = await walk(page, 'Shift+Tab');
        await page.screenshot({ path: testInfo.outputPath('after-walk.png') });

        expect([...forward, ...backward]).toEqual([]);
      });
    }
  }
});

/** The filter box over the results sticks only where the screen has room (Equoria-lmcnc). */
test.describe('Competition results keep the keyboard’s place in sight (Equoria-lmcnc)', () => {
  const seeded: SeededPrizeResult[] = [];
  // Enough cards that the page scrolls well past the filter box.
  test.beforeAll(async ({ player }) => {
    for (let count = 0; count < 12; count += 1) {
      seeded.push(await seedPrizeResult(player.starterHorseId, player.userId));
    }
  });
  test.afterAll(async () => {
    for (const result of seeded.splice(0)) await removeSeededPrizeResult(result);
  });

  const resultScreens: Screen[] = [
    { width: 390, height: 664 },
    { width: 1366, height: 650 },
  ].flatMap((size) => [16, 32].map((text) => ({ ...size, text })));
  const card = '[data-testid="result-card"]';

  /** Her first win is celebrated over the page, once, and holds the keyboard until it goes. */
  async function openResults(page: Page, screen: Screen): Promise<void> {
    await open(page, '/competition-results', card, screen);
    await expect(page.getByTestId('cinematic-moment-overlay')).toHaveCount(0);
    await settled(page);
  }

  for (const screen of resultScreens) {
    test(`Tab and Shift+Tab at ${screenName(screen)}`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await openResults(page, screen);

      const forward = await walk(page, 'Tab');
      const backward = await walk(page, 'Shift+Tab');
      await page.screenshot({ path: testInfo.outputPath('after-walk.png') });

      expect([...forward, ...backward]).toEqual([]);
    });
  }

  test('on a wide screen the filter box stays just under the top bar', async ({ page }) => {
    await openResults(page, { width: 1366, height: 650, text: 16 });
    const gap = () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-testid="filter-status"]')!
            .closest('.glass-panel')!
            .getBoundingClientRect().top -
          document.querySelector('.equoria-top-hud')!.getBoundingClientRect().bottom
      );
    // Scroll until the box's own place is under the bar, but not the whole list.
    await page.evaluate(() => {
      const list = document.querySelector('[data-testid="competition-results-list"]')!;
      window.scrollBy(0, list.getBoundingClientRect().top + 100);
    });
    await settled(page);
    expect(Math.abs(await gap())).toBeLessThanOrEqual(1);
  });
});

test.describe('Skip to main content shows the whole title (Equoria-15h6t)', () => {
  for (const screen of screens) {
    test(`Bank and Guide at ${screenName(screen)}`, async ({ page }, testInfo) => {
      for (const path of ['/bank', '/guide']) {
        await open(page, path, 'main h1', screen);
        await page.keyboard.press('Tab');
        await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#main-content$/);
        await settled(page);
        await page.screenshot({
          path: testInfo.outputPath(`skip-${path.slice(1)}.png`),
        });

        const under = await page.evaluate(
          () =>
            document.querySelector('.equoria-top-hud')!.getBoundingClientRect().bottom -
            document.querySelector('main h1')!.getBoundingClientRect().top
        );
        expect.soft(under, `${path}: title under the top bar, px`).toBeLessThanOrEqual(0.5);
      }
    });
  }
});

/** A focused control that leaves the page where it was: the bar is already on screen. */
test.describe('Reaching the top bar does not move the page (Equoria-15h6t)', () => {
  for (const screen of screens) {
    test(`at ${screenName(screen)}`, async ({ page }) => {
      await open(page, '/guide', '.guide-section', screen);
      await page.evaluate(() => {
        document
          .querySelector<HTMLElement>('main :is(a[href], button, summary)')!
          .focus({ preventScroll: true });
        window.scrollTo(0, 1500);
      });
      const before = await page.evaluate(() => window.scrollY);
      for (let press = 0; press < 3; press += 1) {
        await page.keyboard.press('Shift+Tab');
        expect(
          await page.evaluate(
            () => !!document.activeElement?.closest('[data-testid="main-navigation"]')
          )
        ).toBe(true);
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
      }
    });
  }
});

/** The page's own room is the only room: a linked chapter lands just below the bar. */
test.describe('A linked chapter lands just below the top bar (Equoria-15h6t)', () => {
  for (const screen of screens) {
    test(`at ${screenName(screen)}`, async ({ page }, testInfo) => {
      await open(page, '/guide#your-stable', '#your-stable-title', screen);
      await page.screenshot({ path: testInfo.outputPath('chapter.png') });
      const gap = await page.evaluate(
        () =>
          document.querySelector('#your-stable')!.getBoundingClientRect().top -
          document.querySelector('.equoria-top-hud')!.getBoundingClientRect().bottom
      );
      // A scroll stops on a whole pixel.
      expect(gap).toBeGreaterThanOrEqual(10.5);
      expect(gap).toBeLessThanOrEqual(13.5);
    });
  }
});

/**
 * Until its own font arrives, the bar stands in a fallback one. Where that is a
 * wide one (DejaVu Sans on Linux; Verdana has the same widths) the coins and
 * the buttons need two rows at 320 px, and one row less once the font is there.
 * A chapter that landed below the taller bar must not be left short of it. The
 * font is held back here until the chapter has landed.
 */
test.describe('A bar that loses a row after a chapter has landed (Equoria-15h6t)', () => {
  /** Opens the chapter in the wide fallback font; the call it returns lets the font through. */
  async function landBeforeTheFont(page: Page, screen: Screen): Promise<() => Promise<void>> {
    await useScreen(page, screen);
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/fonts/proda-sans-600.woff2', async (route) => {
      await released;
      await route.continue();
    });
    await page.addInitScript(() => {
      document.addEventListener(
        'readystatechange',
        () =>
          document.documentElement.style.setProperty(
            '--font-body',
            "'Proda Sans', Verdana, 'DejaVu Sans', sans-serif"
          ),
        { once: true }
      );
    });
    await page.goto('/guide#your-stable', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#your-stable-title')).toBeFocused();
    await settled(page);
    return async () => {
      release();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await settled(page);
    };
  }

  const measure = (page: Page) =>
    page.evaluate(() => {
      const bar = document.querySelector('.equoria-top-hud')!.getBoundingClientRect();
      const chapter = document.querySelector('#your-stable')!.getBoundingClientRect().top;
      return { bar: bar.height, chapter, gap: chapter - bar.bottom };
    });

  for (const text of [16, 32]) {
    const screen = { width: 320, height: 568, text };

    test(`the chapter moves up with it at ${screenName(screen)}`, async ({ page }) => {
      const letFontIn = await landBeforeTheFont(page, screen);
      const before = await measure(page);
      expect(before.gap).toBeGreaterThanOrEqual(10.5);

      await letFontIn();
      const after = await measure(page);
      expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
      expect(after.gap).toBeGreaterThanOrEqual(10.5);
      expect(after.gap).toBeLessThanOrEqual(13.5);
    });

    test(`a player who has read on stays there at ${screenName(screen)}`, async ({ page }) => {
      const letFontIn = await landBeforeTheFont(page, screen);
      await page.mouse.move(160, 350);
      await page.mouse.wheel(0, 300);
      await expect.poll(async () => (await measure(page)).gap).toBeLessThan(-200);
      await settled(page);
      const before = await measure(page);

      await letFontIn();
      const after = await measure(page);
      expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
      expect(after.gap, 'not brought back to the heading').toBeLessThan(-100);
    });
  }
});

/**
 * The Horse Roster's scroll margins count only its own pinned rail; the bars are
 * the page's room (navigation.css), and must not be added twice. Going along the
 * Ledger's horses brings the board back to somewhere from flush under the rail to
 * flush above the ribbon (which of the two depends on how far the browser scrolled
 * first), as the bars and the rail are measured on the screen. The
 * Ledger is on no live page yet (Equoria-1sx3d.9), so its own
 * harness mounts it over a page of the shell, as roster-ledger.spec.ts does.
 */
test.describe('The Horse Ledger is not given the bars twice (Equoria-15h6t)', () => {
  const horses = Array.from({ length: 40 }, (_, index) => ({
    id: index + 1,
    name: `Horse ${index + 1}`,
    ageYears: 7,
    sex: 'Mare',
    displayedHealth: 'Good',
    feedHealth: 'Good',
  }));

  interface Place {
    top: number;
    /** Its top when it stands flush under the rail, and flush above the ribbon. */
    flush: [number, number];
  }

  /** Where the board stands after each Tab that had to bring it back into view. */
  async function ledgerPlaces(page: Page, screen: Screen, shell: boolean): Promise<Place[]> {
    await open(page, '/bank', 'main h1', screen);
    if (!shell) {
      await page.evaluate(() =>
        document.querySelector('.app-shell')!.classList.remove('app-shell')
      );
    }
    // A string, so the test runner leaves the import for the browser and Vite.
    await page.evaluate(
      `import('/src/pages/stable-roster/__tests__/rosterHarness.tsx').then((harness) =>
        harness.mountRosterLedger(${JSON.stringify({ horses, trainable: {} })}))`
    );
    await expect(page.getByRole('table', { name: 'Horse ledger' })).toBeVisible();
    // Page above and below, so that the board can be scrolled half out of sight.
    await page.evaluate(() => {
      const harness = document.querySelector('[data-harness]')!;
      for (const where of ['prepend', 'append'] as const) {
        const room = document.createElement('div');
        room.style.height = '1000px';
        harness[where](room);
      }
    });
    await settled(page);

    const inARow = () =>
      page.evaluate(() => !!document.activeElement?.closest('.roster-ledger tbody'));
    for (let press = 0; press < 40 && !(await inARow()); press += 1) {
      await page.keyboard.press('Tab');
    }
    expect(await inARow(), 'the keyboard reaches a horse').toBe(true);

    const places: Place[] = [];
    for (const push of [-200, 200, -200, 200]) {
      await page.evaluate((by) => window.scrollBy(0, by), push);
      await settled(page);
      await page.keyboard.press('Tab');
      expect(await inARow()).toBe(true);
      await settled(page);
      places.push(
        await page.evaluate(() => {
          const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
          const rail = document.querySelector('.roster-pinned')!;
          const isPinned = getComputedStyle(rail).position === 'sticky';
          const underRail =
            box('.roster-pin-probe').bottom + (isPinned ? box('.roster-pinned').height : 0);
          const ribbon = [...document.querySelectorAll('[data-harness] > div')].find(
            (each) => getComputedStyle(each).position === 'fixed'
          )!;
          const board = box('.roster-ledger');
          return {
            top: Math.round(board.top),
            flush: [underRail, ribbon.getBoundingClientRect().top - board.height],
          };
        })
      );
    }
    return places;
  }

  for (const screen of [
    { width: 375, height: 664, text: 16 },
    { width: 375, height: 664, text: 32 },
    { width: 1280, height: 650, text: 16 },
  ]) {
    test(`at ${screenName(screen)}`, async ({ page }) => {
      const alone = (await ledgerPlaces(page, screen, false)).map(({ top }) => top);
      const places = await ledgerPlaces(page, screen, true);
      const inShell = places.map(({ top }) => top);

      // The page's own small gap may show; a bar counted twice is 70 px or more.
      const highest = Math.min(...alone) - 13;
      const lowest = Math.max(...alone) + 13;
      expect(
        inShell.filter((top) => top < highest || top > lowest),
        `board tops ${inShell} in the shell, ${alone} without its room`
      ).toEqual([]);
      // The same, against the bars themselves: each is counted, and only once.
      expect(
        places.filter(
          ({ top, flush }) => top < Math.min(...flush) - 13 || top > Math.max(...flush) + 13
        ),
        'board tops out of reach of flush'
      ).toEqual([]);
    });
  }
});
