/**
 * An open tab belongs to the player it was opened by, also when another player signs
 * in in the next tab (Equoria-111ea).
 *
 * Real log-in page, server and database, real tabs of one browser. One test keeps the
 * browser's own message about the change from the first tab, to stand for a tab that
 * missed it; no request or answer is touched.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';
import { openConnection } from './fixtures/connection';

const firstCoins = '734,512';
const secondCoins = '291,846';

const test = base.extend<{ first: SeededPlayerSession; second: SeededPlayerSession }>({
  // Empty jar: these players sign in themselves.
  storageState: { cookies: [], origins: [] },
  // Per test: one of them collects this week's pay.
  first: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 734_512, 0);
    await use(player);
    await player.context.close();
  },
  second: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 291_846, 0);
    await use(player);
    await player.context.close();
  },
});
test.setTimeout(120_000);

const coins = (page: Page) => page.getByTestId('coins-display');
const collect = (page: Page) => page.getByRole('button', { name: /^Collect [\d,]+ EQ$/ });

async function signIn(page: Page, player: SeededPlayerSession, shown: string) {
  await page.goto('/login');
  await logIn(page, player, shown);
}

/** On the login page that is already open. */
async function logIn(page: Page, player: SeededPlayerSession, shown: string) {
  await page.locator('#email').fill(player.email);
  await page.locator('#password').fill('Password123!');
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  await expect(coins(page)).toHaveText(`${shown} EQ`);
}

async function openBank(page: Page) {
  await page.goto('/bank');
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  await expect(collect(page)).toBeEnabled();
}

/** The browser's own message about a change of player never reaches this tab. */
const missChanges = (page: Page) =>
  page.addInitScript(() =>
    window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true)
  );

/** Every page the tab opens from now on. */
function watchLoads(page: Page) {
  const loads: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      loads.push(new URL(request.url()).pathname);
    }
  });
  return loads;
}

test('another player signs in in the next tab: the open tab becomes theirs, untouched', async ({
  page,
  context,
  first,
  second,
}) => {
  await signIn(page, first, firstCoins);
  await openBank(page);
  const loads = watchLoads(page);

  await signIn(await context.newPage(), second, secondCoins);

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await expect(page.getByText(firstCoins)).toHaveCount(0);
  expect(loads).toEqual(['/']);
});

// Only the full Chromium browser can restore the queued wizard on Back.
const keptPageTest = test.extend({
  launchOptions: async ({ browserName, launchOptions }, use) =>
    use(
      browserName === 'chromium'
        ? {
            ...launchOptions,
            channel: 'chromium',
            ignoreDefaultArgs: ['--disable-back-forward-cache'],
          }
        : launchOptions
    ),
});

