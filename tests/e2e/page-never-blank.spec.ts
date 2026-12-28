/**
 * A page that cannot be shown says so and offers Try Again; it is never only the sky
 * (Equoria-f0wo0). The real game in a real browser: only the server's answers are given,
 * and one answer or one file of the game is held back, as a server that has gone quiet
 * would hold it.
 */
import { test, expect, type Page, type Route } from '@playwright/test';
import { answersOf, stablePageApp } from './helpers/stablePageApp';

test.use({ storageState: { cookies: [], origins: [] } });
// Each waits out the time the game gives a page before it speaks.
test.describe.configure({ timeout: 90_000 });

const horse = {
  id: 1,
  name: 'Horse 1',
  sex: 'Mare',
  ageYears: 6,
  breed: { id: 1, name: 'Morgan' },
  displayedHealth: 'Good',
  breedingState: 'breedable',
};
const answers = () => answersOf({ horses: [horse] });

/** The stable page's own code, asked for only when the page is wanted. */
const pageCode = /\/src\/pages\/stable\/StablePage\.tsx/;
/** The game's first file: without it nothing of the game runs. */
const gameStart = /\/src\/main\.tsx/;

const words = (page: Page) => page.getByText('This page is taking too long');
const stableCard = (page: Page) => page.locator('.stable-card');
/** Longer than the game waits before it says a page is slow. */
const longWait = { timeout: 40_000 };

/**
 * One card for every page that cannot be shown (index.html): the same size, in the
 * middle, its words and Try Again in Stacey's fonts, and no picture.
 */
