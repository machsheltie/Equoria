/**
 * A page that cannot be shown says so and offers Try Again; it is never only the sky
 * (Equoria-f0wo0). The real game in a real browser: only the server's answers are given,
 * and one answer or one file of the game is held back, as a server that has gone quiet
 * would hold it.
 *
 * The last part plays the built game: only there is the game's stylesheet a file that
 * index.html links to, and a browser draws nothing while such a file is still out.
 */
import { test, expect, type BrowserContext, type Page, type Route } from '@playwright/test';
import { builtGame } from './helpers/builtGame';
import { openNavPanel, openRealm } from './helpers/nav';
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

/** A page she opens from the menu, and another one. */
const inventoryCode = /\/src\/pages\/InventoryPage\.tsx/;

const words = (page: Page) => page.getByText('This page is taking too long');
const stableCard = (page: Page) => page.locator('.stable-card');
/** Longer than the game waits before it says a page is slow. */
const longWait = { timeout: 40_000 };

/**
 * One card for every page that cannot be shown (index.html): the same size, in the
 * middle, its words and Try Again in Stacey's fonts, and no picture.
 */
async function expectCard(page: Page, title: string, sentence: string) {
  const card = page.locator('.wait-card');
  await expect(card.getByRole('heading', { name: title })).toBeVisible(longWait);
  await expect(card.getByText(sentence, { exact: true })).toBeVisible();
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
      // On a phone the screen's width, less 16px on either side.
      width: Math.min(416, page.viewportSize()!.width - 32),
      isCentred: true,
      loaded: expect.arrayContaining([
        'Basteleur Moonlight 400',
        'Proda Sans 400',
        'Proda Sans 600',
      ]),
    });
}

const expectSlowCard = (page: Page) =>
  expectCard(
    page,
    'This page is taking too long',
    'The stable has not answered. You can try again, or wait a little longer.'
  );
const expectStoppedCard = (page: Page) =>
  expectCard(page, 'This page stopped loading', 'Try again to go on.');

