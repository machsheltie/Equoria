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

/*
 * Equoria-g1i3m: on a phone the filter lists cut their words off, the third tab
 * ran past the tab strip, and "At stud" dropped to a new line under a blank band.
 * A list does not report clipped text, so its words are measured in its own font.
 */
for (const width of [320, 360, 375, 390]) {
  test(`filter words and tabs are read in full at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Advanced filters' }).click();
    await page.locator('#filter-breedId').selectOption({ label: 'American Bashkir Curly' });
    // The choice lands in the page link first; wait until the list shows it.
    await expect(page.locator('#filter-breedId')).toHaveValue(/^\d+$/);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const found = await page.evaluate(() => {
      const pen = document.createElement('canvas').getContext('2d')!;
      const lists = [...document.querySelectorAll('main select')] as HTMLSelectElement[];
      const cutOff = lists.flatMap((list) => {
        const style = getComputedStyle(list);
        pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const room =
          list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        // Breed and color names are many and some very long: the chosen one.
        // Sort, sex and stud are short lists: every choice in them.
        const long = ['filter-breedId', 'filter-color'].includes(list.id);
        const read = long ? [list.options[list.selectedIndex]] : [...list.options];
        return read
          .filter((option) => pen.measureText(option.text).width > room)
          .map((option) => option.text);
      });
      const strip = document.querySelector('main [role="tablist"]')!;
      const choices = [...document.querySelectorAll('main fieldset label')].map((label) =>
        label.getBoundingClientRect()
      );
      const tabs = [...strip.querySelectorAll('[role="tab"]')];
      return {
        lists: lists.length,
        cutOff,
        tabRows: new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))).size,
        tabsPast: strip.scrollWidth - strip.clientWidth,
        blankBand: Math.max(...choices.slice(1).map((box, i) => box.top - choices[i].bottom)),
      };
    });
    expect(found.lists, 'filter lists found').toBe(5);
    expect.soft(found.cutOff, 'words cut off in a list').toEqual([]);
    expect.soft(found.tabsPast, 'tabs past the strip').toBeLessThanOrEqual(0);
    // The three tabs still share one line where there is room for them.
    if (width === 390) expect.soft(found.tabRows, 'lines of tabs').toBe(1);
    expect.soft(found.blankBand, 'blank band between "Show me" choices').toBeLessThanOrEqual(1);
  });
}
