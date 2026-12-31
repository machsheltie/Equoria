/**
 * The Sale Catalog fits the screen, and every word of its lists is read in full
 * (Equoria-w6ncu, Equoria-g1i3m; on the Sale Catalog since Equoria-aqxv4.7).
 *
 * The page once scrolled sideways on computers and phones, its lists cut their words off, and
 * its choices ran past the edge.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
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

async function openCatalog(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
  await expect(breedList(page).locator('option')).not.toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const strip = (page: Page) => page.getByRole('search', { name: 'Horses' });
const breedList = (page: Page) => page.getByRole('combobox', { name: 'Breed', exact: true });

async function openRefine(page: Page) {
  await page.getByRole('button', { name: 'More filters' }).click();
  const refine = page.getByRole('dialog', { name: 'Refine the catalog' });
  await expect(refine).toBeVisible();
  const color = refine.getByRole('combobox', { name: 'Coat color' });
  await expect(color.locator('option')).not.toHaveCount(1);
  return refine;
}

/** The fields of this part, and those past the edge of the screen. */
const fieldsOf = (part: Locator) =>
  part.evaluate((element) => {
    const { clientWidth } = document.documentElement;
    const fields = [...element.querySelectorAll('input, select')];
    return {
      fields: fields.length,
      cutOff: fields
        .filter((field) => {
          const box = field.getBoundingClientRect();
          return box.left < 0 || box.right > clientWidth;
        })
        .map((field) => field.outerHTML.slice(0, 120)),
    };
  });

const sidewaysRoom = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

for (const width of [320, 390, 1366, 1920]) {
  test(`no sideways scrolling and no cut-off filter at ${width} px`, async ({ page }) => {
    await openCatalog(page, width);
    const inStrip = await fieldsOf(strip(page));
    expect(inStrip.fields, 'fields of the search').toBeGreaterThanOrEqual(3);
    expect.soft(inStrip.cutOff, 'fields of the search past the edge').toEqual([]);
    expect.soft(await sidewaysRoom(page), 'the page').toBeLessThanOrEqual(0);

    // Two prices, two fees, two ages, the stud availability and the coat color.
    const refine = await openRefine(page);
    const inRefine = await fieldsOf(refine);
    expect(inRefine.fields, 'fields of More filters').toBe(8);
    expect.soft(inRefine.cutOff, 'fields of More filters past the edge').toEqual([]);
    expect.soft(await sidewaysRoom(page), 'More filters').toBeLessThanOrEqual(0);
  });
}

for (const width of [320, 360, 375, 390]) {
  test(`the choices are read in full at ${width} px`, async ({ page }) => {
    await openCatalog(page, width);
    const modes = await page.getByRole('group', { name: 'Show', exact: true }).evaluate((group) => {
      const { clientWidth } = document.documentElement;
      const buttons = [...group.querySelectorAll('button')];
      return {
        words: buttons.map((button) => button.textContent),
        past: buttons
          .filter((button) => {
            const words = document.createRange();
            words.selectNodeContents(button);
            const box = button.getBoundingClientRect();
            return [...words.getClientRects()].some(
              (line) =>
                line.left < Math.max(0, box.left) - 1 ||
                line.right > Math.min(clientWidth, box.right) + 1
            );
          })
          .map((button) => button.textContent),
        lines: new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top)))
          .size,
      };
    });
    expect(modes.words.length, 'choices found').toBeGreaterThanOrEqual(4);
    expect.soft(modes.past, 'choices cut off').toEqual([]);
    // They share one line where there is room for them.
    if (width === 390) expect.soft(modes.lines, 'lines of choices').toBe(1);
  });
}

/**
 * Lays each choice of a list out as if it were chosen: its name is written over the closed
 * list and wraps. It must stay inside the box and clear of the arrow, and no word may stand
 * on two lines.
 */
