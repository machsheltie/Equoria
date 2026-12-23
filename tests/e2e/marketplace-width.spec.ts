/**
 * The Horse Marketplace fits the screen (Equoria-w6ncu).
 *
 * The hidden native input behind each "show me" checkbox was as wide as the
 * whole page, so the page scrolled sideways on computers and phones.
 */
import { test as base, expect } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const test = base.extend<object, { marketPlayer: SeededPlayerSession }>({
  marketPlayer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ marketPlayer }, use) => {
    await use(marketPlayer.storageStatePath);
  },
});

for (const width of [320, 390, 1366, 1920]) {
  test(`no sideways scrolling and no cut-off filter at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Advanced filters' }).click();
    await expect(page.getByLabel('Max Stud Fee (EQ)')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const size = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      const fields = [...document.querySelectorAll('main input, main select')];
      return {
        scrollWidth,
        clientWidth,
        fields: fields.length,
        cutOff: fields
          .filter((field) => {
            const box = field.getBoundingClientRect();
            return box.left < 0 || box.right > clientWidth;
          })
          .map((field) => field.outerHTML.slice(0, 120)),
      };
    });
    expect(size.fields, 'filter fields found').toBeGreaterThanOrEqual(12);
    expect.soft(size.scrollWidth, 'page width').toBeLessThanOrEqual(size.clientWidth);
    expect.soft(size.cutOff, 'fields past the screen edge').toEqual([]);
  });
}
