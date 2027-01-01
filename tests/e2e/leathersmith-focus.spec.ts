/**
 * Leathersmith: whole item names at double text on a phone, and a keyboard craft that keeps
 * the player's place, in a real browser on the real server (Equoria-it983). No material's
 * count is painted over its name (Equoria-8wpp2), and every Buy button and its words stay
 * inside the counter's shelf (Equoria-o1oei), also on wider screens at double text, where
 * each material's name stays on one line and the themed pieces keep room for their words,
 * clear of the Craft buttons (Equoria-ge6w9).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { giveThemedPieces } from './fixtures/themedPieces';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

type UserPrisma = {
  user: {
    findUniqueOrThrow: (_a: {
      where: { id: string };
    }) => Promise<{ settings: Record<string, unknown> | null }>;
    update: (_a: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
};

async function giveMaterials(userId: string, materials: Record<string, number>): Promise<void> {
  const prisma = (await loadE2ePrisma()) as UserPrisma;
  const { settings } = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  await prisma.user.update({
    where: { id: userId },
    data: { settings: { ...settings, craftingMaterials: materials } },
  });
}

/** Leather for exactly two Basic Halters. */
const giveTwoLeather = (userId: string) =>
  giveMaterials(userId, { leather: 2, cloth: 0, dye: 0, metal: 0, thread: 0 });

const test = base.extend<{ crafter: SeededPlayerSession }>({
  crafter: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await giveTwoLeather(player.userId);
    await giveThemedPieces(player.userId, 'snowflakeLace', 2);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ crafter }, use) => {
    await use(crafter.storageStatePath);
  },
});