keptPageTest(
  'a retained wizard leaves the new player’s progress alone while the reload waits',
  async ({ browser, browserName, baseURL, first, second }) => {
    const connection = await openConnection();
    const context = await browser.newContext({ baseURL, proxy: { server: connection.url } });
    const position = (page: Page) =>
      page.evaluate(
        () =>
          (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation
            .currentEntry.index
      );
    try {
      // Vite's live socket prevents restoration, and WebKit sends its handshake
      // to the HTTP proxy as a relative URL. The built game has no Vite socket.
      await context.routeWebSocket(/.*/, () => {});
      const page = await context.newPage();

      // The wizard asks for the catalog only while the profile has not yet said that the
      // dressing room is shut (Equoria-gjkrh). So she comes to it straight from her log-in,
      // inside the game, with that profile answer still on its way.
      const nobody = page.waitForResponse('**/api/v1/auth/profile');
      await page.goto('/login');
      expect((await nobody).status()).toBe(401);
      const profile = connection.holdNextAnswer('/api/v1/auth/profile');
      const catalog = connection.holdNextAnswer('/api/v1/avatar/catalog');
      await logIn(page, first, firstCoins);
      await profile.arrived;
      await page.evaluate(() => {
        window.history.pushState({}, '', '/onboarding');
        window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
      });
      await catalog.arrived;
      // From here the catalog is the only answer the wizard waits for.
      const hers = page.waitForResponse('**/api/v1/auth/profile');
      profile.release();
      const { user } = (await (await hers).json()).data;
      expect(user).toMatchObject({ id: first.userId, avatarRoomOpen: false });

      // Only full Chromium keeps this in-flight page on Back. Playwright's
      // Firefox and WebKit discard it. In those runners retain the wizard by
      // signing in through a second document sharing the tab's sessionStorage.
      const wizard = browserName === 'chromium' ? await position(page) : null;
      const login = page.frameLocator('iframe[name="otherPlayer"]');
      if (wizard === null) {
        await page.evaluate(() => {
          const frame = document.createElement('iframe');
          frame.name = 'otherPlayer';
          frame.src = '/login';
          document.body.append(frame);
        });
        await login.locator('#email').fill(second.email);
        await login.locator('#password').fill('Password123!');
      }
      await page.evaluate(() => {
        window.addEventListener('pageshow', (event) => {
          if (event.persisted) sessionStorage.setItem('spec:restored', location.pathname);
        });
        // Stop the held navigation after the wizard's three-second Continue has resumed.
        const observer = new MutationObserver(() => {
          if (document.documentElement.dataset.hidePage !== 'true') return;
          observer.disconnect();
          const progress = document.querySelector('[aria-label="Onboarding progress"]');
          sessionStorage.setItem('spec:stepAtHide', progress?.getAttribute('aria-valuenow') ?? '');
          setTimeout(() => window.stop(), 4000);
        });
        observer.observe(document.documentElement, { attributeFilter: ['data-hide-page'] });
      });
      const next = page.getByTestId('onboarding-next');
      await next.click();
      await expect(next).toBeDisabled();
      expect(await page.evaluate(() => sessionStorage.getItem('equoria:rosterOwner'))).toBe(
        first.userId
      );
      if (wizard !== null) {
        await openBank(page);
        await page.getByTestId('logout-button').click();
        await page.waitForURL('**/login');
        await signIn(page, second, secondCoins);
      }

      const held = connection.holdNextAnswer(wizard !== null ? '/onboarding' : '/');
      try {
        if (wizard !== null) {
          const back = wizard - (await position(page));
          expect(back).toBeLessThan(0);
          await page.evaluate((by) => void setTimeout(() => history.go(by), 0), back);
        } else {
          await login.getByRole('button', { name: 'Enter', exact: true }).click();
        }
        await held.arrived;
        catalog.release();
        if (wizard !== null) {
          expect(await page.evaluate(() => sessionStorage.getItem('spec:restored'))).toBe(
            '/onboarding'
          );
        }
        // The old Continue must really have resumed before we inspect the tab.
        await expect
          .poll(() =>
            page.evaluate(() => ({
              address: location.pathname,
              stepAtHide: sessionStorage.getItem('spec:stepAtHide'),
              hidden: document.documentElement.dataset.hidePage,
              progress: document
                .querySelector('[aria-label="Onboarding progress"]')
                ?.getAttribute('aria-valuenow'),
              owner: sessionStorage.getItem('equoria:rosterOwner'),
              step: sessionStorage.getItem('equoria-onboarding-step'),
            }))
          )
          .toEqual({
            address: '/onboarding',
            stepAtHide: '1',
            hidden: 'true',
            progress: '2',
            owner: second.userId,
            step: null,
          });
      } finally {
        held.release();
        catalog.release();
      }
    } finally {
      await context.close();
      await connection.close();
    }
  }
);

test('a stopped navigation leaves the previous page hidden and offers Try Again after five seconds', async ({
  browser,
  baseURL,
  first,
  second,
}) => {
  const connection = await openConnection();
  const context = await browser.newContext({ baseURL, proxy: { server: connection.url } });
  try {
    // Keep the Vite development socket out of the HTTP proxy in WebKit.
    await context.routeWebSocket(/.*/, () => {});
    const page = await context.newPage();
    await signIn(page, first, firstCoins);
    await openBank(page);
    const oldAddress = page.url();
    const loads = watchLoads(page);

    const nextTab = await context.newPage();
    await page.evaluate(() => {
      // The CSS clock starts when the page is hidden, even on a slow sign-in.
      const root = document.documentElement;
      const observer = new MutationObserver(() => {
        if (root.dataset.hidePage !== 'true') return;
        observer.disconnect();
        const end = Number(document.timeline.currentTime) + 5000;
        const sample = () => {
          if (Number(document.timeline.currentTime) >= end) {
            sessionStorage.setItem('spec:earlyFrames', 'blank');
            return;
          }
          // The card stands outside the body, so it is looked at by itself.
          const card = document.querySelector('html > .wait-screen');
          if (
            document.body.innerText.trim() !== '' ||
            (card !== null && getComputedStyle(card).visibility === 'visible')
          ) {
            sessionStorage.setItem('spec:earlyFrames', 'visible');
            return;
          }
          requestAnimationFrame(sample);
        };
        sample();
      });
      observer.observe(root, { attributeFilter: ['data-hide-page'] });
      const controls = new BroadcastChannel('spec:stop-navigation');
      controls.addEventListener(
        'message',
        () => {
          // Let part of the five-second wait pass before this tab is activated again.
          setTimeout(() => window.stop(), 1500);
          controls.close();
        },
        { once: true }
      );
    });
    const stopped = page.waitForEvent('requestfailed', {
      predicate: (request) =>
        request.isNavigationRequest() && new URL(request.url()).pathname === '/',
      timeout: 15000,
    });
    const held = connection.holdNextAnswer('/');
    try {
      await Promise.all([
        signIn(nextTab, second, secondCoins),
        stopped,
        held.arrived.then(() =>
          nextTab.evaluate(() => {
            const controls = new BroadcastChannel('spec:stop-navigation');
            controls.postMessage('stop');
            controls.close();
          })
        ),
      ]);
      await page.bringToFront();

      await expect(page.locator('html')).toHaveAttribute('data-hide-page', 'true');
      await expect(coins(page)).toBeHidden();

      await expect
        .poll(() => page.evaluate(() => sessionStorage.getItem('spec:earlyFrames')))
        .toBe('blank');

      await expect(page.getByRole('heading', { name: 'This page stopped loading' })).toBeVisible();
      await expect(page.locator('html > .wait-screen')).toHaveCSS('animation-delay', '5s');
      await expect(coins(page)).toBeHidden();
      expect(page.url()).toBe(oldAddress);
      expect(loads).toEqual(['/']);

      // Try Again loads the start page for the player who is signed in now.
      await page.getByRole('button', { name: 'Try Again' }).click();
      await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
      await expect(page.getByText(firstCoins)).toHaveCount(0);
      expect(loads).toEqual(['/', '/']);
    } finally {
      held.release();
    }
  } finally {
    await context.close();
    await connection.close();
  }
});

test('a tab that missed the change: its button does nothing for the other player', async ({
  page,
  context,
  first,
  second,
}) => {
  await missChanges(page);
  await signIn(page, first, firstCoins);
  await openBank(page);
  await signIn(await context.newPage(), second, secondCoins);
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);

  const answer = page.waitForResponse('**/api/v1/bank/claim');
  await collect(page).click();
  expect((await answer).status()).toBe(409);

  // The new page has read the second player's balance from the server.
  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await page.goto('/bank');
  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await expect(collect(page)).toBeEnabled();
});

