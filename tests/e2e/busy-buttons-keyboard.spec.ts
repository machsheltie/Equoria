/**
 * Settings, the stable name and the inventory keep the keyboard's place
 * (Equoria-r4j5y).
 *
 * A real browser takes the focus off a button that is disabled or taken away, and
 * a page test does not. So this presses with the keyboard only, in a real browser.
 *
 * The server and its answers are real. The spec only keeps a request waiting or
 * loses it on its way.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const test = base.extend<{ player: SeededPlayerSession }>({
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ player }, use) => use(player.storageStatePath),
});

/** The way to one address: open, holding its requests back, or losing them. */
async function lineTo(page: Page, path: string, method: string) {
  let released: Promise<void> | undefined;
  const line = {
    /** Requests sent to the address so far. */
    sent: 0,
    lost: false,
    release: () => {},
    hold: () => {
      released = new Promise<void>((resolve) => (line.release = resolve));
    },
  };
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      line.sent += 1;
      await released;
      if (line.lost) return route.abort();
      return route.continue();
    }
  );
  return line;
}

/** Press the button by keyboard, then try to press it again while it is busy. */
async function pressAndInsist(page: Page, button: Locator) {
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect.soft(button, 'focus while busy').toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await button.dispatchEvent('click');
}

async function pressByKeyboard(page: Page, control: Locator) {
  await control.focus();
  await page.keyboard.press('Enter');
}

test('Save Changes keeps the keyboard through a refusal and a save', async ({
  page,
  player,
  browser,
}) => {
  const other = await createSeededPlayerSession(browser);
  const line = await lineTo(page, '/api/v1/auth/profile', 'PUT');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const field = page.getByLabel('Username');
  await expect(field).toHaveValue(player.username);
  const save = page.getByTestId('settings-save-account');

  // Refused: another player has the name.
  await field.fill(other.username);
  line.hold();
  await pressAndInsist(page, save);
  line.release();
  await expect(page.getByTestId('settings-account').getByRole('alert')).toBeVisible();
  await expect(save, 'focus after the refusal').toBeFocused();
  expect(line.sent).toBe(1);

  // Saved: there is nothing left to save, so the keyboard goes to the name.
  await field.fill(`${player.username.slice(0, 26)}_new`);
  line.hold();
  await pressAndInsist(page, save);
  line.release();
  await expect(save).toBeDisabled();
  await expect(field, 'focus after the save').toBeFocused();
  expect(line.sent).toBe(2);
  await other.context.close();
});

test('Change Password keeps the keyboard through a refusal', async ({ page }) => {
  const line = await lineTo(page, '/api/v1/auth/change-password', 'POST');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await pressByKeyboard(page, page.getByTestId('settings-show-password-form'));
  await page.getByLabel('Current Password').fill('NotHerPassword1!');
  await page.getByLabel('New Password (min 12 characters)').fill('AnotherPassword1!');
  await page.getByLabel('Confirm New Password').fill('AnotherPassword1!');
  const submit = page.getByTestId('settings-submit-password');

  line.hold();
  await pressAndInsist(page, submit);
  line.release();
  await expect(page.getByTestId('settings-password-form').getByRole('alert')).toBeVisible();
  await expect(submit, 'focus after the refusal').toBeFocused();
  expect(line.sent).toBe(1);
});

test('the recovery address keeps the keyboard through a refusal and a send', async ({ page }) => {
  const line = await lineTo(page, '/api/v1/auth/email-change/request', 'POST');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const section = page.getByTestId('settings-recovery-address');
  await pressByKeyboard(page, section.getByRole('button', { name: 'Use a different address' }));
  await section.getByLabel('New Email Address').fill(`e2e_moved_${Date.now()}@example.com`);
  const password = section.getByLabel('Current Password');
  await password.fill('NotHerPassword1!');
  const submit = page.getByTestId('recovery-address-submit');

  line.hold();
  await pressAndInsist(page, submit);
  line.release();
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(submit, 'focus after the refusal').toBeFocused();
  expect(line.sent).toBe(1);

  await password.fill('Password123!');
  line.hold();
  await pressAndInsist(page, submit);
  line.release();
  await expect(submit).toHaveCount(0);
  await expect(
    section.getByRole('button', { name: 'Choose a different address' }),
    'focus after the send'
  ).toBeFocused();
  expect(line.sent).toBe(2);
});

test('naming the stable keeps the keyboard on Save while it saves', async ({ page }) => {
  const line = await lineTo(page, '/api/v1/auth/profile', 'PUT');
  await page.goto('/stable', { waitUntil: 'domcontentloaded' });
  await pressByKeyboard(page, page.getByRole('button', { name: 'Name your stable' }));
  const field = page.getByRole('textbox', { name: 'Stable name' });
  await field.fill('Moonlit Meadow');
  const save = page.getByRole('button', { name: 'Save', exact: true });

  // Lost on the way: the field takes the keyboard back, as before.
  line.hold();
  line.lost = true;
  await pressAndInsist(page, save);
  line.release();
  await expect(page.locator('.stable-plate__refused')).toBeVisible();
  await expect(field, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, save);
  line.release();
  await expect(
    page.getByRole('button', { name: 'Rename your stable' }),
    'focus after the save'
  ).toBeFocused();
  expect(line.sent).toBe(2);
});

test('the inventory keeps the keyboard after "Try Again" for feed details', async ({
  page,
  player,
}) => {
  test.setTimeout(120_000);
  const bought = await player.request.post('/api/v1/feed-shop/purchase', {
    data: { feedTier: 'basic', packs: 1 },
    headers: { 'X-CSRF-Token': player.csrfToken },
  });
  expect(bought.status()).toBe(200);
  const line = await lineTo(page, '/api/v1/feed-shop/catalog', 'GET');
  line.lost = true;
  await page.goto('/inventory', { waitUntil: 'domcontentloaded' });
  const notice = page.getByTestId('feed-details-error');
  const again = notice.getByRole('button', { name: 'Try Again' });
  await expect(again).toBeVisible({ timeout: 30_000 });

  // The notice goes while the details are read again, and comes back if they are lost.
  line.hold();
  await pressByKeyboard(page, again);
  await expect(notice).toHaveCount(0);
  line.release();
  await expect(again).toBeVisible({ timeout: 30_000 });
  await expect(again, 'focus after the failure').toBeFocused();

  line.lost = false;
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Basic Feed' })).toContainText('Stat-roll');
  await expect(notice).toHaveCount(0);
  // The card that moved up to where the notice was.
  const first = page
    .getByTestId('inventory-grid')
    .getByTestId(/^inventory-item-/)
    .first();
  await expect(first, 'focus after the details arrive').toBeFocused();
});
