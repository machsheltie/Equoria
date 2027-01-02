/**
 * The shops with large browser text on a wide screen (Equoria-gvxke).
 *
 * At 768 and 1024 px with 32 px browser text every item name in the Tack Shop was 0 px wide.
 * Every name must read whole, word by word, and no button or price box may leave its card or
 * its row on the players' shelf.
 *
 * The text size is the browser's own default font size, which only Chromium lets a test set.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { stockPlayerShelf } from './fixtures/shelfGoods';

const test = base.extend<object, { shopper: SeededPlayerSession }>({
  shopper: [
    async ({ browser }, use) => {
      const viewer = await createSeededPlayerSession(browser);
      const seller = await createSeededPlayerSession(browser);
      await stockPlayerShelf(viewer, seller);
      await use(viewer);
      await seller.context.close();
      await viewer.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ shopper }, use) => {
    await use(shopper.storageStatePath);
  },
});

test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium sets the text size');

/**
 * What cannot be read or reached: names with no room, names cut short, words split over two
 * lines, and controls that stick out of the card or shelf row that holds them.
 */
async function misfits(page: Page, names: string, holders: string) {
  return page.evaluate(
    ([nameSelector, holderSelector]) => {
      const wrong: string[] = [];
      for (const name of document.querySelectorAll<HTMLElement>(nameSelector)) {
        const label = name.textContent ?? '';
        if (name.clientWidth === 0) wrong.push(`${label}: no width`);
        else if (name.scrollWidth > name.clientWidth) wrong.push(`${label}: cut short`);
        const text = name.firstChild;
        if (!text) continue;
        for (const word of label.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          if (range.getClientRects().length > 1) wrong.push(`${label}: "${word[0]}" is split`);
        }
      }
      const { clientWidth } = document.documentElement;
      for (const holder of document.querySelectorAll(holderSelector)) {
        const box = holder.getBoundingClientRect();
        for (const control of holder.querySelectorAll('button, input')) {
          const own = control.getBoundingClientRect();
          if (own.left < box.left - 1 || own.right > box.right + 1 || own.right > clientWidth + 1) {
            wrong.push(`${control.textContent || control.tagName} leaves its row`);
          }
        }
      }
      return wrong;
    },
    [names, holders]
  );
}

async function open(page: Page, url: string, width: number, ready: string) {
  await page.setViewportSize({ width, height: 900 });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** A card is the CardGrid's own child. */
const cardNames = (grid: string) => `${grid} h3`;
const cards = (grid: string) => `${grid} > *`;

for (const width of [768, 1024]) {
  test(`the Tack Shop's cards read whole at ${width} px with 32 px text`, async ({ page }) => {
    const grid = ':is([aria-label$=" items"], [aria-label="Decorative tack"])';
    await open(page, '/tack-shop', width, cardNames(grid));
    await expect(page.locator(cards(grid)).nth(1)).toBeVisible();
    expect(await misfits(page, cardNames(grid), cards(grid))).toEqual([]);
  });

  test(`the players' shelf fits at ${width} px with 32 px text`, async ({ page }) => {
    await open(page, '/tack-shop', width, '.sell-counter-good input');
    const names = '.player-shelf-good__name';
    // The seller's three goods, and the three kinds the viewer can still sell.
    await expect(page.locator(names)).toHaveCount(6);
    expect(await misfits(page, names, '.player-shelf-good, .sell-counter-good')).toEqual([]);
  });

  for (const [shop, url, grid] of [
    ['Feed Shop', '/feed-shop', '[aria-label="Feed catalog"]'],
    ['Inventory', '/inventory', '[aria-label$=" inventory items"]'],
    ['Equip page', 'equip', '[aria-label$=" available for this horse"]'],
  ]) {
    test(`the ${shop}'s cards read whole at ${width} px with 32 px text`, async ({
      page,
      shopper,
    }) => {
      const address = url === 'equip' ? `/horses/${shopper.starterHorseId}/equip` : url;
      await open(page, address, width, cardNames(grid));
      expect(await misfits(page, cardNames(grid), cards(grid))).toEqual([]);
    });
  }
}

/**
 * What makes the page scroll sideways (Equoria-nlis1): how much wider than the screen it is,
 * then the innermost elements past its right edge. Empty when it does not scroll.
 */
async function sideways(page: Page) {
  return page.evaluate(() => {
    const { clientWidth, scrollWidth } = document.documentElement;
    if (scrollWidth <= clientWidth) return [];
    // Where an element's box or its spilling words end; what a scroll box holds does not count.
    const past = (element: Element) => {
      for (let holder = element.parentElement; holder; holder = holder.parentElement) {
        if (getComputedStyle(holder).overflowX !== 'visible') return false;
      }
      const box = element.getBoundingClientRect();
      const spills = getComputedStyle(element).overflowX === 'visible' ? element.scrollWidth : 0;
      return Math.max(box.right, box.left + spills) > clientWidth + 1;
    };
    return [
      `the page is ${scrollWidth - clientWidth} px wider than the screen`,
      ...[...document.body.querySelectorAll('*')]
        .filter((element) => past(element) && ![...element.children].some(past))
        .map(
          (element) =>
            `${element.tagName} ${element.getAttribute('class') ?? ''} "${element.textContent?.slice(0, 40)}"`
        ),
    ];
  });
}

for (const [name, url, ready] of [
  ['Vet Clinic', '/vet', '[data-testid="vet-services"] button'],
  ['Guide', '/guide', '.guide-section h2'],
]) {
  for (const width of [320, 768, 1024]) {
    test(`the ${name} does not scroll sideways at ${width} px with 32 px text`, async ({
      page,
    }) => {
      await open(page, url, width, ready);
      expect(await sideways(page)).toEqual([]);
    });
  }
}

for (const width of [768, 1024]) {
  test(`the Guide's chapter titles read whole at ${width} px with 32 px text`, async ({ page }) => {
    await open(page, '/guide', width, '.guide-section h2');
    expect(await misfits(page, '.guide-section__title', '.guide-section__header')).toEqual([]);
  });
}
