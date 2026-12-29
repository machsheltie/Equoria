/**
 * A page leaves for the login page by itself when its sign-in ends on another
 * device (Equoria-hbgar). Real browser, server, database and sign-ins; the
 * forwarding server only writes down what the page asked (helpers/cuttableServer.ts).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { startCuttableServer, streamPath, type CuttableServer } from './helpers/cuttableServer';
import { resolveE2eBackendPort } from './helpers/e2eTestStack.mjs';
import { safeAnswer } from './helpers/safeAnswer';

const test = base.extend<{ game: CuttableServer; player: SeededPlayerSession }>({
  // Empty jar: this suite brings its own player (see session-lifetime.spec.ts).
  storageState: { cookies: [], origins: [] },
  game: async ({ playwright: _playwright }, use) => {
    const game = await startCuttableServer({ streamPort: Number(resolveE2eBackendPort()) });
    await use(game);
    await game.close();
  },
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
});
test.setTimeout(90_000);

const streams = (game: CuttableServer) => game.to(streamPath).map((request) => request.status);

/** The player's Messages page, with its live connection open. */
async function openMessages(player: SeededPlayerSession, game: CuttableServer): Promise<Page> {
  const page = await player.context.newPage();
  await page.goto(`${game.origin}/messages`);
  await expect.poll(() => streams(game)).toEqual([200]);
  await expect(page).toHaveURL(`${game.origin}/messages`);
  return page;
}

test('a password change on another device brings the page to the login page', async ({
  player,
  game,
  browser,
}) => {
  const page = await openMessages(player, game);
  const elsewhere = await browser.newContext({
    baseURL: 'http://localhost:3000',
    storageState: { cookies: [], origins: [] },
  });
  try {
    const login = await elsewhere.request.post('/api/v1/auth/login', {
      data: { email: player.email, password: 'Password123!' },
    });
    expect(await safeAnswer(login), 'signing in elsewhere').toEqual({ status: 200 });
    const { csrfToken } = await (await elsewhere.request.get('/api/v1/auth/csrf-token')).json();
    const changed = await elsewhere.request.post('/api/v1/auth/change-password', {
      data: { oldPassword: 'Password123!', newPassword: 'Another456!Pass' },
      headers: { 'X-CSRF-Token': csrfToken },
    });
    expect(changed.status(), await changed.text()).toBe(200);

    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 20_000 });
  } finally {
    await elsewhere.close();
  }
});

test('a renewal changes nothing on the page', async ({ player, game }) => {
  const page = await openMessages(player, game);

  const renewed = await player.request.post('/api/v1/auth/refresh-token');
  expect(await safeAnswer(renewed), 'renewing the sign-in').toEqual({ status: 200 });

  // Longer than the browser's own 3 s before it opens a lost connection again.
  await new Promise((resolve) => setTimeout(resolve, 6_000));
  expect(streams(game)).toEqual([200]);
  await expect(page).toHaveURL(`${game.origin}/messages`);
});
