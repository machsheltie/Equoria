/**
 * A page loaded again while the game cannot be reached for a moment keeps the
 * player there with Try Again; a sign-in that is really over still ends at the
 * login page (Equoria-33ivq, owner ruling Q-DESK-1087).
 *
 * Real log-in, server, database and sign-in end. The profile request is lost on
 * its way, as on a dropped connection; no answer is made up. The server's own 503
 * is proved in backend/modules/auth/__tests__/signInCheckFault.integration.test.mjs
 * and what the page does with it in
 * frontend/src/lib/http/__tests__/sessionRenewal.test.tsx.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { endRenewals } from './fixtures/accountStanding';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';

const coinsText = '734,512';
const profile = '**/api/v1/auth/profile';

const test = base.extend<{ player: SeededPlayerSession }>({
  // Per test: one of them ends the player's sign-in.
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await fillTopBar(player.userId, 734_512, 0);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ player }, use) => use(player.storageStatePath),
});
test.setTimeout(120_000);

const card = (page: Page) => page.getByRole('alert').filter({ hasText: 'Connection problem' });
const tryAgain = (page: Page) => card(page).getByRole('button', { name: 'Try Again' });

async function openBankThenReloadWithoutProfile(page: Page, beforeReload = async () => {}) {
  await page.goto('/bank');
  await expect(page.getByTestId('coins-display')).toHaveText(`${coinsText} EQ`);
  await beforeReload();
  await page.route(profile, (route) => route.abort());
  await page.reload();
  await expect(card(page)).toBeVisible();
  await expect(page).toHaveURL(/\/bank$/);
  await expect(page.getByText(coinsText)).toHaveCount(0);
}

test('a signed-in player stays on the page, and Try Again opens it', async ({ page }) => {
  await openBankThenReloadWithoutProfile(page);

  // Still out of reach: the same card, the same address.
  const lost = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/auth/profile'));
  await tryAgain(page).click();
  await lost;
  await expect(tryAgain(page)).toBeVisible();
  await expect(page).toHaveURL(/\/bank$/);

  await page.unroute(profile);
  await tryAgain(page).click();
  await expect(page.getByTestId('coins-display')).toHaveText(`${coinsText} EQ`);
  await expect(page).toHaveURL(/\/bank$/);
});

test('a player whose sign-in is over sees nothing of hers, then the login page', async ({
  page,
  context,
  player,
}) => {
  await openBankThenReloadWithoutProfile(page, async () => {
    await endRenewals(player.userId);
    await context.clearCookies({ name: 'accessToken' });
  });

  await page.unroute(profile);
  await tryAgain(page).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('#email')).toBeVisible();
});
