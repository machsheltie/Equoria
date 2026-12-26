/**
 * The page's code comes down beside the sign-in check, not after it (Equoria-h7c4n).
 *
 * The real sign-in answer is held back, never made up, so the order is certain and not a
 * matter of speed. A signed-out visitor still never sees a game page: every state of the
 * document is looked at, not only the last one.
 *
 * The last part plays the built game: only there does a page wait for its stylesheets
 * and report one that is missing, so the dev server cannot show a fault in that.
 */
import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

test.describe('the built game', () => {
  // One worker for all of them, so a laptop builds the game once.
  test.describe.configure({ mode: 'default' });

  let dist = path.resolve('frontend/dist');
  let ownBuild = '';

  test.beforeAll(() => {
    test.setTimeout(240_000);
    // The E2E job has just built this very commit. Elsewhere a dist folder may be old.
    if (process.env.CI && fs.existsSync(path.join(dist, 'index.html'))) return;
    dist = ownBuild = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-built-game-'));
    execSync(`npx vite build --outDir "${dist}" --emptyOutDir --logLevel error`, {
      cwd: path.resolve('frontend'),
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: '' },
    });
  });
  test.afterAll(() => {
    if (ownBuild) fs.rmSync(ownBuild, { recursive: true, force: true });
  });

  /** The built files at the game's own address; its API calls still go to the real server. */
  async function playBuiltGame(page: Page) {
    await page.route(
      ({ pathname, port }) => port === '3000' && !pathname.startsWith('/api/'),
      async (route) => {
        const file = path.join(dist, decodeURIComponent(new URL(route.request().url()).pathname));
        const found = fs.existsSync(file) && fs.statSync(file).isFile();
        await route.fulfill({ path: found ? file : path.join(dist, 'index.html') });
      }
    );
  }

  const builtPages = [
    {
      name: 'stable',
      address: () => '/',
      shown: '.stable-page',
      code: 'StablePage',
      css: 'StablePage',
    },
    {
      name: 'horse',
      address: () => `/horses/${process.env.E2E_TEST_HORSE_ID}`,
      shown: '[data-testid="horse-detail-overview"]',
      code: 'HorseDetailPage',
      css: 'horsePage',
    },
    {
      name: 'shows',
      address: () => '/competitions',
      shown: '[data-testid="tab-ridden"]',
      code: 'CompetitionBrowserPage',
      css: 'horsePage',
    },
  ];

  for (const { name, address, shown, code, css } of builtPages) {
    const stylesheet = new RegExp(`/assets/${css}-[^/]*\\.css$`);

    test(`the ${name} page waits for a slow stylesheet`, async ({ page }) => {
      await playBuiltGame(page);
      let release = () => {};
      const until = new Promise<void>((resolve) => (release = resolve));
      let held = 0;
      await page.route(stylesheet, async (route) => {
        held += 1;
        await until;
        await route.fallback();
      });
      const signIn = await holdSignIn(page);
      const codeCame = page.waitForResponse((response) =>
        new RegExp(`/assets/${code}-[^/]*\\.js$`).test(response.url())
      );
      await page.goto(address(), { waitUntil: 'commit' });
      await codeCame; // before any sign-in answer
      await expect(page.getByTestId('protected-route-loading')).toBeVisible();
      signIn.release();
      // React keeps the waiting card in the document, hidden, until the page is ready.
      await expect(page.getByTestId('protected-route-loading')).toBeHidden();
      // Signed in and the code is here: only the stylesheet is still out.
      await page.waitForTimeout(2000);
      expect(held).toBe(1);
      await expect(page.locator(shown)).toHaveCount(0);
      await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
      release();
      await expect(page.locator(shown).first()).toBeVisible();
    });

    test(`the ${name} page without its stylesheet reloads once, then says the stable has been updated`, async ({
      page,
    }) => {
      await playBuiltGame(page);
      let asked = 0;
      await page.route(stylesheet, async (route) => {
        asked += 1;
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' });
      });
      await page.goto(address(), { waitUntil: 'commit' });
      await expect.poll(() => asked).toBe(2); // the quiet reload is used up
      await expect(page.getByText('The stable has been updated')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
      await expect(page.locator(shown)).toHaveCount(0);
      expect(asked).toBe(2);
    });
  }
});