const readChoices = (list: Locator) =>
  list.evaluate((select: HTMLSelectElement) => {
    const written = select.nextElementSibling as HTMLElement;
    const text = written.firstChild!;
    const chosen = text.nodeValue;
    const arrow = select.parentElement!.querySelector('svg')!;
    const names = [...select.options].map((option) => option.text);
    const cutOff: string[] = [];
    const broken: string[] = [];
    for (const name of names) {
      text.nodeValue = name;
      const box = select.getBoundingClientRect();
      const right = arrow.getBoundingClientRect().left;
      const words = document.createRange();
      words.selectNodeContents(written);
      const isInFull = [...words.getClientRects()].every(
        (line) =>
          line.left >= box.left &&
          line.right <= right + 1 &&
          line.top >= box.top - 1 &&
          line.bottom <= box.bottom + 1
      );
      if (!isInFull) cutOff.push(name);
      for (const match of name.matchAll(/[^\s-]+-?|-/g)) {
        words.setStart(text, match.index);
        words.setEnd(text, match.index + match[0].length);
        const lines = new Set([...words.getClientRects()].map((part) => Math.round(part.top)));
        if (lines.size > 1) broken.push(`${match[0]} (on two lines)`);
      }
    }
    text.nodeValue = chosen;
    return { shown: written.textContent, choices: names.length, cutOff, broken };
  });

async function expectReadInFull(list: Locator, what: string, atLeast: number) {
  const found = await readChoices(list);
  expect(found.choices, `${what}: choices listed`).toBeGreaterThanOrEqual(atLeast);
  expect.soft(found.cutOff, `${what}: names cut off`).toEqual([]);
  expect.soft(found.broken, `${what}: words broken in two`).toEqual([]);
  return found.shown;
}

const longestBreed = 'Cavallo Romano della Maremma Laziale';
const longestColor = 'Silver Classic Cream Dun Champagne';

/* 640 to 768 px: where the old panel changed its columns. 393 px is a common phone. */
for (const width of [320, 360, 375, 390, 393, 412, 417, 430, 640, 685, 700, 720, 740, 768, 1366]) {
  test(`every breed and color is read in full once chosen at ${width} px`, async ({ page }) => {
    await openCatalog(page, width);
    const breed = breedList(page);
    await breed.selectOption({ label: longestBreed });
    // The choice lands in the page link first; wait until the list shows it.
    await expect(breed.locator('option:checked')).toHaveText(longestBreed);
    expect.soft(await expectReadInFull(breed, 'Breed', 100)).toBe(longestBreed);
    const sex = page.getByRole('combobox', { name: 'Sex', exact: true });
    await expectReadInFull(sex, 'Sex', 3);
    const order = page.getByRole('combobox', { name: 'Order', exact: true });
    await expectReadInFull(order, 'Order', 3);

    const refine = await openRefine(page);
    const color = refine.getByRole('combobox', { name: 'Coat color' });
    await color.selectOption({ label: longestColor });
    await expect(color.locator('option:checked')).toHaveText(longestColor);
    expect.soft(await expectReadInFull(color, 'Coat color', 100)).toBe(longestColor);
    const access = refine.getByRole('combobox', { name: 'Stud availability' });
    await expectReadInFull(access, 'Stud availability', 3);
  });
}

test('the breed list still works from the keyboard and is named once', async ({ page }) => {
  await openCatalog(page, 320);
  const breed = breedList(page);
  await breed.focus();
  await page.keyboard.type('Cavallo Romano');
  await expect(breed.locator('option:checked')).toHaveText(longestBreed);
  // The name written over the list follows it, and screen readers skip it.
  const written = breed.locator('xpath=following-sibling::*[@aria-hidden="true"][1]');
  await expect(written).toHaveText(longestBreed);
  // A click on the written name reaches the list.
  const isReached = await written.evaluate((name) => {
    name.scrollIntoView({ block: 'center' });
    const box = name.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit === name.previousElementSibling;
  });
  expect(isReached).toBe(true);
  // High contrast shows the list's own one-line words, so the name covers them.
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(written).toBeVisible();
  const covered = await written.evaluate((name) => {
    const box = name.getBoundingClientRect();
    const list = name.previousElementSibling!.getBoundingClientRect();
    return {
      paint: getComputedStyle(name).backgroundColor,
      // What the name leaves uncovered at the list's left, top and bottom edges.
      gap: Math.max(box.left - list.left, box.top - list.top, list.bottom - box.bottom),
    };
  });
  expect(covered.paint).not.toBe('rgba(0, 0, 0, 0)');
  expect(covered.gap).toBeLessThanOrEqual(2);
  await page.emulateMedia({ forcedColors: null });
  // The written name adds no stop of its own: Tab goes on to the next filter.
  await breed.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Sex', exact: true })).toBeFocused();
});
