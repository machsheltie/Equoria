/**
 * Themed materials at the Leathersmith, on the real server (Equoria-hmm14.4).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { giveThemedPieces } from './fixtures/themedPieces';

const test = base.extend<{ crafter: SeededPlayerSession }>({
  crafter: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await giveThemedPieces(player.userId, 'snowflakeLace', 2);
    await giveThemedPieces(player.userId, 'copperStuds', 5);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ crafter }, use) => {
    await use(crafter.storageStatePath);
  },
});

const lace = (page: Page, count: string) =>
  page.getByRole('group', { name: `Snowflake Lace, ${count}`, exact: true });

async function openWorkshop(page: Page) {
  await page.goto('/crafting', { waitUntil: 'domcontentloaded' });
  await expect(lace(page, '2 pieces')).toBeVisible({ timeout: 30_000 });
}

test('two halters by keyboard use up the lace, and the pieces won are all that is taken', async ({
  page,
}) => {
  const read = async (path: string) => (await (await page.request.get(path)).json()).data;
  await openWorkshop(page);
  const before = await read('/api/v1/crafting/materials');
  const { money } = (await read('/api/v1/auth/profile')).user;

  const halter = page.getByRole('button', { name: 'Snowflake Lace Halter: Craft for 75 EQ' });
  await halter.focus();
  await page.keyboard.press('Enter');
  await expect(lace(page, '1 piece')).toBeVisible();
  await expect(halter).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: /^Snowflake Lace/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Themed tack' })).toBeFocused();

  const after = await read('/api/v1/crafting/materials');
  expect(after.materials).toEqual(before.materials);
  expect(after.themed).toEqual([{ material: 'copperStuds', name: 'Copper Studs', quantity: 5 }]);
  expect((await read('/api/v1/auth/profile')).user.money).toBe(money - 150);
  const { items } = await read('/api/v1/inventory');
  expect(
    items.filter(({ name }: { name: string }) => name === 'Snowflake Lace Halter')
  ).toHaveLength(2);
});

test('a craft whose answer is lost is made and paid once, and the page says it is made', async ({
  page,
}) => {
  const read = async (path: string) => (await (await page.request.get(path)).json()).data;
  await openWorkshop(page);
  const { money } = (await read('/api/v1/auth/profile')).user;
  const keys: (string | undefined)[] = [];
  await page.route('**/api/v1/crafting/craft', async (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length > 1) return route.continue();
    // The real server makes the item; only its answer never reaches the page.
    expect((await route.fetch()).status()).toBe(200);
    return route.abort('connectionreset');
  });

  await page.getByRole('button', { name: 'Snowflake Lace Halter: Craft for 75 EQ' }).click();
  await expect(lace(page, '1 piece')).toBeVisible();
  const words = page.getByRole('region', { name: 'Themed tack' });
  await expect(words.getByRole('status')).toHaveText(
    'Snowflake Lace Halter made. You have 1 piece of Snowflake Lace left.'
  );
  await expect(page.getByRole('alert')).toHaveCount(0);

  expect(keys).toEqual([expect.any(String), keys[0]]);
  expect((await read('/api/v1/auth/profile')).user.money).toBe(money - 75);
  const { items } = await read('/api/v1/inventory');
  expect(
    items.filter(({ name }: { name: string }) => name === 'Snowflake Lace Halter')
  ).toHaveLength(1);
});

test('the themed materials fit and every button is 44px, on a phone and on a computer', async ({
  page,
}, testInfo) => {
  await openWorkshop(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    const size = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      const buttons = [...document.querySelectorAll('.themed-materials button')];
      return {
        overflow: scrollWidth - clientWidth,
        count: buttons.length,
        bad: buttons
          .filter((button) => {
            const box = button.getBoundingClientRect();
            const clipped = button.scrollWidth > button.clientWidth + 1;
            return clipped || box.left < 0 || box.right > clientWidth || box.height < 43.9;
          })
          .map((button) => button.getAttribute('aria-label')),
      };
    });
    expect.soft(size, `at ${width} px`).toEqual({ overflow: 0, count: 4, bad: [] });
    await page
      .getByRole('region', { name: 'Themed tack' })
      .screenshot({ path: testInfo.outputPath(`themed-${width}.png`) });
  }
});
