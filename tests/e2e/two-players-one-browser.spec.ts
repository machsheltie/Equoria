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

test('a tab that missed the change: its button does nothing for the other player', async ({
  page,
  context,
  first,
  second,
}) => {
  await page.addInitScript(() =>
    window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true)
  );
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
