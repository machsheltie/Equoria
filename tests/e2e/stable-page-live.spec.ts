/**
 * The stable page at `/`, with the real server, database and sign-in
 * (Equoria-7ho8q.6.9): old links, Back, the player's own barns, the next player at the
 * same computer, the keyboard, and how soon a large stable is there. What needs odd or
 * late answers is in stable-page.spec.ts.
 */
import { test as base, expect, type Page, type Response } from '@playwright/test';
import { giveBarnSpaces } from './fixtures/barnSpaces';
import { playerWithHorses } from './fixtures/playerWithHorses';
import type { SeededPlayerSession } from './fixtures/seededPlayer';
import { screenName } from './helpers/rosterPage';

const test = base.extend<object, { few: SeededPlayerSession; many: SeededPlayerSession }>({
  storageState: { cookies: [], origins: [] },
  few: [
    async ({ browser }, use) => {
      const player = await playerWithHorses(browser, 12);
      await giveBarnSpaces(player.userId, 3);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker', timeout: 180_000 },
  ],
  many: [
    async ({ browser }, use) => {
      // One more than the server sends at once.
      const player = await playerWithHorses(browser, 201);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker', timeout: 600_000 },
  ],
});
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });
test.setTimeout(120_000);

const cards = (page: Page) => page.getByTestId('horse-card');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const logout = (page: Page) => page.getByTestId('logout-button').click();

async function fillSignIn(page: Page, player: SeededPlayerSession) {
  await page.locator('#email').fill(player.email);
  await page.locator('#password').fill('Password123!');
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
}

async function signIn(page: Page, player: SeededPlayerSession) {
  await page.goto('/login');
  await fillSignIn(page, player);
  await expect(page).toHaveURL('/');
  await expect(cards(page).first()).toBeVisible();
}

test('an old /stable link opens the same page with all that was in it, and Back leaves it', async ({
  page,
  few,
}) => {
  await signIn(page, few);
  await page.goto('/bank');
  await page.goto('/stable?barn=stallions&order=oldest');
  await expect(page).toHaveURL('/?barn=stallions&order=oldest');
  await expect(tab(page, 'Stallions')).toHaveAttribute('aria-selected', 'true');
  await expect(cards(page)).toHaveCount(5);
  await page.goBack();
  await expect(page).toHaveURL('/bank');
});

