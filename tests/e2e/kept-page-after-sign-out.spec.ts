/**
 * A page the browser kept whole belongs to the player it was drawn for
 * (Equoria-qzsgh).
 *
 * Browsers keep a page they leave and put it back on Back exactly as it was,
 * without loading it. Every test here first proves that this really happened
 * (`pageshow` with `persisted`): Playwright switches the feature off, and a page
 * that was simply loaded again would pass without the game doing anything.
 *
 * Real log-in page, server, database and sign-in ends. Two things are not the
 * player's browser as it is: Vite's own live-reload socket is never opened (an
 * open socket keeps a page from being kept; the built game has none), and some
 * tests delay or drop requests to stand for a slow or lost connection
 * (fixtures/connection.ts). No answer is ever made up.
 */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { banPlayer, endRenewals } from './fixtures/accountStanding';
import { openConnection, type Connection } from './fixtures/connection';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';

const firstCoins = '734,512';
const secondCoins = '291,846';
const profile = '/api/v1/auth/profile';

interface Players {
  first: SeededPlayerSession;
  second: SeededPlayerSession;
}

const test = base.extend<{ players: Players; connection: Connection }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright asks for the braces
  connection: async ({}, use) => {
    const connection = await openConnection();
    await use(connection);
    await connection.close();
  },
  proxy: async ({ connection }, use) => use({ server: connection.url }),
  // Empty jar: these players sign in themselves (see session-lifetime.spec.ts).
  storageState: { cookies: [], origins: [] },
  // Per test: a ban outlives the test that made it.
  players: async ({ browser }, use) => {
    const first = await createSeededPlayerSession(browser);
    const second = await createSeededPlayerSession(browser);
    await fillTopBar(first.userId, 734_512, 0);
    await fillTopBar(second.userId, 291_846, 0);
    await use({ first, second });
    await first.context.close();
    await second.context.close();
  },
});

// Playwright's own headless shell cannot keep pages, and it starts every Chromium with
// the feature switched off. Other browsers have no switch for it.
test.use({
  channel: 'chromium',
  launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] },
});
test.setTimeout(120_000);

/** What a kept page showed when it came back, one line for each frame drawn. */
interface Seen {
  at: 'restored' | 'frame';
  path: string;
  /** Her coins could be read. */
  hers: boolean;
  /** Nothing at all could be read. */
  blank: boolean;
  /** A press in the middle of the Bank's button would have reached it. */
  pressable: boolean;
}

/**
 * Writes down, in the tab's own storage, that a kept page came back and what
 * could be read and pressed on it in the frames from then on, before it is
 * loaded again. `innerText` leaves out what is not visible. The frame loop is
 * started as the page is left and goes on when it is shown again.
 */
function watchKeptPages(privateText: string) {
  const note = (at: string) => {
    const seen = JSON.parse(sessionStorage.getItem('spec:seen') ?? '[]');
    const text = document.body.innerText;
    const hers = text.includes(privateText);
    const button = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.startsWith('Collect')
    );
    const box = button?.getBoundingClientRect();
    const pressed = box && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    const pressable = Boolean(pressed && button?.contains(pressed));
    seen.push({ at, path: location.pathname, hers, blank: text.trim() === '', pressable });
    sessionStorage.setItem('spec:seen', JSON.stringify(seen));
  };
  addEventListener('pagehide', () => {
    let frames = 0;
    const frame = () => {
      note('frame');
      frames += 1;
      if (frames < 60) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted) note('restored');
  });
}

async function prepare(context: BrowserContext) {
  await context.routeWebSocket(/.*/, () => {});
  await context.addInitScript(watchKeptPages, firstCoins);
}

const coins = (page: Page) => page.getByTestId('coins-display');
const seenOn = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem('spec:seen') ?? '[]'));

async function signIn(page: Page, player: SeededPlayerSession, shown: string) {
  if (new URL(page.url()).pathname !== '/login') await page.goto('/login');
  await page.locator('#email').fill(player.email);
  await page.locator('#password').fill('Password123!');
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  await expect(coins(page)).toHaveText(`${shown} EQ`);
}

