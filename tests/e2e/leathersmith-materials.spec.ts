/**
 * Buying materials at the Leathersmith, on the real server (Equoria-8kwrq.2).
 */
import { test as base, expect, type Page, type Route } from '@playwright/test';
import { addEarlierCrafts } from './fixtures/craftedPieces';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const test = base.extend<object, { crafter: SeededPlayerSession }>({
  crafter: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ crafter }, use) => {
    await use(crafter.storageStatePath);
  },
});

const buyRoute = '**/api/v1/crafting/materials/buy';

async function openCounter(page: Page) {
  await page.goto('/crafting', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('listitem', { name: 'Leather', exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

/** What the server holds: the player's materials and EQ. */
async function onTheBooks(page: Page) {
  const stock = await (await page.request.get('/api/v1/crafting/materials')).json();
  const profile = await (await page.request.get('/api/v1/auth/profile')).json();
  return {
    materials: stock.data.materials as Record<string, number>,
    money: profile.data.user.money as number,
  };
}

/**
 * Answers the first request to `url` itself and lets every later one through. Not
 * `{ times: 1 }`: Playwright then switches interception off right after the handler, and a
 * request the page sends at that moment now and then never leaves the browser (Equoria-9sdof).
 */
async function routeFirst(page: Page, url: string, answer: (_route: Route) => Promise<void>) {
  let isFirst = true;
  await page.route(url, async (route) => {
    if (!isFirst) return route.continue();
    isFirst = false;
    await answer(route);
  });
}

test('one click by keyboard buys at the price on the button, and focus stays there', async ({
  page,
}) => {
  await openCounter(page);
  const before = await onTheBooks(page);
  const leather = page.getByRole('listitem', { name: 'Leather', exact: true });
  await leather.getByRole('textbox', { name: 'How much leather' }).focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('3');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const buy = leather.getByRole('button', { name: 'Leather: Buy 3 for 60 EQ' });
  await expect(buy).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(leather).toContainText(`You have ${before.materials.leather + 3}`);
  await expect(buy).toBeEnabled();
  await expect(buy).toBeFocused();
  const after = await onTheBooks(page);
  expect(after.materials.leather).toBe(before.materials.leather + 3);
  expect(after.money).toBe(before.money - 60);
});

test('a purchase whose answer is lost is charged once and shown as bought', async ({ page }) => {
  await openCounter(page);
  const before = await onTheBooks(page);
  // The server saves the purchase; the browser never hears back.
  await page.route(buyRoute, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  const thread = page.getByRole('listitem', { name: 'Thread', exact: true });
  await thread.getByRole('button', { name: 'Thread: Buy 1 for 5 EQ' }).dblclick();
  await expect(thread).toContainText(`You have ${before.materials.thread + 1}`);
  await expect(thread.getByRole('button', { name: /buy/i })).toBeEnabled();
  await expect(thread.getByRole('alert')).toHaveCount(0);
  const after = await onTheBooks(page);
  expect(after.materials.thread).toBe(before.materials.thread + 1);
  expect(after.money).toBe(before.money - 5);
});

test('a craft in another tab hides a purchase whose answer is lost: Buy again is not charged', async ({
  page,
  context,
}) => {
  await openCounter(page);
  const otherTab = await context.newPage();
  await openCounter(otherTab);
  const before = await onTheBooks(page);
  // Saved; then the other tab makes a Basic Halter (one leather, 75 EQ); then no answer.
  await routeFirst(page, buyRoute, async (route) => {
    await route.fetch();
    const crafted = otherTab.waitForResponse('**/api/v1/crafting/craft');
    await otherTab.getByRole('button', { name: 'Craft for 75 EQ' }).click();
    expect((await crafted).status()).toBe(200);
    await route.abort('connectionreset');
  });
  const leather = page.getByRole('listitem', { name: 'Leather', exact: true });
  const buy = leather.getByRole('button', { name: 'Leather: Buy 1 for 20 EQ' });
  await buy.click();
  await expect(leather.getByRole('alert')).toBeVisible();
  await buy.click();
  await expect(leather.getByRole('alert')).toHaveCount(0);
  await expect(buy).toBeEnabled();
  const after = await onTheBooks(page);
  expect(after.materials.leather).toBe(before.materials.leather);
  expect(after.money).toBe(before.money - 20 - 75);
  await otherTab.close();
});

test('a page loaded again before the answer: the next Buy is a purchase of its own', async ({
  page,
}) => {
  await openCounter(page);
  const before = await onTheBooks(page);
  // The server saves the purchase; the page is loaded again while it still waits to hear so.
  let saved = () => {};
  const isSaved = new Promise<void>((resolve) => {
    saved = resolve;
  });
  await routeFirst(page, buyRoute, async (route) => {
    await route.fetch();
    saved();
  });
  const cloth = page.getByRole('listitem', { name: 'Cloth', exact: true });
  const buy = cloth.getByRole('button', { name: 'Cloth: Buy 1 for 15 EQ' });
  await buy.click();
  await isSaved;
  await openCounter(page);
  await expect(cloth).toContainText(`You have ${before.materials.cloth + 1}`);
  await buy.click();
  await expect(cloth).toContainText(`You have ${before.materials.cloth + 2}`);
  await expect(buy).toBeEnabled();
  await expect(cloth.getByRole('alert')).toHaveCount(0);
  const after = await onTheBooks(page);
  expect(after.materials.cloth).toBe(before.materials.cloth + 2);
  expect(after.money).toBe(before.money - 30);
});

test('a price changed since the page was read is not charged; the button then shows it', async ({
  page,
}) => {
  // The page reads leather at 18 EQ, as before a change of price. The server charges 20.
  await routeFirst(page, '**/api/v1/crafting/materials', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const entry of body.data.forSale) {
      if (entry.material === 'leather') entry.price = 18;
    }
    await route.fulfill({ response, json: body });
  });
  await openCounter(page);
  const before = await onTheBooks(page);
  const leather = page.getByRole('listitem', { name: 'Leather', exact: true });
  await leather.getByRole('button', { name: 'Leather: Buy 1 for 18 EQ' }).focus();
  await page.keyboard.press('Enter');
  await expect(leather.getByRole('alert')).toHaveText(
    'The price changed. The button shows the new price.'
  );
  const buy = leather.getByRole('button', { name: 'Leather: Buy 1 for 20 EQ' });
  await expect(buy).toBeFocused();
  expect(await onTheBooks(page)).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(leather).toContainText(`You have ${before.materials.leather + 1}`);
  expect((await onTheBooks(page)).money).toBe(before.money - 20);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('tapping the quantity and typing replaces what was there', async ({ page }) => {
    await openCounter(page);
    const dye = page.getByRole('listitem', { name: 'Dye', exact: true });
    const field = dye.getByRole('textbox', { name: 'How much dye' });
    await field.tap();
    await page.keyboard.type('3');
    await expect(field).toHaveValue('3');
    await page.getByRole('heading', { name: 'Materials' }).tap();
    await field.click();
    await page.keyboard.type('4');
    await expect(field).toHaveValue('4');
  });
});

for (const width of [320, 390, 768, 1366]) {
  test(`the counter fits and every control is 44px at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await openCounter(page);
    // The longest button.
    const leather = page.getByRole('listitem', { name: 'Leather', exact: true });
    await leather.getByRole('textbox').fill('99');
    await expect(leather.getByRole('button', { name: /buy/i })).toContainText('1,980 EQ');
    await page.evaluate(() => document.fonts.ready);
    const size = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      const controls = [
        ...document.querySelectorAll('.leathersmith-counter button, .leathersmith-counter input'),
      ].map((control) => ({
        name: control.getAttribute('aria-label'),
        box: control.getBoundingClientRect(),
        clipped: control.scrollWidth > control.clientWidth + 1,
      }));
      return {
        scrollWidth,
        clientWidth,
        count: controls.length,
        bad: controls
          .filter(
            ({ box, clipped }) =>
              clipped ||
              box.left < 0 ||
              box.right > clientWidth ||
              box.width < 43.9 ||
              box.height < 43.9
          )
          .map(({ name }) => name),
      };
    });
    expect(size.count).toBe(20);
    expect.soft(size.scrollWidth, 'page width').toBeLessThanOrEqual(size.clientWidth);
    expect.soft(size.bad, 'controls cut off or too small').toEqual([]);
    // A window as tall as the page: the night sky is fixed to the window, so a full-page
    // capture would leave it out below the first screen.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: testInfo.outputPath(`counter-${width}.png`) });
  });
}

test('the tenth piece made opens the Saddle Pad where the player stands (Equoria-gq7kj)', async ({
  browser,
}) => {
  const maker = await createSeededPlayerSession(browser);
  try {
    await addEarlierCrafts(maker.userId, 9);
    const page = await maker.context.newPage();
    await openCounter(page);
    const now = page.getByRole('region', { name: 'What you can make' });
    const later = page.getByRole('region', { name: 'As your workshop grows' });
    const craftPad = page.getByRole('button', { name: 'Craft for 280 EQ' });
    await expect(later).toContainText(
      'Make 1 more piece of tack here and your workshop can make this.'
    );
    await expect(craftPad).toHaveCount(0);
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect.soft(scrollWidth, `page width at ${width} px`).toBeLessThanOrEqual(clientWidth);
    }

    await now.getByRole('button', { name: 'Craft for 75 EQ' }).click();
    await expect(now.getByRole('heading', { name: 'Overlay Saddle Pad' })).toBeVisible();
    await expect(craftPad).toBeVisible();
    await expect(later).toContainText(
      'Make 20 more pieces of tack here and your workshop can make this.'
    );
  } finally {
    await maker.context.close();
  }
});
