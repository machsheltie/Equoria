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

async function open(page: Page, path: string, ready: string, screen: Screen): Promise<void> {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  // Nothing glides, so a box can be measured as soon as the key is up.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text } });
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