const placeInHistory = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation
        .currentEntry.index
  );

/** The first player looks at the Bank, then opens another page by its address. */
async function leaveTheBankBehind(page: Page) {
  await page.goto('/bank');
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeVisible();
  await page.evaluate(() => ((window as unknown as { keptMark: string }).keptMark = 'same page'));
  const bank = await placeInHistory(page);
  await page.goto('/inventory');
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  return bank;
}

/** 'restored', or the browser's own reasons for having loaded the page instead. */
const cameBack = (page: Page, kept: string) =>
  page.evaluate((address) => {
    const seen: Seen[] = JSON.parse(sessionStorage.getItem('spec:seen') ?? '[]');
    if (seen.some(({ at, path }) => at === 'restored' && path === address)) return 'restored';
    const [load] = performance.getEntriesByType('navigation');
    const why = (load as unknown as { notRestoredReasons?: unknown }).notRestoredReasons;
    return `${location.pathname} was loaded: ${JSON.stringify(why)}`;
  }, kept);

/** Back, as many steps as it takes, and proof that the browser had kept the page. */
async function backTo(page: Page, place: number, kept = '/bank') {
  const steps = place - (await placeInHistory(page));
  expect(steps).toBeLessThan(0);
  // Not page.goBack(): it waits for a load, and a kept page does not load.
  await page.evaluate((by) => void setTimeout(() => history.go(by), 0), steps);
  await expect
    .poll(() => cameBack(page, kept).catch(() => 'on its way'), {
      message: `the browser must bring ${kept} back from its own memory`,
    })
    .toBe('restored');
}

/** The frames of the kept page since it came back. */
async function framesSinceReturn(page: Page): Promise<Seen[]> {
  const seen = await seenOn(page);
  const back = seen.findIndex(({ at }) => at === 'restored');
  return seen.slice(back + 1).filter(({ at }) => at === 'frame');
}

async function expectNothingWasShown(page: Page) {
  const frames = await framesSinceReturn(page);
  expect(frames.filter(({ blank, pressable }) => !blank || pressable)).toEqual([]);
}

/** Not page.waitForURL(): it waits for a load, and a kept page does not load. */
const expectAddress = (page: Page, path: string) =>
  expect
    .poll(() => page.evaluate(() => location.pathname).catch(() => 'on its way'), {
      timeout: 15_000,
    })
    .toBe(path);

/** The player every page and tab of this browser takes to be signed in. */
const namedInBrowser = (page: Page) =>
  page.evaluate(() => localStorage.getItem('equoria:signedInPlayer'));

async function logOut(page: Page) {
  await page.getByTestId('logout-button').click();
  await page.waitForURL('**/login', { timeout: 15_000 });
}

type Ending = [string, (_page: Page, _first: SeededPlayerSession) => Promise<void>];
/** Something on the page asks the server, which then says the sign-in is over. */
const askTheServer = (page: Page) => page.getByTestId('top-hud-messages').click();
/** Endings the open page does not know of until something asks the server. */
const endingsOnTheServer: Ending[] = [
  [
    'her sign-in ran out',
    async (page, first) => {
      await endRenewals(first.userId);
      await page.context().clearCookies({ name: 'accessToken' });
    },
  ],
  ['staff banned her', (page, first) => banPlayer(first.userId, page.request)],
];
const endings: Ending[] = [
  ['she logged out', (page) => page.getByTestId('logout-button').click()],
  ...endingsOnTheServer.map(
    ([name, end]): Ending => [
      name,
      async (page, first) => {
        await end(page, first);
        await askTheServer(page);
      },
    ]
  ),
];

for (const [name, end] of endings) {
  test(`${name}, another player signs in: Back shows nothing of hers`, async ({
    page,
    context,
    players,
  }) => {
    await prepare(context);
    await signIn(page, players.first, firstCoins);
    const bank = await leaveTheBankBehind(page);
    await end(page, players.first);
    await page.waitForURL('**/login', { timeout: 15_000 });
    await signIn(page, players.second, secondCoins);

    await backTo(page, bank);

    await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
    expect(new URL(page.url()).pathname).toBe('/bank');
    await expectNothingWasShown(page);
  });

  test(`${name}, nobody signs in: Back ends at the login page`, async ({
    page,
    context,
    players,
  }) => {
    await prepare(context);
    await signIn(page, players.first, firstCoins);
    const bank = await leaveTheBankBehind(page);
    await end(page, players.first);
    await page.waitForURL('**/login', { timeout: 15_000 });

    await backTo(page, bank);

    await expectAddress(page, '/login');
    await expect(page.locator('#email')).toBeVisible();
    await expectNothingWasShown(page);
  });
}