test('Back to an old /stable address gives back its own place, not a newer visit at the same address', async ({
  page,
  few,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await signIn(page, few);
  const place = () => page.evaluate(() => Math.round(scrollY));
  const scrollTo = async (top: number) => {
    await expect(cards(page)).toHaveCount(12);
    await page.evaluate((to) => window.scrollTo(0, to), top);
    await expect.poll(place).toBe(top);
    await page.waitForTimeout(400); // the place is kept a moment after the last scroll
  };
  await scrollTo(500);
  // The entry as a tab holds it that was open before the page moved to `/`.
  await page.evaluate(() => history.replaceState(history.state, '', '/stable'));
  await page.goto('/bank');
  await page.getByTestId('bottom-nav-home').click();
  await page
    .getByRole('dialog', { name: 'Home' })
    .getByRole('link', { name: 'Stable', exact: true })
    .click();
  await expect(page).toHaveURL('/');
  await scrollTo(120);
  await page.goto('/bank');

  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect.poll(place).toBe(120);
  await page.goBack();
  await expect(page).toHaveURL('/bank');
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(cards(page)).toHaveCount(12);
  await page.waitForTimeout(400);
  expect(await place()).toBe(500);
});

for (const list of [false, true]) {
  test(`a horse and Back: tab, search, place and focus are as they were, in the ${list ? 'list' : 'cards'}`, async ({
    page,
    few,
  }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await signIn(page, few);
    await tab(page, 'Mares').click();
    await page.getByRole('searchbox').fill('meadow');
    await expect(page).toHaveURL('/?barn=mares&search=meadow');
    if (list) await page.getByRole('button', { name: 'List view' }).click();
    const horse = list
      ? page.getByRole('table').getByRole('link', { name: /^Meadow/ })
      : cards(page);
    await expect(horse).toHaveCount(6);
    await page.waitForTimeout(450); // the second half of a double click is over
    await horse.last().scrollIntoViewIfNeeded();
    const link = (await horse.last().getAttribute('href'))!;
    const before = await page.evaluate(() => scrollY);
    await horse.last().click();
    await expect(page).toHaveURL(link);
    await expect(page.getByTestId('horse-detail-overview')).toBeVisible();
    await page.goBack();
    await expect(page.locator(`main a[href="${link}"]`).first()).toBeFocused();
    await expect(tab(page, 'Mares')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('searchbox')).toHaveValue('meadow');
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThanOrEqual(2);
    if (list) await page.getByRole('button', { name: 'Grid view' }).click();
  });
}

test("the player's own barns: made, filled, renamed, made Active, emptied and removed", async ({
  page,
  few,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, few);
  const barns = page.locator('.stable-barns');
  const press = (name: string) => barns.getByRole('button', { name, exact: true }).click();
  const barn = (name: string) => barns.getByRole('button', { name: new RegExp(`^${name}`) });
  await press('New Barn');
  await barns.getByLabel('Name your new barn').fill('Show String');
  await press('Create Barn');
  await expect(barn('Show String')).toBeVisible();

  await press('Move a Horse');
  await barns.getByRole('combobox', { name: 'Horse' }).selectOption({ label: 'Meadow 1' });
  await barns.getByLabel('To barn').selectOption({ label: 'Show String' });
  await press('Move Horse');
  await expect(barn('Show String')).toContainText('1');
  await barn('Show String').click();
  await expect(cards(page)).toHaveCount(1);
  await expect(page).toHaveURL(/\/\?barn=\d+$/);

  await press('Edit Barn');
  await barns.getByLabel('Barn name').fill('Young Hopefuls');
  await press('Rename');
  await expect(barn('Young Hopefuls')).toBeVisible();
  await press('Make Active for Shows');
  await expect(barns.getByRole('button', { name: 'Clear Active Barn' })).toBeVisible();
  // The server has all of it, not only this page.
  await page.reload();
  await expect(barn('Young Hopefuls')).toContainText('Active');
  await expect(cards(page)).toHaveCount(1);

  await press('Edit Barn');
  await barns.getByRole('button', { name: 'Take Meadow 1 Out' }).click();
  await expect(page.getByText('No horses in Young Hopefuls yet')).toBeVisible();
  await press('Remove Barn');
  await expect(barn('Young Hopefuls')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(12);
  await expect(page).toHaveURL('/');
});

for (const [way, leave, address] of [
  ['a horse card', (page: Page) => cards(page).first().click(), /\/horses\/\d+$/],
  [
    'the bottom menu',
    async (page: Page) => {
      await page.getByTestId('bottom-nav-world').click();
      await page.locator('a[href="/vet"]').first().click();
    },
    /\/vet$/,
  ],
] as const) {
  test(`leaving by ${way} while the server is slow to remove a barn is final`, async ({
    page,
    few,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, few);
    const barns = page.locator('.stable-barns');
    const press = (name: string) => barns.getByRole('button', { name, exact: true }).click();
    const name = `Going ${way}`;
    await press('New Barn');
    await barns.getByLabel('Name your new barn').fill(name);
    await press('Create Barn');
    await press('Move a Horse');
    await barns.getByRole('combobox', { name: 'Horse' }).selectOption({ label: 'Meadow 2' });
    await barns.getByLabel('To barn').selectOption({ label: name });
    await press('Move Horse');
    await barns.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(cards(page)).toHaveCount(1);
    await press('Edit Barn');
    let release = () => {};
    const until = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/v1/custom-barns/*', async (route) => {
      if (route.request().method() === 'DELETE') await until;
      await route.continue();
    });
    const removed = page.waitForResponse((answer) => answer.request().method() === 'DELETE');
    await press('Remove Barn');
    await leave(page);
    await expect(page).toHaveURL(address);
    release();
    expect((await removed).ok()).toBe(true);
    await page.waitForTimeout(400);
    await expect(page).toHaveURL(address);
    await page.goBack();
    await expect(cards(page)).toHaveCount(12);
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
    await expect(barns.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  });
}

test("the sheet of Tonight's Care keeps the keyboard inside, and gives it back", async ({
  page,
  few,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, few);
  const fed = page.getByRole('button', { name: /Fed/ }).first();
  await fed.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: "Tonight's Care" });
  await expect(sheet.getByRole('heading', { name: "Tonight's Care" })).toBeFocused();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 0; press < 25; press += 1) {
      await page.keyboard.press(key);
      expect(await sheet.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
    }
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(fed).toBeFocused();
});

test("Back closes the sheet of Tonight's Care, gives focus back and changes nothing else", async ({
  page,
  few,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, few);
  await page.goto('/bank');
  await page.goto('/?barn=mares&search=meadow');
  await expect(cards(page)).toHaveCount(6);
  const fed = page.getByRole('button', { name: /Fed/ }).first();
  await fed.click();
  const sheet = page.getByRole('dialog', { name: "Tonight's Care" });
  await expect(sheet.getByRole('heading', { name: "Tonight's Care" })).toBeFocused();
  // The sheet's own place in the history comes a moment after it.
  await page.waitForFunction(() => Boolean(history.state?.equoriaDialogEntry));
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(fed).toBeFocused();
  await expect(page).toHaveURL('/?barn=mares&search=meadow');
  await expect(cards(page)).toHaveCount(6);
  await page.goBack();
  await expect(page).toHaveURL('/bank');
});

test('the next player at the same computer sees nothing the first one chose', async ({
  page,
  few,
  many,
}) => {
  await signIn(page, few);
  // An old link in the history, and one on the new address, each looked at and left.
  await page.goto('/stable?search=meadow+3&barn=mares');
  await expect(cards(page)).toHaveCount(1);
  await page.goto('/?search=meadow+4&mode=portrait');
  await expect(cards(page)).toHaveCount(1);
  await logout(page);
  await page.waitForURL('**/login');
  await fillSignIn(page, many);
  const isPlain = async () => {
    await expect(cards(page).first()).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
    expect(new URL(page.url()).search).toBe('');
  };
  await expect(page).toHaveURL('/');
  await isPlain();
  for (let step = 0; step < 2; step += 1) {
    await page.goBack();
    if (new URL(page.url()).pathname === '/login') continue;
    await isPlain();
  }
});

/** Presses a key again and again; every place it stops that is not whole in sight. */
async function walk(page: Page, key: string, presses: number) {
  const covered: string[] = [];
  let horses = 0;
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press(key);
    const stop = await page.evaluate(() => {
      const at = document.activeElement as HTMLElement;
      if (at === document.body) return null;
      const box = at.getBoundingClientRect();
      const x = Math.min(Math.max(box.left + box.width / 2, 1), innerWidth - 1);
      const inSight = [box.top + 3, box.bottom - 3].every((y) => {
        const top = document.elementFromPoint(x, y);
        return !!top && (at.contains(top) || top.contains(at));
      });
      return {
        words: (at.getAttribute('aria-label') ?? at.textContent ?? '').slice(0, 40),
        isHorse: at.dataset.testid === 'horse-card',
        // A thing taller than the room between the bars cannot be whole.
        inSight: inSight || box.height > innerHeight - 200,
      };
    });
    if (stop?.isHorse) horses += 1;
    if (stop && !stop.inSight) covered.push(stop.words);
  }
  return { covered, horses };
}

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`Tab and Shift+Tab stop at nothing that is covered, at ${screenName(screen)}`, async ({
    page,
    few,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize(screen);
    await signIn(page, few);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const down = await walk(page, 'Tab', 60);
    expect(down.covered, 'Tab').toEqual([]);
    expect(down.horses).toBe(12);
    expect((await walk(page, 'Shift+Tab', 55)).covered, 'Shift+Tab').toEqual([]);
  });
}

test("with Refine open beside the horses, Tab never goes into Tonight's Care under it", async ({
  page,
  few,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, few);
  await expect(page.locator('.care-side')).toBeVisible();
  await page.getByRole('button', { name: /^Refine/ }).click();
  await expect(page.getByRole('region', { name: 'Refine' })).toBeVisible();
  for (let press = 0; press < 60; press += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.care-side'))).toBe(false);
  }
});

test('stands on the night from its first moment, also through an old link', async ({
  page,
  few,
}) => {
  await signIn(page, few);
  await page.addInitScript(() => {
    const seen = ((window as unknown as { grounds: string[] }).grounds = [] as string[]);
    const look = () => {
      const shell = document.querySelector('.app-shell');
      if (shell) seen.push(shell.classList.contains('full-width-shell') ? 'night' : 'other');
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (const address of ['/', '/stable']) {
    await page.goto(address);
    await expect(cards(page).first()).toBeVisible();
    const grounds = await page.evaluate(() => (window as unknown as { grounds: string[] }).grounds);
    expect(new Set(grounds), address).toEqual(new Set(['night']));
  }
});

test('201 horses are all there, each once, about as soon as 12', async ({
  page,
  few,
  many,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const lists: Response[] = [];
  page.on('response', (answer) => {
    if (new URL(answer.url()).pathname === '/api/v1/horses') lists.push(answer);
  });
  const time = async (player: SeededPlayerSession, count: number) => {
    lists.length = 0;
    await signIn(page, player);
    await expect(cards(page)).toHaveCount(count);
    const links = await cards(page).evaluateAll((all) => all.map((a) => a.getAttribute('href')));
    expect(new Set(links).size).toBe(count);
    // The oldest of them, so the last the server sends.
    expect(links).toContain(`/horses/${player.starterHorseId}`);
    const parts = await Promise.all(
      lists.map(async (answer) => ({
        isFirst: !new URL(answer.url()).searchParams.has('cursor'),
        count: ((await answer.json()) as { data: unknown[] }).data.length,
      }))
    );
    expect(parts).toContainEqual({ isFirst: true, count: Math.min(count, 200) });
    expect(parts.some(({ isFirst }) => !isFirst)).toBe(count > 200);
    if (count > 200) expect(parts).toContainEqual({ isFirst: false, count: count - 200 });
    const times: number[] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      await page.goto('/bank');
      await expect(page.getByTestId('bottom-nav-home')).toBeVisible();
      await page.getByTestId('bottom-nav-home').click();
      const link = page
        .getByRole('dialog', { name: 'Home' })
        .getByRole('link', { name: 'Stable', exact: true });
      const start = Date.now();
      await link.click();
      await expect(cards(page)).toHaveCount(count);
      times.push(Date.now() - start);
    }
    await logout(page);
    await page.waitForURL('**/login');
    return Math.min(...times);
  };
  const small = await time(few, 12);
  const large = await time(many, 201);
  info.annotations.push({ type: 'speed', description: `12: ${small} ms, 201: ${large} ms` });
  console.log(`stable page speed: 12 horses ${small} ms, 201 horses ${large} ms`);
  // The test game is not the built one, so this only catches a page that has become slow.
  expect(large).toBeLessThan(5000);
});

// Equoria-erliz, owner ruling 2026-12-28: the stable is named on the page itself.
for (const screen of [
  { width: 1366, height: 768 },
  { width: 390, height: 844 },
  { width: 320, height: 568, text: 32 },
]) {
  test(`the stable is named and renamed on the plate at ${screenName(screen)}`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const player = await playerWithHorses(browser, 2);
    await player.context.close();
    await page.setViewportSize(screen);
    if (screen.text) {
      const session = await page.context().newCDPSession(page);
      await session.send('Page.enable');
      await session.send('Page.setFontSizes', {
        fontSizes: { standard: screen.text, fixed: 13 },
      });
    }
    await signIn(page, player);
    const plate = page.locator('.stable-plate__body');
    const height = async () => (await plate.boundingBox())!.height;
    const field = page.getByRole('textbox', { name: 'Stable name' });
    /** What of the editor sticks out of the plate, and how far the page slides. */
    const faults = () =>
      page.evaluate(() => {
        const box = document.querySelector('.stable-plate__body')!.getBoundingClientRect();
        const parts = document.querySelectorAll('.stable-plate__form :is(input, button, p)');
        const out = [...parts].filter((part) => {
          const { left, right, bottom } = part.getBoundingClientRect();
          return left < box.left || right > box.right || bottom > box.bottom;
        });
        const root = document.documentElement;
        return [
          ...out.map((part) => part.textContent || part.tagName),
          ...(root.scrollWidth > root.clientWidth ? ['the page slides'] : []),
        ];
      });
    const before = await height();

    await page.getByRole('button', { name: 'Name your stable' }).click();
    await expect(page).toHaveURL('/');
    await expect(field).toBeFocused();
    expect(await faults()).toEqual([]);
    // One row across a computer: the field takes no more height than the name had.
    if (screen.width >= 1200) expect((await height()) - before).toBeLessThanOrEqual(2);

    await page.keyboard.type('ab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('at least 3 characters');
    await expect(field).toHaveValue('ab');
    expect(await faults()).toEqual([]);

    // With no connection the plate says so, keeps what was typed and can be left.
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/auth/profile')) saves += 1;
    });
    await field.fill('Moonlit Meadow');
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.stable-plate__form').getByRole('alert')).toHaveText(
      "Your stable name was not saved. Can't reach the stable. Check your connection and try again."
    );
    await expect(field).toHaveValue('Moonlit Meadow');
    await expect(field).toBeEditable();
    expect(await faults()).toEqual([]);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Name your stable' })).toBeFocused();
    await page.context().setOffline(false);
    // What failed does not go by itself once the signal is back.
    await page.waitForTimeout(2000);
    expect(saves).toBe(1);
    await page.getByRole('button', { name: 'Name your stable' }).click();

    await field.fill('Wildflower Hollow Moonlit Meadows Stable');
    await page.getByRole('button', { name: 'Save' }).click();
    const rename = page.getByRole('button', { name: 'Rename your stable' });
    await expect(rename).toBeFocused();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Wildflower Hollow Moonlit Meadows Stable' })
    ).toBeVisible();
    // The server has it, not only this page.
    await page.reload();
    await rename.click();
    await expect(field).toHaveValue('Wildflower Hollow Moonlit Meadows Stable');
    expect(await faults()).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(rename).toBeFocused();
  });
}