async function openWorkshop(page: Page, width: number, textSize: number) {
  await page.setViewportSize({ width, height: 900 });
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
  } else {
    await page.addInitScript((size) => {
      document.addEventListener(
        'readystatechange',
        () => (document.documentElement.style.fontSize = `${size}px`),
        { once: true }
      );
    }, textSize);
  }
  await page.goto('/crafting', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Basic Halter', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'Themed tack' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Each material's words against its count, by the boxes of the text actually painted. */
async function measureMaterials(page: Page) {
  return page.evaluate(() => {
    // The desktop row centres its parts; the phone row starts them level. Which one is on the
    // page is read from the row itself: the width it starts at grows with the text (Equoria-ge6w9).
    const oneRow =
      getComputedStyle(document.querySelector('.leathersmith-material')!).display === 'grid';
    const level = (el: Element) => {
      const { top, height } = el.getBoundingClientRect();
      return oneRow ? top + height / 2 : top;
    };
    const { clientWidth } = document.documentElement;
    // Each element given here holds text only, so its range is that text's own lines.
    const painted = (elements: Iterable<Element>) =>
      [...elements].flatMap((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()];
      });
    const rows = [...document.querySelectorAll('.leathersmith-material')];
    const covered: string[] = [];
    const outside: string[] = [];
    const drop: number[] = [];
    // Each material's name is one word: more than one line means it is broken apart.
    const broken: string[] = [];
    for (const row of rows) {
      const name = row.getAttribute('aria-label')!;
      const goods = row.querySelector('.leathersmith-material__goods')!;
      const have = row.querySelector('.leathersmith-material__have')!;
      const counted = painted([have]);
      const hit = painted(goods.querySelectorAll('h3, p')).some((a) =>
        counted.some(
          (b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
      );
      if (hit) covered.push(name);
      if (painted(goods.querySelectorAll('h3')).length !== 1) broken.push(name);
      if (counted.some((b) => b.left < -1 || b.right > clientWidth + 1)) outside.push(name);
      drop.push(level(have) - level(goods));
    }
    return { rows: rows.length, oneRow, covered, outside, drop, broken };
  });
}

/** Each Buy button, and the lines of its words, against the shelf it is sold from. */
async function measureBuyButtons(page: Page) {
  return page.evaluate(() => {
    const shelf = document.querySelector('.leathersmith-counter__shelf')!.getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.leathersmith-material__buy')];
    const measured = buttons.map((button) => {
      const box = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      const lines = [...range.getClientRects()];
      return {
        words: button.textContent,
        left: Math.round(box.left - shelf.left),
        pastShelf: Math.round(box.right - shelf.right),
        width: Math.round(box.width),
        height: Math.round(box.height),
        outside: box.left < shelf.left - 1 || box.right > shelf.right + 1,
        spills: lines.some(
          (line) =>
            line.left < box.left - 1 ||
            line.right > box.right + 1 ||
            line.top < box.top - 1 ||
            line.bottom > box.bottom + 1
        ),
      };
    });
    return {
      sales: document.querySelectorAll('.leathersmith-material__sale').length,
      buttons: measured,
    };
  });
}

/**
 * Themed tack: what each piece says against what it costs to make it and its Craft button,
 * and how much of its row the words get.
 */
async function measureThemed(page: Page) {
  return page.evaluate(() => {
    const { clientWidth, scrollWidth } = document.documentElement;
    const painted = (elements: Iterable<Element>) =>
      [...elements].flatMap((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()];
      });
    const meets = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const width = (el: Element) => el.getBoundingClientRect().width;
    const items = [...document.querySelectorAll('.themed-item')];
    const covered: string[] = [];
    const outside: string[] = [];
    // Words given less than half of the row they stand in are squeezed to a ribbon.
    const squeezed: string[] = [];
    let buttons = 0;
    for (const item of items) {
      const name = item.getAttribute('aria-label')!;
      const words = painted(item.querySelectorAll('.themed-item__words > *'));
      const price = painted(item.querySelectorAll('.themed-item__make > p'));
      const craft = [...item.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
      buttons += craft.length;
      const over = [...price, ...craft];
      const hidden =
        words.some((a) => over.some((b) => meets(a, b))) ||
        price.some((a) => craft.some((b) => meets(a, b)));
      if (hidden) covered.push(name);
      if ([...words, ...over].some((b) => b.left < -1 || b.right > clientWidth + 1)) {
        outside.push(name);
      }
      if (width(item.querySelector('.themed-item__words')!) * 2 < width(item)) {
        squeezed.push(name);
      }
    }
    for (const group of document.querySelectorAll('.themed-material')) {
      if (width(group.querySelector('.themed-material__items')!) * 2 < width(group)) {
        squeezed.push(group.querySelector('h3')!.textContent!);
      }
    }
    const sideways = scrollWidth - clientWidth;
    return { items: items.length, buttons, covered, outside, squeezed, sideways };
  });
}

for (const [width, textSize] of [
  [320, 32],
  [320, 16],
  [390, 16],
  [768, 32],
  [1024, 32],
  [1366, 16],
]) {
  test(`every item name is whole at ${width} px with ${textSize} px text`, async ({
    page,
  }, testInfo) => {
    await openWorkshop(page, width, textSize);
    const rootSize = () =>
      page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(await rootSize()).toBe(textSize);
    const measured = await page.evaluate(() => {
      const { clientWidth } = document.documentElement;
      const root = document.querySelector('[data-testid="crafting-page"]')!;
      const cut = [...root.querySelectorAll<HTMLElement>('*')]
        .filter((el) => {
          const style = getComputedStyle(el);
          const clips = style.overflowX !== 'visible' && style.position !== 'absolute';
          return clips && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1;
        })
        .map((el) => (el.textContent ?? '').trim().slice(0, 40));
      const names = [...root.querySelectorAll<HTMLElement>('section[aria-labelledby] h3')];
      const outside = names
        .filter((name) => {
          const range = document.createRange();
          range.selectNodeContents(name);
          const card = name.closest('.p-4')?.getBoundingClientRect();
          return [...range.getClientRects()].some(
            (line) => line.right > Math.min(clientWidth, card?.right ?? clientWidth) + 1
          );
        })
        .map((name) => name.textContent);
      return { names: names.length, cut, outside };
    });
    const materials = await measureMaterials(page);
    const bought = await measureBuyButtons(page);
    const themed = await measureThemed(page);
    // A viewport as tall as the page: a screenshot that has to resize it puts the text size
    // back to normal, so measure first and prove the picture was taken at the same size.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
    await page.getByTestId('crafting-page').screenshot({
      path: testInfo.outputPath(`crafting-${width}-${textSize}.png`),
      animations: 'disabled',
    });
    expect(await rootSize()).toBe(textSize);
    expect(measured.names).toBeGreaterThanOrEqual(4);
    expect({ cut: measured.cut, outside: measured.outside }).toEqual({ cut: [], outside: [] });
    expect(materials.rows).toBe(5);
    expect({ covered: materials.covered, outside: materials.outside }).toEqual({
      covered: [],
      outside: [],
    });
    expect(materials.broken).toEqual([]);
    expect(bought.sales).toBeGreaterThan(0);
    expect(bought.buttons).toHaveLength(bought.sales);
    expect(bought.buttons.filter((b) => b.outside || b.spills || b.height < 44)).toEqual([]);
    expect(themed.items).toBeGreaterThan(0);
    expect(themed.buttons).toBeGreaterThan(0);
    const { covered, outside, squeezed, sideways } = themed;
    expect({ covered, outside, squeezed, sideways }).toEqual({
      covered: [],
      outside: [],
      squeezed: [],
      sideways: 0,
    });
    // On the ordinary screens the count stays level with the name.
    if (textSize === 16) expect(materials.oneRow).toBe(width >= 768);
    if (textSize === 16 && width >= 390) {
      expect(materials.drop.filter((px) => Math.abs(px) > 4)).toEqual([]);
    }
  });
}

test('at 768 px with 32 px text each material has its row, and Buy stays on the shelf', async ({
  page,
}) => {
  await openWorkshop(page, 768, 32);
  const bought = await measureBuyButtons(page);
  // The phone layout: what the material is takes more than half of the row.
  const shares = await page.evaluate(() =>
    [...document.querySelectorAll('.leathersmith-material')].map(
      (row) =>
        row.querySelector('.leathersmith-material__goods')!.getBoundingClientRect().width /
        row.getBoundingClientRect().width
    )
  );
  expect(shares).toHaveLength(5);
  expect(shares.filter((share) => share <= 0.5)).toEqual([]);
  expect(bought.sales).toBeGreaterThan(0);
  expect(bought.buttons).toHaveLength(bought.sales);
  expect(bought.buttons.filter((b) => b.outside || b.spills || b.height < 44)).toEqual([]);
});

for (const textSize of [32, 16]) {
  test(`huge material counts cover no name at 320 px with ${textSize} px text`, async ({
    page,
    crafter,
  }, testInfo) => {
    await giveMaterials(crafter.userId, {
      leather: 2,
      cloth: 0,
      dye: 0,
      metal: 1_000_000,
      thread: 100_000_000,
    });
    await openWorkshop(page, 320, textSize);
    await expect(page.getByText('You have 100,000,000')).toBeVisible();
    const materials = await measureMaterials(page);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 320, height });
    await page.getByTestId('crafting-page').screenshot({
      path: testInfo.outputPath(`crafting-huge-${textSize}.png`),
      animations: 'disabled',
    });
    expect(materials.rows).toBe(5);
    expect({ covered: materials.covered, outside: materials.outside }).toEqual({
      covered: [],
      outside: [],
    });
  });
}

test('a keyboard craft keeps the place: the button, then the name once nothing is left', async ({
  page,
}) => {
  await openWorkshop(page, 1366, 16);
  const read = async (path: string) => (await (await page.request.get(path)).json()).data;
  const { money } = (await read('/api/v1/auth/profile')).user;
  const halter = page.getByRole('button', { name: 'Craft for 75 EQ', exact: true });
  const leather = async () => (await read('/api/v1/crafting/materials')).materials.leather;

  await halter.focus();
  await page.keyboard.press('Enter');
  await expect.poll(leather).toBe(1);
  await expect(halter).toBeEnabled();
  await expect(halter).toBeFocused();

  await page.keyboard.press('Enter');
  await expect.poll(leather).toBe(0);
  await expect(halter).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Basic Halter', exact: true })).toBeFocused();
  expect((await read('/api/v1/auth/profile')).user.money).toBe(money - 150);
});