async function expectCard(page: Page, title: string) {
  const card = page.locator('.wait-card');
  await expect(card.getByRole('heading', { name: title })).toBeVisible(longWait);
  await expect(card.locator('svg, img')).toHaveCount(0);
  await expect
    .poll(() =>
      card.evaluate((element) => {
        const look = (part: string) => {
          const style = getComputedStyle(element.querySelector(part)!);
          const family = style.fontFamily.replace(/"/g, '');
          return `${family}; ${style.fontWeight} ${style.fontSize} ${style.color}`;
        };
        const box = element.getBoundingClientRect();
        // The faces the browser has really fetched, not only the ones asked for.
        const loaded = [...document.fonts]
          .filter((face) => face.status === 'loaded')
          .map((face) => `${face.family.replace(/"/g, '')} ${face.weight}`);
        return {
          title: look('h1'),
          words: look('p'),
          action: look('a, button'),
          width: Math.round(box.width),
          isCentred:
            Math.abs(box.x + box.width / 2 - document.documentElement.clientWidth / 2) < 2 &&
            Math.abs(box.y + box.height / 2 - document.documentElement.clientHeight / 2) < 2,
          loaded,
        };
      })
    )
    .toEqual({
      title: 'Basteleur Moonlight, Georgia, serif; 400 26px rgb(243, 227, 179)',
      words: 'Proda Sans, system-ui, sans-serif; 400 17px rgb(220, 230, 247)',
      action: 'Proda Sans, system-ui, sans-serif; 600 16px rgb(10, 14, 26)',
      width: 416,
      isCentred: true,
      loaded: expect.arrayContaining([
        'Basteleur Moonlight 400',
        'Proda Sans 400',
        'Proda Sans 600',
      ]),
    });
}

/** Holds back every request for `address` until it is let go. */
async function hold(page: Page, address: RegExp) {
  const held: Route[] = [];
  let isHolding = true;
  await page.route(address, (route) => {
    if (isHolding) held.push(route);
    else return route.fallback();
  });
  return {
    /** Later requests go through; those already held stay held. */
    stop: () => {
      isHolding = false;
    },
    /** Those already held go through too. */
    release: async () => {
      isHolding = false;
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
  };
}

/**
 * The browser's Stop button, a moment after the next `event`. A navigation must be
 * ended before the page it was leaving can be looked at again.
 */
const stopAfter = (page: Page, event: 'storage' | 'click') =>
  page.evaluate((name) => {
    const stop = () => setTimeout(() => window.stop(), 500);
    window.addEventListener(name, stop, { once: true, capture: true });
  }, event);

test('a page whose code never comes says so, and Try Again loads it', async ({ page }) => {
  await stablePageApp(page, answers());
  const code = await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expectCard(page, 'This page is taking too long');
  code.stop();
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
  await expect(words(page)).toHaveCount(0);
});

test('a page that is only slow arrives by itself after saying so', async ({ page }) => {
  await stablePageApp(page, answers());
  const code = await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(words(page)).toBeVisible(longWait);
  await code.release();
  await expect(stableCard(page)).toBeVisible(longWait);
  await expect(words(page)).toHaveCount(0);
});

test('a sign-in check that never answers says so, and Try Again asks again', async ({ page }) => {
  const given = answers();
  let isQuiet = true;
  await stablePageApp(page, {
    ...given,
    '/auth/profile': (route) => (isQuiet ? undefined : given['/auth/profile'](route)),
  });
  await page.goto('/');
  await expectCard(page, 'This page is taking too long');
  isQuiet = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
});

test('a game that never starts still says so, and Try Again starts it', async ({ page }) => {
  await stablePageApp(page, answers());
  let isMissing = true;
  await page.route(gameStart, (route) =>
    isMissing ? route.abort('connectionrefused') : route.fallback()
  );
  await page.goto('/');
  await expectCard(page, 'This page is taking too long');
  isMissing = false;
  await page.getByRole('link', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
  // Gone with the game's start, also once its time has passed.
  await page.waitForTimeout(16_000);
  await expect(words(page)).toHaveCount(0);
});

test('a page hidden for another player, left waiting, offers Try Again and stays hidden', async ({
  page,
  context,
}) => {
  const given = answers();
  const theirs = answersOf({ horses: [horse], user: { id: 'player-2' } });
  let isTheirs = false;
  await stablePageApp(page, {
    ...given,
    '/auth/profile': (route) => (isTheirs ? theirs : given)['/auth/profile'](route),
    '/training/trainable/player-2': given['/training/trainable/player-1'],
  });
  await page.goto('/');
  await expect(stableCard(page)).toBeVisible(longWait);

  // Another tab of this browser names another player, the start page is too slow, and
  // the wait is ended as the browser's Stop button ends it: the old page stays.
  const other = await context.newPage();
  await other.route('**/elsewhere', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Elsewhere</p>' })
  );
  await other.goto('/elsewhere');
  const start = await hold(page, /^https?:\/\/[^/]+\/$/);
  const stopped = () =>
    page.waitForEvent('requestfailed', (request) => request.isNavigationRequest());
  isTheirs = true;
  // The in-game Reduced Motion switch must not stop the card from coming.
  await page.evaluate(() => (document.documentElement.dataset.reducedMotion = 'true'));
  await stopAfter(page, 'storage');
  const firstWait = stopped();
  await other.evaluate(() => localStorage.setItem('equoria:signedInPlayer', 'player-2'));
  await page.bringToFront();
  await firstWait;

  const root = page.locator('html');
  const title = page.getByText('This page stopped loading');
  const retry = page.getByRole('button', { name: 'Try Again' });
  await expect(root).toHaveAttribute('data-hide-page', 'true');
  // At first only the night sky.
  await expect(stableCard(page)).toBeHidden();
  await expect(title).toBeHidden();
  await expect(retry).toBeHidden();

  await expectCard(page, 'This page stopped loading');
  await expect(page.locator('.wait-screen')).toHaveCSS('animation-delay', '5s');
  await expect(root).toHaveAttribute('data-reduced-motion', 'true');
  await expect(stableCard(page)).toBeHidden();

  // Pressing it asks again; when that is too slow as well, the old page stays hidden.
  await stopAfter(page, 'click');
  const secondWait = stopped();
  await retry.click();
  await secondWait;
  await expect(root).toHaveAttribute('data-hide-page', 'true');
  await expect(stableCard(page)).toBeHidden();
  await expect(title).toBeVisible();

  start.stop();
  await retry.click();
  await expect(stableCard(page)).toBeVisible(longWait);
  await expect(root).not.toHaveAttribute('data-hide-page', 'true');
  await expect(page.locator('.wait-card')).toHaveCount(0);
});