/** Holds back every request for `address` until it is let go. */
async function hold(page: Page, address: RegExp | string) {
  const held: Route[] = [];
  let isHolding = true;
  await page.route(address, (route) => {
    if (isHolding) held.push(route);
    else return route.fallback();
  });
  return {
    count: () => held.length,
    /** Later requests go through; those already held stay held. */
    stop: () => {
      isHolding = false;
    },
    /** Those already held go through too. */
    release: async () => {
      isHolding = false;
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
    /** The connection of those already held breaks; later requests are held. */
    breakOff: () => Promise.all(held.splice(0).map((route) => route.abort('connectionreset'))),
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

const navigationStopped = (page: Page) =>
  page.waitForEvent('requestfailed', (request) => request.isNavigationRequest());

/** The first player's open stable page; once `isTheirs`, the server answers for another one. */
async function firstPlayersPage(page: Page) {
  const given = answers();
  const theirs = answersOf({ horses: [horse], user: { id: 'player-2' } });
  const server = { isTheirs: false };
  await stablePageApp(page, {
    ...given,
    '/auth/profile': (route) => (server.isTheirs ? theirs : given)['/auth/profile'](route),
    '/training/trainable/player-2': given['/training/trainable/player-1'],
  });
  await page.goto('/');
  await expect(stableCard(page)).toBeVisible(longWait);
  return server;
}

/**
 * Another tab of this browser names another player, the start page is too slow, and the
 * wait is ended as the browser's Stop button ends it: the old page stays, hidden.
 */
async function hideForAnother(page: Page, context: BrowserContext, server: { isTheirs: boolean }) {
  const other = await context.newPage();
  await other.route('**/elsewhere', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Elsewhere</p>' })
  );
  await other.goto('/elsewhere');
  const start = await hold(page, /^https?:\/\/[^/]+\/$/);
  server.isTheirs = true;
  await stopAfter(page, 'storage');
  const firstWait = navigationStopped(page);
  await other.evaluate(() => localStorage.setItem('equoria:signedInPlayer', 'player-2'));
  await page.bringToFront();
  await firstWait;
  await expect(page.locator('html')).toHaveAttribute('data-hide-page', 'true');
  return start;
}

test('a page whose code never comes says so, and Try Again loads it', async ({ page }) => {
  await stablePageApp(page, answers());
  const code = await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expectSlowCard(page);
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
  await expectSlowCard(page);
  isQuiet = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
});

test('waits that follow on each other are one wait: it says so after 15 seconds in all', async ({
  page,
}) => {
  const given = answers();
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  await stablePageApp(page, {
    ...given,
    '/auth/profile': async (route) => {
      await until;
      return given['/auth/profile'](route);
    },
  });
  await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByTestId('protected-route-loading')).toBeVisible(longWait);
  await page.waitForFunction(() => performance.now() > 9_000);
  await expect(words(page)).toHaveCount(0);
  // The sign-in check is over and the wait for the page's code goes on.
  answer();
  await expect(page.getByRole('status', { name: 'Loading', exact: true })).toBeVisible();
  await expect(words(page)).toBeVisible(longWait);
  // Counted from the opening of the page; a wait of its own would end after 24 seconds.
  const waited = await page.evaluate(() => performance.now());
  expect(waited).toBeGreaterThan(14_900);
  expect(waited).toBeLessThan(20_000);
});

test('a game that never starts still says so, and Try Again starts it', async ({ page }) => {
  await stablePageApp(page, answers());
  let isMissing = true;
  await page.route(gameStart, (route) =>
    isMissing ? route.abort('connectionrefused') : route.fallback()
  );
  await page.goto('/');
  await expectSlowCard(page);
  isMissing = false;
  await page.getByRole('link', { name: 'Try Again' }).click();
  await expect(stableCard(page)).toBeVisible(longWait);
  // Gone with the game's start, also once its time has passed.
  await page.waitForTimeout(16_000);
  await expect(words(page)).toHaveCount(0);
});

/* A link pressed inside the running game (Equoria-sne4j). */

/** The open stable page, and the inventory pressed in the menu while its code hangs. */
async function pressHangingLink(page: Page) {
  await stablePageApp(page, answers());
  const code = await hold(page, inventoryCode);
  await page.goto('/');
  await expect(stableCard(page)).toBeVisible(longWait);
  await pressMenuLink(page, 'Inventory');
  await expect.poll(code.count).toBe(1);
  await expect(page).toHaveURL(/\/inventory$/);
  const pressed = await page.evaluate(() => performance.now());
  return { code, since: () => page.evaluate((then) => performance.now() - then, pressed) };
}

async function pressMenuLink(page: Page, name: string) {
  const menu = await openRealm(page.getByTestId('bottom-nav'), 'home');
  await menu.getByRole('link', { name, exact: true }).click();
  await expect(menu).toBeHidden();
}

const pageTitle = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });

test('a pressed link whose page never comes says so after 15 seconds, and Try Again opens that page', async ({
  page,
}) => {
  const { code, since } = await pressHangingLink(page);
  await page.waitForTimeout(12_000);
  // Until then the page she was on stays, and can be used.
  await expect(stableCard(page)).toBeVisible();
  await expect(words(page)).toHaveCount(0);
  await expectSlowCard(page);
  const waited = await since();
  expect(waited).toBeGreaterThan(14_000);
  expect(waited).toBeLessThan(20_000);
  // In place of the old page, not over it.
  await expect(stableCard(page)).toHaveCount(0);
  await expect(page.getByTestId('bottom-nav')).toHaveCount(0);
  await expect(words(page)).toBeFocused();
  code.stop();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(pageTitle(page, 'Inventory')).toBeVisible(longWait);
  await expect(words(page)).toHaveCount(0);
});

test('a pressed link whose page is only slow: it arrives by itself after the card', async ({
  page,
}) => {
  const { code } = await pressHangingLink(page);
  await expect(words(page)).toBeVisible(longWait);
  await code.release();
  await expect(pageTitle(page, 'Inventory')).toBeVisible(longWait);
  await expect(words(page)).toHaveCount(0);
  await page.goBack();
  await expect(stableCard(page)).toBeVisible(longWait);
});

