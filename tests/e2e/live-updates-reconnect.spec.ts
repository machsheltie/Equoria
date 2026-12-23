/**
 * Live updates come back by themselves (Equoria-i949y).
 *
 * The connection is cut by its host after about 15 minutes, when the access token
 * has run out as well. The browser's own retry is then refused, and it never
 * tries again. Real browser, server, database and sign-ins; only the cut is made
 * by the spec (helpers/cuttableServer.ts), and the token's end by removing its
 * cookie.
 */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';
import { startCuttableServer, streamPath, type CuttableServer } from './helpers/cuttableServer';

const refreshPath = '/api/v1/auth/refresh-token';
const idleWatch = 60_000;
/** The browser's own 3 s, our 1 to 5 s, and the answers. */
const recovery = { timeout: 20_000 };

const test = base.extend<{
  game: CuttableServer;
  player: SeededPlayerSession;
  other: SeededPlayerSession;
}>({
  // Empty jar: this suite brings its own players (see session-lifetime.spec.ts).
  storageState: { cookies: [], origins: [] },
  game: async ({ playwright: _playwright }, use) => {
    const game = await startCuttableServer();
    await use(game);
    await game.close();
  },
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 734_512, 0);
    await use(player);
    await player.context.close();
  },
  other: async ({ browser }, use) => {
    const other = await createSeededPlayerSession(browser);
    await fillTopBar(other.userId, 291_846, 0);
    await use(other);
    await other.context.close();
  },
});
test.setTimeout(240_000);

const coins = (page: Page) => page.getByTestId('coins-display');
const statuses = (game: CuttableServer, path: string) =>
  game.to(path).map((request) => request.status);

/** The player's Messages page in one more tab, with its live connection open. */
async function openTab(context: BrowserContext, game: CuttableServer) {
  const open = statuses(game, streamPath).filter((status) => status === 200).length;
  const page = await context.newPage();
  await page.goto(`${game.origin}/messages`);
  await expect(coins(page)).toHaveText('734,512 EQ');
  await expect
    .poll(() => statuses(game, streamPath).filter((status) => status === 200).length)
    .toBe(open + 1);
  return page;
}

/** The access token runs out; the sign-in itself is still good. */
const endAccessToken = (context: BrowserContext) => context.clearCookies({ name: 'accessToken' });

/** Lets the answers under way arrive, then sees no API request for a minute. */
async function expectNoRequestsWhileIdle(game: CuttableServer) {
  await expect
    .poll(() => Date.now() - (game.requests.at(-1)?.at ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(4_000);
  const before = game.requests.length;
  await new Promise((resolve) => setTimeout(resolve, idleWatch));
  expect(game.requests.slice(before)).toEqual([]);
}

test('a refused live connection: one renewal, one new stream, and new messages arrive', async ({
  player,
  other,
  game,
}) => {
  const page = await openTab(player.context, game);
  await endAccessToken(player.context);
  game.setAway(true);
  game.cut();
  // The host answers the browser's own retry while the server restarts.
  await expect.poll(() => statuses(game, streamPath), recovery).toEqual([200, 502]);
  game.setAway(false);

  await expect.poll(() => statuses(game, streamPath), recovery).toEqual([200, 502, 200]);
  expect(statuses(game, refreshPath).filter((status) => status !== 502)).toEqual([200]);

  const sent = await other.request.post('/api/v1/messages', {
    data: { recipientId: player.userId, subject: 'Hay', content: 'The hay is in.' },
    headers: { 'X-CSRF-Token': other.csrfToken },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  await expect(page.getByRole('link', { name: 'Messages, 1 unread' })).toBeVisible();
  await expect(page.getByText('Hay', { exact: true })).toBeVisible();
  await expectNoRequestsWhileIdle(game);
});

test('two tabs whose connection and network both went away come back', async ({ player, game }) => {
  const pages = [await openTab(player.context, game), await openTab(player.context, game)];
  await player.context.setOffline(true);
  await endAccessToken(player.context);
  game.cut();
  // Longer than the browser's own first retry.
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  const before = game.to(streamPath).length;
  await player.context.setOffline(false);

  const reopened = () =>
    statuses(game, streamPath)
      .slice(before)
      .filter((status) => status === 200).length;
  await expect.poll(reopened, { timeout: 40_000 }).toBe(2);
  const renewals = statuses(game, refreshPath);
  expect(renewals.length).toBeGreaterThan(0);
  expect(renewals.every((status) => status === 200)).toBe(true);
  for (const page of pages) {
    await expect(page).toHaveURL(`${game.origin}/messages`);
    await expect(coins(page)).toHaveText('734,512 EQ');
  }
  await expectNoRequestsWhileIdle(game);
  expect(reopened()).toBe(2);
});

test('a page whose browser now holds another player loads the start page for them', async ({
  player,
  other,
  game,
}) => {
  const page = await openTab(player.context, game);
  // Another tab of the same browser: the log-in replaces the cookies of both.
  const login = await player.request.post('/api/v1/auth/login', {
    data: { email: other.email, password: 'Password123!' },
  });
  expect(login.status()).toBe(200);
  game.cut();

  await expect(page).toHaveURL(`${game.origin}/`, recovery);
  await expect(coins(page)).toHaveText('291,846 EQ');
  await page.goBack();
  await expect(page).toHaveURL(`${game.origin}/messages`);
  await expect(coins(page)).toHaveText('291,846 EQ');
  await expectNoRequestsWhileIdle(game);
});

test('Log Out during a recovery ends it', async ({ player, game }) => {
  const page = await openTab(player.context, game);
  await endAccessToken(player.context);
  game.cut();
  await expect.poll(() => statuses(game, streamPath), recovery).toEqual([200, 401]);
  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expectNoRequestsWhileIdle(game);
  expect(statuses(game, streamPath)).toEqual([200, 401]);
});
