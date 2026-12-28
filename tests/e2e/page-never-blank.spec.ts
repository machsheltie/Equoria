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

test('a page whose code never comes says so, and Try Again loads it', async ({ page }) => {
  await stablePageApp(page, answers());
  const code = await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(words(page)).toBeVisible(longWait);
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
  await expect(words(page)).toBeVisible(longWait);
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
  await expect(words(page)).toBeVisible(longWait);
  isMissing = false;
  await page.getByRole('link', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
  // Gone with the game's start, also once its time has passed.
  await page.waitForTimeout(16_000);
  await expect(words(page)).toHaveCount(0);
});
