/**
 * A log-out that does not reach the server is not shown as done: the card stays, in
 * every tab and after a reload, until the server has ended the sign-in (Equoria-vsjlv).
 *
 * Real log-in, server, database and tabs. The log-out request alone is lost on its way,
 * as on a dropped connection; no answer is made up.
 */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';

const coinsText = '734,512';
const nextCoinsText = '291,846';
const logout = '**/api/v1/auth/logout';

const test = base.extend<{ player: SeededPlayerSession; next: SeededPlayerSession }>({
  // Empty jar: they sign in themselves, and each test ends that sign-in.
  storageState: { cookies: [], origins: [] },
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 734_512, 0);
    await use(player);
    await player.context.close();
  },
  next: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 291_846, 0);
    await use(player);
    await player.context.close();
  },
});
test.setTimeout(120_000);

const coins = (page: Page) => page.getByTestId('coins-display');
const card = (page: Page) => page.getByRole('alert').filter({ hasText: "You're Still Signed In" });
const loginForm = (page: Page) => page.getByRole('button', { name: 'Enter', exact: true });

async function signIn(page: Page, player: SeededPlayerSession, shown: string) {
  await page.goto('/login');
  await page.locator('#email').fill(player.email);
  await page.locator('#password').fill('Password123!');
  await loginForm(page).click();
  await expect(coins(page)).toHaveText(`${shown} EQ`);
}
const loseLogouts = (context: BrowserContext) => context.route(logout, (route) => route.abort());

/**
 * Does `what`, which makes the page send a log-out, and waits until that one is lost. A
 * page loaded with the card sends one by itself, and the card shows before it is on its
 * way: unless it is lost first, it gets through once the line is back.
 */
async function lose(page: Page, what: () => Promise<unknown>) {
  const lost = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/auth/logout'));
  await what();
  await lost;
}

async function expectCard(page: Page) {
  await expect(card(page)).toBeVisible();
  await expect(page.getByText(coinsText)).toHaveCount(0);
}

test('the card stays through a reload, and the log-out is finished when it gets through', async ({
  page,
  context,
  player,
}) => {
  await signIn(page, player, coinsText);
  await loseLogouts(context);
  await lose(page, () => page.getByTestId('logout-button').click());
  await expectCard(page);
  await lose(page, () => page.reload());
  await expectCard(page);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await expect(card(page).getByRole('button', { name: 'Try Again' })).toBeInViewport();
  }

  await context.unroute(logout);
  await card(page).getByRole('button', { name: 'Try Again' }).click();
  await expect(loginForm(page)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.goBack();
  await expect(loginForm(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.goto('/stable');
  await expect(loginForm(page)).toBeVisible();
});

test('two tabs: both show the card and both leave it', async ({ page, context, player }) => {
  await signIn(page, player, coinsText);
  const other = await context.newPage();
  await other.goto('/bank');
  await expect(coins(other)).toHaveText(`${coinsText} EQ`);
  await loseLogouts(context);
  await lose(page, () => page.getByTestId('logout-button').click());
  await expectCard(page);
  await expectCard(other);

  await context.unroute(logout);
  await card(page).getByRole('button', { name: 'Try Again' }).click();
  await expect(loginForm(page)).toBeVisible();
  await expect(loginForm(other)).toBeVisible();
  await expect(other.getByText(coinsText)).toHaveCount(0);
});

test('the tab is closed on the card: the next page opened in the browser logs her out', async ({
  page,
  context,
  player,
}) => {
  await signIn(page, player, coinsText);
  await loseLogouts(context);
  await lose(page, () => page.getByTestId('logout-button').click());
  await expectCard(page);
  await page.close();

  const later = await context.newPage();
  await lose(later, () => later.goto('/bank'));
  await expectCard(later);
  await context.unroute(logout);
  await card(later).getByRole('button', { name: 'Try Again' }).click();
  await expect(loginForm(later)).toBeVisible();
  await later.goto('/bank');
  await expect(loginForm(later)).toBeVisible();
});

test('once it is finished it never touches the next player', async ({
  page,
  context,
  player,
  next,
}) => {
  await signIn(page, player, coinsText);
  await loseLogouts(context);
  await lose(page, () => page.getByTestId('logout-button').click());
  await expectCard(page);
  await context.unroute(logout);
  await card(page).getByRole('button', { name: 'Try Again' }).click();
  await expect(loginForm(page)).toBeVisible();

  await signIn(page, next, nextCoinsText);
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/auth/logout')) sent.push(request.url());
  });
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.goto('/bank');
  await expect(coins(page)).toHaveText(`${nextCoinsText} EQ`);
  await page.reload();
  await expect(coins(page)).toHaveText(`${nextCoinsText} EQ`);
  expect(sent).toEqual([]);
});
