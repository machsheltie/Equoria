/**
 * Settings, the stable name, the inventory, friends, Unblock and Report keep the
 * keyboard's place (Equoria-r4j5y).
 *
 * A real browser takes the focus off a button that is disabled or taken away, and
 * a page test does not. So this presses with the keyboard only, in a real browser.
 *
 * The server and its answers are real. The spec only keeps a request waiting, or
 * loses it or its answer on the way.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const test = base.extend<{
  player: SeededPlayerSession;
  otherPlayer: SeededPlayerSession;
  thirdPlayer: SeededPlayerSession;
}>({
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  // A fixture, so its context is closed when the test fails too.
  otherPlayer: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  thirdPlayer: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ player }, use) => use(player.storageStatePath),
});

/** The way to one address: open, holding its requests back, or losing them. */
async function lineTo(page: Page, path: string | RegExp, method: string) {
  let released: Promise<void> | undefined;
  const line = {
    /** Requests sent to the address so far. */
    sent: 0,
    lost: false,
    /** The server gets the request and keeps it; only the answer is lost. */
    answerLost: false,
    release: () => {},
    hold: () => {
      released = new Promise<void>((resolve) => (line.release = resolve));
    },
  };
  await page.route(
    (url) => (typeof path === 'string' ? url.pathname === path : path.test(url.pathname)),
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      line.sent += 1;
      await released;
      if (line.lost) return route.abort();
      if (line.answerLost) {
        await route.fetch();
        return route.abort();
      }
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

/**
 * The save is over and left nothing to save. Not `toBeDisabled`, which the busy
 * button's aria-disabled already satisfies.
 */
async function savedAll(save: Locator) {
  await expect(save).toHaveJSProperty('disabled', true);
}

/** The page has drawn twice, so whatever was to move the focus has done it. */
async function drawn(page: Page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}

test('Save Changes keeps the keyboard through a refusal and a save', async ({
  page,
  player,
  otherPlayer,
}) => {
  const line = await lineTo(page, '/api/v1/auth/profile', 'PUT');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const field = page.getByLabel('Username');
  await expect(field).toHaveValue(player.username);
  const save = page.getByTestId('settings-save-account');

  // Refused: another player has the name.
  await field.fill(otherPlayer.username);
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
});

/** Settings, read in, with the way to the profile write. */
async function accountSettings(page: Page, player: SeededPlayerSession) {
  const line = await lineTo(page, '/api/v1/auth/profile', 'PUT');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const field = page.getByLabel('Username');
  await expect(field).toHaveValue(player.username);
  const save = page.getByTestId('settings-save-account');
  const heading = page.getByRole('heading', { name: 'Account Settings' });
  const newName = (ending: string) => `${player.username.slice(0, 26)}_${ending}`;
  return { line, field, save, heading, newName };
}

test('Save Changes pressed by mouse moves no focus', async ({ page, player }) => {
  const { line, field, save, newName } = await accountSettings(page, player);
  await field.fill(newName('one'));
  line.hold();
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  line.release();
  await savedAll(save);
  await expect(field).not.toBeFocused();
});

test('a player who has gone elsewhere during a save stays there', async ({ page, player }) => {
  const { line, field, save, heading, newName } = await accountSettings(page, player);

  // To another button.
  await field.fill(newName('one'));
  line.hold();
  await pressByKeyboard(page, save);
  await expect(save).toHaveAttribute('aria-busy', 'true');
  const elsewhere = page.getByTestId('settings-show-password-form');
  await elsewhere.focus();
  line.release();
  await savedAll(save);
  await expect(elsewhere).toBeFocused();

  // To blank page, with the mouse.
  await field.fill(newName('two'));
  line.hold();
  await pressByKeyboard(page, save);
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await heading.click();
  line.release();
  await savedAll(save);
  await expect(field, 'focus after a click on blank page').not.toBeFocused();
});

test('a save with no answer pulls no focus later from a player on blank page', async ({
  page,
  player,
}) => {
  const { line, field, save, heading, newName } = await accountSettings(page, player);
  await field.fill(newName('one'));
  line.answerLost = true;
  await pressByKeyboard(page, save);
  await expect(page.getByTestId('settings-account').getByRole('alert')).toBeVisible();
  await heading.click();

  // The server had kept the name: the read on coming back to the tab says so.
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await savedAll(save);
  await expect(field, 'focus after the later read').not.toBeFocused();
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

/** The recovery address form, open and filled, with the way to its request. */
async function recoveryForm(page: Page, typed: string) {
  const line = await lineTo(page, '/api/v1/auth/email-change/request', 'POST');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const section = page.getByTestId('settings-recovery-address');
  await pressByKeyboard(page, section.getByRole('button', { name: 'Use a different address' }));
  const email = section.getByLabel('New Email Address');
  await email.fill(`e2e_moved_${Date.now()}@example.com`);
  const password = section.getByLabel('Current Password');
  await password.fill(typed);
  const submit = page.getByTestId('recovery-address-submit');
  const again = section.getByRole('button', { name: 'Choose a different address' });
  return { line, section, email, password, submit, again };
}

test('Enter in a recovery address field keeps the keyboard there', async ({ page }) => {
  const { line, section, email, password, submit, again } = await recoveryForm(
    page,
    'NotHerPassword1!'
  );

  // Refused, sent from the password field.
  line.hold();
  await pressByKeyboard(page, password);
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  await expect.soft(password, 'focus while busy').toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('x');
  await expect(password, 'nothing can be typed while it sends').toHaveValue('NotHerPassword1!');
  line.release();
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(password, 'focus after the refusal').toBeFocused();
  expect(line.sent).toBe(1);

  // Sent from the address field: the form goes.
  await password.fill('Password123!');
  line.hold();
  await pressByKeyboard(page, email);
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  await expect.soft(email, 'focus while busy').toBeFocused();
  line.release();
  await expect(submit).toHaveCount(0);
  await expect(again, 'focus after the send').toBeFocused();
  expect(line.sent).toBe(2);
});

test('the recovery address sent by mouse moves no focus', async ({ page }) => {
  const { line, submit, again } = await recoveryForm(page, 'Password123!');
  line.hold();
  await submit.click();
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  line.release();
  await expect(submit).toHaveCount(0);
  await expect(again).toBeVisible();
  await drawn(page);
  await expect(again).not.toBeFocused();
});

test('a player who has left the recovery form during the send stays there', async ({ page }) => {
  const { line, submit, again } = await recoveryForm(page, 'Password123!');
  line.hold();
  await pressByKeyboard(page, submit);
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  const username = page.getByLabel('Username');
  await username.focus();
  line.release();
  await expect(submit).toHaveCount(0);
  await expect(again).toBeVisible();
  await drawn(page);
  await expect(username).toBeFocused();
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

/** The inventory of a player with feed, and the way to the read of the feed details. */
async function inventoryWithFeed(
  page: Page,
  player: SeededPlayerSession,
  { detailsLost }: { detailsLost: boolean }
) {
  const bought = await player.request.post('/api/v1/feed-shop/purchase', {
    data: { feedTier: 'basic', packs: 1 },
    headers: { 'X-CSRF-Token': player.csrfToken },
  });
  expect(bought.status()).toBe(200);
  const line = await lineTo(page, '/api/v1/feed-shop/catalog', 'GET');
  line.lost = detailsLost;
  await page.goto('/inventory', { waitUntil: 'domcontentloaded' });
  const notice = page.getByTestId('feed-details-error');
  const again = notice.getByRole('button', { name: 'Try Again' });
  const feed = page.getByRole('button', { name: 'Basic Feed' });
  // The card that moves up to where the notice was.
  const first = page
    .getByTestId('inventory-grid')
    .getByTestId(/^inventory-item-/)
    .first();
  if (detailsLost) await expect(again).toBeVisible({ timeout: 30_000 });
  else await expect(feed).toContainText('Stat-roll');
  return { line, notice, again, feed, first };
}

test('the inventory keeps the keyboard after "Try Again" for feed details', async ({
  page,
  player,
}) => {
  test.setTimeout(120_000);
  const { line, notice, again, feed, first } = await inventoryWithFeed(page, player, {
    detailsLost: true,
  });

  // The notice goes while the details are read again, and comes back if they are lost.
  line.hold();
  await pressByKeyboard(page, again);
  await expect(notice).toHaveCount(0);
  line.release();
  await expect(again).toBeVisible({ timeout: 30_000 });
  await expect(again, 'focus after the failure').toBeFocused();

  line.lost = false;
  await page.keyboard.press('Enter');
  await expect(feed).toContainText('Stat-roll');
  await expect(notice).toHaveCount(0);
  await expect(first, 'focus after the details arrive').toBeFocused();
});

test('"Try Again" keeps the keyboard when the details are already on the page', async ({
  page,
  player,
}) => {
  test.setTimeout(120_000);
  await page.clock.install();
  const { line, notice, again, first } = await inventoryWithFeed(page, player, {
    detailsLost: false,
  });

  // Eleven minutes on the details are stale, and the read on coming back to the tab is lost.
  line.lost = true;
  await page.clock.fastForward('11:00');
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(again).toBeVisible({ timeout: 30_000 });

  const before = line.sent;
  line.hold();
  await pressAndInsist(page, again);
  await expect.poll(() => line.sent).toBe(before + 1);
  line.release();
  await expect(again).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(again, 'focus after the failure').toBeFocused();

  line.lost = false;
  await page.keyboard.press('Enter');
  await expect(notice).toHaveCount(0);
  await expect(first, 'focus after the details arrive').toBeFocused();
});

test('"Try Again" pressed offline keeps its place until the answer', async ({ page, player }) => {
  test.setTimeout(120_000);
  const { notice, again, first } = await inventoryWithFeed(page, player, { detailsLost: true });

  // Offline the read waits: nothing has arrived, so no card takes the keyboard.
  await page.context().setOffline(true);
  await pressByKeyboard(page, again);
  await expect(notice).toHaveCount(0);
  await expect.soft(first, 'focus while offline').not.toBeFocused();
  await page.context().setOffline(false);
  await expect(again).toBeVisible({ timeout: 30_000 });
  await expect(again, 'focus after the failure').toBeFocused();
});

test('"Try Again" pressed by mouse moves no focus', async ({ page, player }) => {
  test.setTimeout(120_000);
  const { line, notice, again, feed, first } = await inventoryWithFeed(page, player, {
    detailsLost: true,
  });
  line.lost = false;
  line.hold();
  await again.click();
  await expect(notice).toHaveCount(0);
  line.release();
  await expect(feed).toContainText('Stat-roll');
  await drawn(page);
  await expect(first).not.toBeFocused();
});

test('a player who has gone elsewhere during "Try Again" stays there', async ({ page, player }) => {
  test.setTimeout(120_000);
  const { line, notice, again, feed, first } = await inventoryWithFeed(page, player, {
    detailsLost: true,
  });

  // To a tab.
  const tab = page.getByRole('tab', { selected: true });
  line.hold();
  await pressByKeyboard(page, again);
  await expect(notice).toHaveCount(0);
  await tab.focus();
  line.release();
  await expect(again).toBeVisible({ timeout: 30_000 });
  await drawn(page);
  await expect(tab).toBeFocused();

  // To blank page, with the mouse.
  line.lost = false;
  line.hold();
  await pressByKeyboard(page, again);
  await expect(notice).toHaveCount(0);
  await page.getByRole('heading', { name: 'Inventory', exact: true }).click();
  line.release();
  await expect(feed).toContainText('Stat-roll');
  await drawn(page);
  await expect(first, 'focus after a click on blank page').not.toBeFocused();
});

/** The other player's profile, and the way to one thing done about the friendship. */
async function profileOf(page: Page, otherPlayer: SeededPlayerSession, action: string) {
  const path = `/api/v1/friends/${encodeURIComponent(otherPlayer.username)}/${action}`;
  const line = await lineTo(page, path, 'POST');
  await page.goto(`/players/${encodeURIComponent(otherPlayer.username)}`, {
    waitUntil: 'domcontentloaded',
  });
  const friendship = page.getByRole('group', { name: /^You and / });
  const ask = friendship.getByRole('button', { name: 'Ask to be friends' });
  const withdraw = friendship.getByRole('button', { name: /^Withdraw your request/ });
  return { line, friendship, ask, withdraw };
}

test('a friend button keeps the keyboard through a failure and an answer', async ({
  page,
  otherPlayer,
}) => {
  const { line, friendship, ask, withdraw } = await profileOf(page, otherPlayer, 'ask');

  line.lost = true;
  line.hold();
  await pressAndInsist(page, ask);
  line.release();
  await expect(friendship.getByRole('alert')).toBeVisible();
  await expect(ask, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, ask);
  line.release();
  await expect(withdraw, 'focus after the answer').toBeFocused();
  expect(line.sent).toBe(2);
});

test('a player who has gone to blank page while asking stays there', async ({
  page,
  otherPlayer,
}) => {
  const { line, friendship, ask, withdraw } = await profileOf(page, otherPlayer, 'ask');
  line.hold();
  await pressByKeyboard(page, ask);
  await expect(ask).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('heading', { level: 1 }).click();
  line.release();
  await expect(withdraw).toBeEnabled();
  await drawn(page);
  await expect(withdraw).not.toBeFocused();
  await expect(friendship).not.toBeFocused();
});

/** Blocks a player the way the game does. */
async function block(player: SeededPlayerSession, other: SeededPlayerSession) {
  const done = await player.request.put(`/api/v1/player-blocks/${other.userId}`, {
    data: { kind: 'block' },
    headers: { 'X-CSRF-Token': player.csrfToken },
  });
  expect(done.status(), await done.text()).toBe(200);
}

test('Unblock keeps the keyboard, then hands it to the next player and the heading', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  await block(player, otherPlayer);
  await block(player, thirdPlayer);
  const line = await lineTo(page, /^\/api\/v1\/player-blocks\/[^/]+$/, 'DELETE');
  await page.goto('/settings?section=blocked', { waitUntil: 'domcontentloaded' });
  const section = page.getByTestId('settings-blocked');
  const undo = section.getByRole('button', { name: /^Unblock / });
  await expect(undo).toHaveCount(2);
  const names = await undo.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!));
  const first = section.getByRole('button', { name: names[0] });
  const second = section.getByRole('button', { name: names[1] });

  line.lost = true;
  line.hold();
  await pressAndInsist(page, first);
  await expect(second).toBeDisabled();
  line.release();
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(first, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, first);
  line.release();
  await expect(first).toHaveCount(0);
  await expect(second, 'focus on the next player').toBeFocused();
  // Enter held down: the repeats unblock nobody else.
  await page.keyboard.down('Enter');
  await expect(second).toHaveCount(0);
  await page.keyboard.up('Enter');
  await expect(
    section.getByRole('heading', { name: 'Muted and Blocked Players' }),
    'focus when nobody is left'
  ).toBeFocused();
  expect(line.sent).toBe(3);
});

test('Enter held down on Unblock takes off one player', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  await block(player, otherPlayer);
  await block(player, thirdPlayer);
  const line = await lineTo(page, /^\/api\/v1\/player-blocks\/[^/]+$/, 'DELETE');
  await page.goto('/settings?section=blocked', { waitUntil: 'domcontentloaded' });
  const undo = page.getByTestId('settings-blocked').getByRole('button', { name: /^Unblock / });
  await expect(undo).toHaveCount(2);
  await undo.first().focus();
  await page.keyboard.down('Enter');
  await expect(undo).toHaveCount(1);
  await expect(undo).toBeFocused();
  // A second keydown of a key still down is a repeat.
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await drawn(page);
  await expect(undo).toBeEnabled();
  expect(line.sent).toBe(1);
});

test('a report keeps the keyboard through a failure and a send', async ({
  page,
  player,
  otherPlayer,
}) => {
  const written = await otherPlayer.request.post('/api/v1/messages', {
    data: { recipientId: player.userId, subject: 'Hay', content: 'The hay is in.' },
    headers: { 'X-CSRF-Token': otherPlayer.csrfToken },
  });
  expect(written.status(), await written.text()).toBe(201);
  const line = await lineTo(page, /^\/api\/v1\/messages\/\d+\/report$/, 'POST');
  await page.goto('/messages', { waitUntil: 'domcontentloaded' });
  await page.getByText('Hay', { exact: true }).click();
  await pressByKeyboard(page, page.getByRole('button', { name: 'Report', exact: true }));
  const reason = page.getByRole('radio').first();
  await reason.check();
  const send = page.getByRole('button', { name: 'Send report' });

  line.lost = true;
  line.hold();
  await pressAndInsist(page, send);
  line.release();
  await expect(page.locator('.forum-report-form').getByRole('alert')).toBeVisible();
  await expect(send, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, send);
  line.release();
  await expect(send).toHaveCount(0);
  await expect(page.locator('.forum-report-done'), 'focus after the send').toBeFocused();
  expect(line.sent).toBe(2);
});