test('while the game is slow to answer, nothing of hers can be read or pressed', async ({
  page,
  context,
  players,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const bank = await leaveTheBankBehind(page);
  await page.getByTestId('logout-button').click();
  await page.waitForURL('**/login', { timeout: 15_000 });
  await signIn(page, players.second, secondCoins);
  await page.route('**/bank', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });

  await backTo(page, bank);

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  // Long enough for any fading on the page to have ended, and to be seen.
  expect((await framesSinceReturn(page)).length).toBeGreaterThan(30);
  await expectNothingWasShown(page);
});

test('another player signed in in another tab: Back shows nothing of hers', async ({
  page,
  context,
  players,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const bank = await leaveTheBankBehind(page);
  const other = await context.newPage();
  await other.goto('/inventory');
  await other.getByTestId('logout-button').click();
  await other.waitForURL('**/login');
  await signIn(other, players.second, secondCoins);
  // The open tab moves on by itself (Equoria-111ea); Back is pressed after that.
  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);

  await backTo(page, bank);

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await expectNothingWasShown(page);
});

test('a ban nobody has met yet: the page that comes back asks, and lets go of her', async ({
  page,
  context,
  players,
  connection,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const bank = await leaveTheBankBehind(page);
  await banPlayer(players.first.userId, page.request);
  // Nothing else on the page may be what tells it.
  connection.lose(profile);

  await backTo(page, bank);

  await expectAddress(page, '/login');
  await expect(page.getByText(firstCoins)).toHaveCount(0);
  expect(connection.asked).toContain(profile);
});

for (const [name, end] of endingsOnTheServer) {
  for (const answers of ['answers', 'cannot be reached'] as const) {
    test(`${name}, a page she then opened met it, the server ${answers}: Back shows nothing of hers`, async ({
      page,
      context,
      players,
      connection,
    }) => {
      await prepare(context);
      await signIn(page, players.first, firstCoins);
      const bank = await leaveTheBankBehind(page);
      await end(page, players.first);
      await page.goto('/inventory');
      await expectAddress(page, '/login');
      await expect(page.locator('#email')).toBeVisible();
      if (answers === 'cannot be reached') connection.lose();

      await backTo(page, bank);

      if (answers === 'answers') await expectAddress(page, '/login');
      else await expect.poll(() => connection.asked).toContain(profile);
      await expectNothingWasShown(page);
      await expect(page.getByText(firstCoins)).toHaveCount(0);
      expect(await namedInBrowser(page)).toBeNull();
    });
  }
}

/** She opens the Bank and leaves it before the browser has been told who she is. */
async function leaveTheBankWaiting(page: Page, connection: Connection) {
  const answer = connection.holdNextAnswer(profile);
  await page.goto('/bank');
  await answer.arrived;
  await expect(page.getByText('Verifying session...')).toBeVisible();
  await page.evaluate(() => ((window as unknown as { keptMark: string }).keptMark = 'same page'));
  const bank = await placeInHistory(page);
  await page.goto('/inventory');
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  return { bank, answer };
}

for (const next of ['another player signs in', 'nobody signs in'] as const) {
  test(`a page left before it knew its player, she logged out, ${next}: Back shows nothing of hers`, async ({
    page,
    context,
    players,
    connection,
  }) => {
    await prepare(context);
    await signIn(page, players.first, firstCoins);
    const { bank, answer } = await leaveTheBankWaiting(page, connection);
    await logOut(page);
    if (next === 'another player signs in') await signIn(page, players.second, secondCoins);

    await backTo(page, bank);
    answer.release();

    if (next === 'another player signs in') {
      await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
      expect(new URL(page.url()).pathname).toBe('/bank');
      expect(await namedInBrowser(page)).toBe(players.second.userId);
    } else {
      await expectAddress(page, '/login');
      await expect(page.locator('#email')).toBeVisible();
      expect(await namedInBrowser(page)).toBeNull();
    }
    await expectNothingWasShown(page);
  });
}

test('a page left before it knew its player, who is still signed in: it goes on where it was', async ({
  page,
  context,
  players,
  connection,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const { bank, answer } = await leaveTheBankWaiting(page, connection);

  await backTo(page, bank);
  answer.release();

  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeVisible();
  expect((await framesSinceReturn(page)).filter(({ blank }) => blank)).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { keptMark?: string }).keptMark)).toBe(
    'same page'
  );
});

