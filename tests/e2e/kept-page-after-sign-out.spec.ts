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
 * open socket keeps a page from being kept; the built game has none), and two
 * tests delay or drop requests to stand for a slow or lost connection. No answer
 * is ever made up.
 */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { banPlayer, endRenewals } from './fixtures/accountStanding';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';

const firstCoins = '734,512';
const secondCoins = '291,846';

interface Players {
  first: SeededPlayerSession;
  second: SeededPlayerSession;
}

const test = base.extend<{ players: Players }>({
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
const cameBack = (page: Page) =>
  page.evaluate(() => {
    const seen: Seen[] = JSON.parse(sessionStorage.getItem('spec:seen') ?? '[]');
    if (seen.some(({ at, path }) => at === 'restored' && path === '/bank')) return 'restored';
    const [load] = performance.getEntriesByType('navigation');
    const why = (load as unknown as { notRestoredReasons?: unknown }).notRestoredReasons;
    return `${location.pathname} was loaded: ${JSON.stringify(why)}`;
  });

/** Back, as many steps as it takes, and proof that the browser had kept the page. */
async function backTo(page: Page, bank: number) {
  const steps = bank - (await placeInHistory(page));
  expect(steps).toBeLessThan(0);
  // Not page.goBack(): it waits for a load, and a kept page does not load.
  await page.evaluate((by) => void setTimeout(() => history.go(by), 0), steps);
  await expect
    .poll(() => cameBack(page).catch(() => 'on its way'), {
      message: 'the browser must bring /bank back from its own memory',
    })
    .toBe('restored');
}

/** The frames of the kept Bank since it came back. */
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

type Ending = [string, (_page: Page, _first: SeededPlayerSession) => Promise<void>];
/** Something on the page asks the server, which then says the sign-in is over. */
const askTheServer = (page: Page) => page.getByTestId('top-hud-messages').click();
const endings: Ending[] = [
  ['she logged out', (page) => page.getByTestId('logout-button').click()],
  [
    'her sign-in ran out',
    async (page, first) => {
      await endRenewals(first.userId);
      await page.context().clearCookies({ name: 'accessToken' });
      await askTheServer(page);
    },
  ],
  [
    'staff banned her',
    async (page, first) => {
      await banPlayer(first.userId, page.request);
      await askTheServer(page);
    },
  ],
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

  await backTo(page, bank);

  await expect(coins(page)).toHaveText(`${secondCoins} EQ`);
  await expectNothingWasShown(page);
});

test('a ban nobody has met yet: the page that comes back asks, and lets go of her', async ({
  page,
  context,
  players,
}) => {
  await prepare(context);
  await signIn(page, players.first, firstCoins);
  const bank = await leaveTheBankBehind(page);
  await banPlayer(players.first.userId, page.request);

  await backTo(page, bank);

  await expectAddress(page, '/login');
  await expect(page.getByText(firstCoins)).toHaveCount(0);
});

for (const connection of ['working', 'lost'] as const) {
  test(`the same player, connection ${connection}: her page as she left it, in every frame`, async ({
    page,
    context,
    players,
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
    if (connection === 'lost') await page.route('**/api/**', (route) => route.abort());

    await backTo(page, bank);

    await expect
      .poll(async () => (await framesSinceReturn(page)).length)
      .toBeGreaterThanOrEqual(50);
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
