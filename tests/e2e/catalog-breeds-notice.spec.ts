/**
 * "The breeds could not be read" may come seconds after the page (Equoria-aqxv4.7). One
 * press on Buy pays, so the notice must not push the horse in the ring down under a finger.
 *
 * Only a real browser lays the page out. No page holds the parts yet, so this mounts the
 * real ones beside the public sign-in page and answers their calls here.
 */
import { test, expect } from '@playwright/test';
import { screenName, setTextSize, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const screens: Screen[] = [
  { width: 320, height: 640 },
  { width: 320, height: 640, text: 32 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

const horse = {
  id: 100007,
  name: 'Dancing Lantern',
  breed: 'American Saddlebred',
  age: 9,
  sex: 'Mare',
  color: 'Bay',
  owner: { username: 'Brackenfield' },
  sire: null,
  dam: null,
  isOwnHorse: false,
  isShortlisted: false,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  imageUrl: null,
  sale: { price: 6700 },
  stud: null,
};

for (const screen of screens) {
  test(`aqxv4.7: the breeds notice moves nothing and can be pressed at ${screenName(screen)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    if (screen.text) await setTextSize(page, screen.text);
    await page.goto('/login');
    let fail = () => {};
    const failed = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/v1/breeds') await failed;
      return route.fulfill({ status: 400, json: { success: false, message: 'none' } });
    });
    // A string, so the test runner leaves the import for the browser and Vite.
    await page.evaluate(
      `import('/src/components/marketplace/__tests__/breedsNoticeHarness.tsx').then((harness) =>
        harness.mountStrip(${JSON.stringify(horse)}))`
    );
    const buy = page.getByRole('button', { name: /^Buy for/ });
    await expect(buy).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const before = await buy.boundingBox();

    fail();
    const notice = page.getByRole('alert').filter({ hasText: 'The breeds could not be read.' });
    await expect(notice).toBeVisible();
    expect(await buy.boundingBox()).toEqual(before);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(sideways).toBeLessThanOrEqual(0);
    // A trial press fails when anything lies over the button.
    await page.getByRole('button', { name: 'Read the breeds again' }).click({ trial: true });

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Close this notice' }).click();
    await expect(notice).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await buy.boundingBox()).toEqual(before);
  });
}