test('a login page left before its log in was answered: Back does not sign the first player in', async ({
  page,
  context,
  players,
  connection,
}) => {
  await prepare(context);
  await page.goto('/login');
  await expect(page.locator('#email')).toBeVisible();
  const login = await placeInHistory(page);
  const answer = connection.holdNextAnswer('/api/v1/auth/login');
  await page.locator('#email').fill(players.first.email);
  await page.locator('#password').fill('Password123!');
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  await answer.arrived;
  await page.goto('/verify-email');
  answer.release();
  await expect
    .poll(async () => (await context.cookies()).some(({ name }) => name === 'accessToken'))
    .toBe(true);
  await page.goto('/inventory');
  await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
  await logOut(page);
  await signIn(page, players.second, secondCoins);

  await backTo(page, login, '/login');

  // An empty login page: loaded again, and the first player's log in thrown away.
  await expect(page.locator('#email')).toHaveValue('');
  await page.waitForLoadState('networkidle');
  expect(new URL(page.url()).pathname).toBe('/login');
  expect(await namedInBrowser(page)).toBe(players.second.userId);
  await expectNothingWasShown(page);
  await page.goto('/bank');
  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
});

test('another player signed in in another tab while a page waited: it never shows the first', async ({
  page,
  context,
  players,
  connection,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const answer = connection.holdNextAnswer(profile);
  await page.goto('/bank');
  await answer.arrived;
  await page.evaluate((privateText) => {
    const marks = window as unknown as { sawHer: boolean };
    marks.sawHer = false;
    new MutationObserver(() => {
      if (document.body.innerText.includes(privateText)) marks.sawHer = true;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }, firstCoins);
  const other = await context.newPage();
  await other.goto('/inventory');
  await logOut(other);
  await signIn(other, players.second, secondCoins);

  answer.release();

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  expect(await page.evaluate(() => (window as unknown as { sawHer: boolean }).sawHer)).toBe(false);
  expect(await namedInBrowser(page)).toBe(players.second.userId);
});

for (const state of ['working', 'lost'] as const) {
  test(`the same player, connection ${state}: her page as she left it, in every frame`, async ({
    page,
    context,
    players,
    connection,
  }) => {
    await prepare(context);
    await page.setViewportSize({ width: 1024, height: 400 });
    await signIn(page, players.first, firstCoins);
    await page.goto('/bank');
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { keptMark: string }).keptMark = 'same page';
      window.scrollTo(0, 120);
    });
    const left = await page.evaluate(() => window.scrollY);
    expect(left).toBeGreaterThan(0);
    const bank = await placeInHistory(page);
    await page.goto('/inventory');
    await expect(coins(page)).toHaveText(`${firstCoins} EQ`);
    if (state === 'lost') connection.lose();

    await backTo(page, bank);

    await expect
      .poll(async () => (await framesSinceReturn(page)).length)
      .toBeGreaterThanOrEqual(50);
    // The page that came back did ask, and got no answer.
    if (state === 'lost') await expect.poll(() => connection.asked).toContain(profile);
    expect((await framesSinceReturn(page)).filter(({ hers }) => !hers)).toEqual([]);
    expect(
      await page.evaluate(() => [
        (window as unknown as { keptMark?: string }).keptMark,
        window.scrollY,
        location.pathname,
      ])
    ).toEqual(['same page', left, '/bank']);
  });
}
