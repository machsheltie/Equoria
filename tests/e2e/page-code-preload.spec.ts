/**
 * The page's code comes down beside the sign-in check, not after it (Equoria-h7c4n).
 *
 * The real sign-in answer is held back, never made up, so the order is certain and not a
 * matter of speed. A signed-out visitor still never sees a game page: every state of the
 * document is looked at, not only the last one.
 */
import { test, expect, type Page } from '@playwright/test';

const profile = '**/api/v1/auth/profile*';

/** Holds every sign-in answer until released. */
async function holdSignIn(page: Page) {
  let release = () => {};
  const until = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  await page.route(profile, async (route) => {
    asked += 1;
    await until;
    await route.continue();
  });
  return { release, asked: () => asked };
}

for (const [address, file] of [
  ['/', 'pages/stable/StablePage'],
  ['/stable', 'pages/stable/StablePage'],
  ['/horses/1', 'pages/HorseDetailPage'],
  ['/competitions', 'pages/CompetitionBrowserPage'],
] as const) {
  test(`at ${address} the page's code is asked for while the sign-in check still waits`, async ({
    page,
  }) => {
    const signIn = await holdSignIn(page);
    const code = page.waitForRequest((request) => request.url().includes(file), {
      timeout: 20_000,
    });
    await page.goto(address, { waitUntil: 'commit' });
    await code;
    await expect.poll(signIn.asked).toBeGreaterThan(0);
    // Still only the waiting card: the code is here, the page is not.
    await expect(page.getByTestId('protected-route-loading')).toBeVisible();
    signIn.release();
    await expect(page.getByTestId('protected-route-loading')).toHaveCount(0);
    await expect(page.getByTestId('bottom-nav-home')).toBeVisible();
  });
}

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const address of ['/', '/horses/1', '/competitions']) {
    test(`${address} ends on Log In, never shows the game and asks for none of its things`, async ({
      page,
    }) => {
      const asked: string[] = [];
      page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (/^\/api\/v1\/(horses|custom-barns|competition)/.test(pathname)) asked.push(pathname);
      });
      await page.addInitScript(() => {
        const seen = ((window as unknown as { gameSeen: string[] }).gameSeen = [] as string[]);
        new MutationObserver(() => {
          const game = document.querySelector(
            '.app-shell, .stable-page, [data-testid="bottom-nav"]'
          );
          if (game) seen.push(game.className);
        }).observe(document, { childList: true, subtree: true });
      });
      const signIn = await holdSignIn(page);
      await page.goto(address, { waitUntil: 'commit' });
      await expect(page.getByTestId('protected-route-loading')).toBeVisible();
      await page.waitForLoadState('load'); // time enough for the early code to arrive
      signIn.release();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.locator('#email')).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { gameSeen: string[] }).gameSeen)
      ).toEqual([]);
      expect(asked).toEqual([]);
    });
  }
});