test('a tab that missed the change: Log Out there leaves the other player signed in', async ({
  page,
  context,
  first,
  second,
}) => {
  await missChanges(page);
  await signIn(page, first, firstCoins);
  await openBank(page);
  const theirs = await context.newPage();
  await signIn(theirs, second, secondCoins);
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);

  await page.getByTestId('logout-button').click();

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await theirs.reload();
  await expect(coins(theirs)).toHaveText(`${secondCoins} EQ`);
});

// A typed address is a new page that knows nobody yet, however the first player left.
for (const how of ['logged out there', 'is still on it, and it missed the change']) {
  test(`an address typed on a tab where the first player ${how}: it opens for the second`, async ({
    page,
    context,
    first,
    second,
  }) => {
    const missed = how !== 'logged out there';
    if (missed) await missChanges(page);
    await signIn(page, first, firstCoins);
    await page.goto('/stable?search=seeded');
    await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
    await expect(page.getByRole('link', { name: /^Seeded Starter/ })).toBeVisible();
    if (!missed) {
      await page.getByTestId('logout-button').click();
      await page.waitForURL('**/login');
    }
    await signIn(missed ? await context.newPage() : page, second, secondCoins);
    if (missed) await expect(coins(page)).toHaveText(`${firstCoins} EQ`);

    const askedAs: (string | undefined)[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/horses') {
        askedAs.push(request.headers()['x-equoria-player']);
      }
    });
    const loads = watchLoads(page);
    await page.goto('/stable?search=starter');

    await expect(page.getByRole('link', { name: /^Seeded Starter/ })).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('starter');
    await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
    expect(askedAs.length).toBeGreaterThan(0);
    expect(askedAs).not.toContain(first.userId);
    expect(loads).toEqual(['/stable']);
    // The old address leads to the stable at /, with the words in it.
    await expect(page).toHaveURL('/?search=starter');
  });
}

test('she signs in again in the next tab: her open tab stays as it is, and works', async ({
  page,
  context,
  first,
}) => {
  await signIn(page, first, firstCoins);
  await openBank(page);
  const loads = watchLoads(page);

  await signIn(await context.newPage(), first, firstCoins);

  await collect(page).click();
  await expect(coins(page)).toHaveText('739,512 EQ');
  await expect(page.getByRole('button', { name: 'Collected' })).toBeVisible();
  expect(loads).toEqual([]);
});