test('a pressed link that hangs, then another one that works: no card', async ({ page }) => {
  await pressHangingLink(page);
  await page.waitForTimeout(3_000);
  await pressMenuLink(page, 'Staff');
  await expect(pageTitle(page, 'Staff')).toBeVisible(longWait);
  await page.waitForTimeout(15_000);
  await expect(words(page)).toHaveCount(0);
  await expect(pageTitle(page, 'Staff')).toBeVisible();
});

test('a pressed link that hangs, then Back: she stays where she is and no card comes', async ({
  page,
}) => {
  await pressHangingLink(page);
  await page.waitForTimeout(3_000);
  await page.goBack();
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.waitForTimeout(15_000);
  await expect(words(page)).toHaveCount(0);
  await expect(stableCard(page)).toBeVisible();
});

test('a page hidden for another player, left waiting, offers Try Again and stays hidden', async ({
  page,
  context,
}) => {
  const server = await firstPlayersPage(page);
  // The in-game Reduced Motion switch must not stop the card from coming.
  await page.evaluate(() => (document.documentElement.dataset.reducedMotion = 'true'));
  const start = await hideForAnother(page, context, server);

  const root = page.locator('html');
  const title = page.getByText('This page stopped loading');
  const retry = page.getByRole('button', { name: 'Try Again' });
  await expect(root).toHaveAttribute('data-hide-page', 'true');
  // At first only the night sky.
  await expect(stableCard(page)).toBeHidden();
  await expect(title).toBeHidden();
  await expect(retry).toBeHidden();

  await expectStoppedCard(page);
  await expect(page.locator('.wait-screen')).toHaveCSS('animation-delay', '5s');
  await expect(root).toHaveAttribute('data-reduced-motion', 'true');
  await expect(stableCard(page)).toBeHidden();

  // Pressing it asks again; when that is too slow as well, the old page stays hidden.
  await stopAfter(page, 'click');
  const secondWait = navigationStopped(page);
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

/* The keyboard alone reaches Try Again on every one of these cards, and presses it. */

test('a page whose code never comes: Try Again by keyboard', async ({ page }) => {
  await stablePageApp(page, answers());
  const code = await hold(page, pageCode);
  await page.goto('/', { waitUntil: 'commit' });
  await expectSlowCard(page);
  code.stop();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Try Again' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(stableCard(page)).toBeVisible(longWait);
});

test('a game that never starts: Try Again by keyboard', async ({ page }) => {
  await stablePageApp(page, answers());
  let isMissing = true;
  await page.route(gameStart, (route) =>
    isMissing ? route.abort('connectionrefused') : route.fallback()
  );
  await page.goto('/');
  await expectSlowCard(page);
  isMissing = false;
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Try Again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stableCard(page)).toBeVisible(longWait);
});

const leftOpen: {
  what: string;
  width: number;
  dialogs: number;
  /** Before the page is opened. */
  prepare?: (page: Page) => Promise<unknown>;
  open?: (page: Page) => Promise<unknown>;
}[] = [
  { what: 'nothing', width: 1366, dialogs: 0 },
  { what: 'the menu', width: 390, dialogs: 1, open: openNavPanel },
  {
    what: 'the menu of one realm',
    width: 1366,
    dialogs: 1,
    open: async (page) => openRealm(await openNavPanel(page), 'home'),
  },
  {
    what: 'the welcome-back card',
    width: 1366,
    dialogs: 1,
    prepare: (page) =>
      page.addInitScript(() => {
        const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
        localStorage.setItem('equoria-last-visit:player-1', fiveHoursAgo);
      }),
    open: (page) => expect(page.getByRole('dialog', { name: 'While you were away' })).toBeVisible(),
  },
];

for (const { what, width, dialogs, prepare, open } of leftOpen) {
  test(`a page hidden with ${what} open: Try Again by keyboard, and nothing else`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await prepare?.(page);
    const server = await firstPlayersPage(page);
    await open?.(page);
    const openDialogs = page.locator('[role="dialog"]');
    await expect(openDialogs).toHaveCount(dialogs);
    const start = await hideForAnother(page, context, server);
    await expectStoppedCard(page);

    const root = page.locator('html');
    const retry = page.getByRole('button', { name: 'Try Again' });
    await page.keyboard.press('Tab');
    await expect(retry).toBeFocused();
    // No further press, either way, lands on anything of the old page or changes it.
    const isOnOldPage = () =>
      page.evaluate(() => {
        const focused = document.activeElement;
        return focused !== document.body && document.body.contains(focused);
      });
    for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Escape']) {
      await page.keyboard.press(key);
      expect(await isOnOldPage(), key).toBe(false);
    }
    // Nor does a press on the card, which is outside everything left open.
    await page.getByText('Try again to go on.').click();
    await expect(openDialogs).toHaveCount(dialogs);
    await expect(stableCard(page)).toBeHidden();

    // Enter asks again; when that is stopped too, Space still does.
    await retry.focus();
    await stopAfter(page, 'click');
    const secondWait = navigationStopped(page);
    await page.keyboard.press('Enter');
    await secondWait;
    await expect(root).toHaveAttribute('data-hide-page', 'true');
    await expect(retry).toBeFocused();
    start.stop();
    await page.keyboard.press('Space');
    await expect(stableCard(page)).toBeVisible(longWait);
    await expect(root).not.toHaveAttribute('data-hide-page', 'true');
    // The new page has its keys: a menu opened on it closes by Escape.
    const menu = await openRealm(page.getByTestId('bottom-nav'), 'home');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });
}

test.describe('the built game', () => {
  const game = builtGame();

  /**
   * The headers the real server sends with everything and a browser acts on. How long it
   * may keep a file (Cache-Control) differs by file: the built game's helper adds that.
   */
  async function liveHeaders(page: Page) {
    const sent = (await page.request.get('/api/v1/auth/csrf-token')).headers();
    expect(sent['content-security-policy']).toContain("script-src 'self';");
    const names = [
      'content-security-policy',
      'cross-origin-embedder-policy',
      'cross-origin-opener-policy',
      'cross-origin-resource-policy',
      'origin-agent-cluster',
      'permissions-policy',
      'referrer-policy',
      'x-content-type-options',
      'x-dns-prefetch-control',
      'x-frame-options',
    ];
    for (const name of names) expect(sent[name], name).toBeTruthy();
    return Object.fromEntries(names.map((name) => [name, sent[name]]));
  }

  /** The built game under the headers of the real server, Cache-Control included. */
  async function playUnderLiveHeaders(page: Page) {
    const headers = await liveHeaders(page);
    const refused: string[] = [];
    page.on('console', (message) => {
      if (/content security policy|integrity/i.test(message.text())) refused.push(message.text());
    });
    await game.play(page, headers);
    await stablePageApp(page, answers());
    return refused;
  }

  /** The browser has really drawn words; an element can count as visible before that. */
  const hasDrawnWords = (page: Page) =>
    page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length === 1);

  for (const file of ['stylesheet', 'script'] as const) {
    for (const ending of ['it comes after all', 'Try Again'] as const) {
      test(`the main ${file} never comes: it says so, then ${ending} starts the game`, async ({
        page,
      }) => {
        const refused = await playUnderLiveHeaders(page);
        const main = await hold(page, `**${game.mainFiles()[file]}`);
        await page.goto('/', { waitUntil: 'commit' });
        await expectSlowCard(page);
        expect(await hasDrawnWords(page)).toBe(true);
        expect(main.count()).toBe(1);
        if (ending === 'Try Again') {
          main.stop();
          await page.getByRole('link', { name: 'Try Again' }).click();
        } else {
          await main.release();
        }
        await expect(stableCard(page)).toBeVisible(longWait);
        await expect(page.locator('.wait-card')).toHaveCount(0);
        expect(refused).toEqual([]);
      });
    }
  }

  test('the main stylesheet is missing: the card, never the game without its looks', async ({
    page,
  }) => {
    await playUnderLiveHeaders(page);
    await page.route(`**${game.mainFiles().stylesheet}`, (route) =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' })
    );
    await page.goto('/', { waitUntil: 'commit' });
    await expectSlowCard(page);
    await expect(stableCard(page)).toHaveCount(0);
  });

  /* A stylesheet known to be missing (Equoria-sne4j): no 15 seconds of silence. */

  /** A file the build does not have. */
  const goneFile = '/assets/gone.css';

  test('the built game answers for a file it does not have as the live server does', async ({
    page,
  }) => {
    await playUnderLiveHeaders(page);
    await page.goto('/');
    const answer = await page.evaluate(async (address) => {
      const { status, headers } = await fetch(address);
      return [status, headers.get('content-type'), headers.get('x-content-type-options')];
    }, goneFile);
    expect(answer).toEqual([200, expect.stringMatching(/^text\/html/), 'nosniff']);
  });

  for (const [failure, order] of [
    ['is gone', 'after'],
    ['is gone', 'before'],
    ['breaks off', 'after'],
    ['breaks off', 'before'],
    ['is answered with the page itself', 'after'],
    ['is answered with the page itself', 'before'],
  ] as const) {
    test(`the main stylesheet ${failure} ${order} the game's script runs: one quiet reload, then the card at once`, async ({
      page,
    }) => {
      await playUnderLiveHeaders(page);
      const { stylesheet, script } = game.mainFiles();
      let asked = 0;
      // In each load the second of the two files waits until the first one is done.
      let firstDone = 0;
      let secondAsked = 0;
      const second = async () => {
        const load = (secondAsked += 1);
        await expect.poll(() => firstDone).toBeGreaterThanOrEqual(load);
        await page.waitForTimeout(500);
      };
      await page.route(`**${stylesheet}`, async (route) => {
        asked += 1;
        if (order === 'after') await second();
        if (failure === 'breaks off') await route.abort('connectionreset');
        else if (failure === 'is answered with the page itself') {
          // As the live server answers for a file it does not have: 200 and index.html.
          await route.fallback({ url: new URL(goneFile, route.request().url()).href });
        } else await route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' });
        if (order === 'before') firstDone += 1;
      });
      await page.route(`**${script}`, async (route) => {
        if (order === 'before') await second();
        await route.fallback();
        if (order === 'after') firstDone += 1;
      });
      await page.goto('/', { waitUntil: 'commit' });
      await expectSlowCard(page);
      expect(asked).toBe(2);
      // Counted from the reload.
      expect(await page.evaluate(() => performance.now())).toBeLessThan(5_000);
      await page.waitForTimeout(2_000);
      expect(asked).toBe(2);
      await expect(stableCard(page)).toHaveCount(0);
    });
  }

  test('the main stylesheet is there after the one reload: the game starts and no card is seen', async ({
    page,
  }) => {
    await playUnderLiveHeaders(page);
    let asked = 0;
    await page.route(`**${game.mainFiles().stylesheet}`, (route) => {
      asked += 1;
      if (asked > 1) return route.fallback();
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' });
    });
    await page.addInitScript(() => {
      const look = () => {
        const card = document.querySelector('.wait-card');
        if (card?.checkVisibility({ visibilityProperty: true })) {
          sessionStorage.setItem('cardSeen', 'true');
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto('/', { waitUntil: 'commit' });
    await expect(stableCard(page)).toBeVisible(longWait);
    expect(asked).toBe(2);
    expect(await page.evaluate(() => sessionStorage.getItem('cardSeen'))).toBeNull();
  });

  /** The built game, its script here and its stylesheet still out. */
  async function startWithoutStylesheet(page: Page) {
    await playUnderLiveHeaders(page);
    const { stylesheet, script } = game.mainFiles();
    const main = await hold(page, `**${stylesheet}`);
    const scriptCame = page.waitForResponse((response) => response.url().endsWith(script));
    await page.goto('/', { waitUntil: 'commit' });
    await scriptCame;
    await expect.poll(main.count).toBe(1);
    return main;
  }

  test('the main stylesheet breaks off once the card is up: the card stays, without a reload', async ({
    page,
  }) => {
    const main = await startWithoutStylesheet(page);
    await expectSlowCard(page);
    await main.breakOff();
    await page.waitForTimeout(3_000);
    expect(main.count()).toBe(0); // a reload would ask for it again
    await expectSlowCard(page);
    main.stop();
    await page.getByRole('link', { name: 'Try Again' }).click();
    await expect(stableCard(page)).toBeVisible(longWait);
  });

  test('the connection is gone while the main stylesheet is out: the card at once, without a reload', async ({
    page,
    context,
  }) => {
    const main = await startWithoutStylesheet(page);
    await page.waitForTimeout(1_000);
    await context.setOffline(true);
    await main.breakOff();
    await expectSlowCard(page);
    expect(main.count()).toBe(0); // a reload would ask for it again
    expect(await page.evaluate(() => performance.now())).toBeLessThan(10_000);
    await context.setOffline(false);
    main.stop();
    await page.getByRole('link', { name: 'Try Again' }).click();
    await expect(stableCard(page)).toBeVisible(longWait);
  });

  test('an old page whose files are gone after a deploy: Try Again opens the new game', async ({
    page,
  }) => {
    // No page.route here: it would turn off the browser's own store of files.
    const server = await game.serveOldPage(await liveHeaders(page), answers());
    try {
      await page.goto(server.address, { waitUntil: 'commit' });
      await expectSlowCard(page);
      server.finishDeploy();
      await page.getByRole('link', { name: 'Try Again' }).click();
      await expect(stableCard(page)).toBeVisible(longWait);
      await expect(page.locator('.wait-card')).toHaveCount(0);
    } finally {
      await server.close();
    }
  });

  test('until the main stylesheet is here there is only the night sky, and the game starts in its looks', async ({
    page,
  }) => {
    const refused = await playUnderLiveHeaders(page);
    const { stylesheet, script } = game.mainFiles();
    const browser = await page.context().newCDPSession(page);
    await browser.send('Network.enable');
    let priority = '';
    browser.on('Network.requestWillBeSent', ({ request }) => {
      if (request.url.endsWith(stylesheet)) priority = request.initialPriority;
    });
    // Looked at as React puts the game in place of what index.html holds, before it is drawn.
    await page.addInitScript(() => {
      const seen = ((window as unknown as { startedWith: string[] }).startedWith = [] as string[]);
      let wasThere = false;
      new MutationObserver(() => {
        const isThere = document.querySelector('#root > .wait-screen--boot') !== null;
        if (wasThere && !isThere) seen.push(getComputedStyle(document.body).backgroundImage);
        wasThere = isThere;
      }).observe(document, { childList: true, subtree: true });
    });
    const main = await hold(page, `**${stylesheet}`);
    const scriptCame = page.waitForResponse((response) => response.url().endsWith(script));
    await page.goto('/', { waitUntil: 'commit' });
    await scriptCame;
    await page.waitForTimeout(2000); // time enough to start without it
    expect(main.count()).toBe(1);
    const boot = page.locator('#root > .wait-screen--boot');
    await expect(boot).toBeVisible();
    await expect(boot).toHaveCSS('background-image', /linear-gradient\(.*rgb\(10, 14, 26\)/);
    await expect(page.locator('.wait-card')).toBeHidden();
    await main.release();
    await expect(stableCard(page)).toBeVisible(longWait);
    const startedWith = await page.evaluate(
      () => (window as unknown as { startedWith: string[] }).startedWith
    );
    expect(startedWith).toEqual([expect.stringContaining('linear-gradient')]);
    // Asked for as early as before, and still ahead of each page's own styles.
    expect(['High', 'VeryHigh']).toContain(priority);
    const order = await page.evaluate(() =>
      [...document.styleSheets].flatMap(({ href }) => (href ? [new URL(href).pathname] : []))
    );
    expect(order[0]).toBe(stylesheet);
    expect(order.length).toBeGreaterThan(1);
    expect(refused).toEqual([]);
  });
});
