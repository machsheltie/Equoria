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

/*
 * Equoria-g1i3m: a chosen breed or color is read in full, the longest included.
 * A closed list is one line, so a long name is written over it and wraps; the
 * words the player sees are measured, whichever of the two shows them.
 */
const longestNames = [
  { id: 'filter-breedId', label: 'Cavallo Romano della Maremma Laziale' },
  { id: 'filter-color', label: 'Silver Classic Cream Dun Champagne' },
];

/* 640 to 768 px: where the panel changes from two columns to four. */
/* 393 px is a common phone; two columns start above 416 px. */
for (const width of [320, 375, 390, 393, 412, 417, 430, 640, 685, 700, 720, 740, 768, 1366]) {
  test(`every breed and color is read in full once chosen at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Advanced filters' }).click();
    for (const { id, label } of longestNames) {
      await page.locator(`#${id}`).selectOption({ label });
      // The choice lands in the page link first; wait until the list shows it.
      await expect(page.locator(`#${id} option:checked`)).toHaveText(label);
    }
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const found = await page.evaluate((chosen) => {
      const pen = document.createElement('canvas').getContext('2d')!;
      return chosen.map(({ id, label }) => {
        const list = document.getElementById(id) as HTMLSelectElement;
        const style = getComputedStyle(list);
        pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const inset = (side: 'Left' | 'Right') =>
          parseFloat(style[`border${side}Width`]) + parseFloat(style[`padding${side}`]);
        const room = list.getBoundingClientRect().width - inset('Left') - inset('Right');
        // The list's own words are see-through when a name is written over it.
        const written =
          style.color === 'rgba(0, 0, 0, 0)' ? (list.nextElementSibling as HTMLElement) : null;

        const readInFull = (name: string) => {
          if (!written) return pen.measureText(name).width <= room;
          // Lay each name out as if chosen: inside the box, clear of the arrow.
          written.firstChild!.nodeValue = name;
          const box = list.getBoundingClientRect();
          const words = document.createRange();
          words.selectNodeContents(written);
          return [...words.getClientRects()].every(
            (line) =>
              line.left >= box.left + inset('Left') - 1 &&
              line.right <= box.right - inset('Right') + 1 &&
              line.top >= box.top &&
              line.bottom <= box.bottom
          );
        };

        const shown = written ? written.textContent : list.options[list.selectedIndex].text;
        const names = [...list.options].map((option) => option.text);
        const shownInFull = shown === label && readInFull(label);
        const cutOff = names.filter((name) => !readInFull(name));
        if (written) written.firstChild!.nodeValue = label;
        const broken = names
          .flatMap((name) => name.split(/(?<=-)|\s+/))
          .filter((word) => pen.measureText(word).width > room);
        // And as laid out: no word of a written name sits on two lines.
        if (written) {
          const word = document.createRange();
          for (const name of names) {
            const node = written.firstChild!;
            node.nodeValue = name;
            for (const match of name.matchAll(/[^\s-]+-?|-/g)) {
              word.setStart(node, match.index);
              word.setEnd(node, match.index + match[0].length);
              const lines = new Set([...word.getClientRects()].map((part) => Math.round(part.top)));
              if (lines.size > 1) broken.push(`${match[0]} (on two lines)`);
            }
          }
          written.firstChild!.nodeValue = label;
        }
        return { id, choices: names.length, shownInFull, cutOff, broken };
      });
    }, longestNames);

    // Sort, sex and stud show one line each: every word of every choice.
    const oneLine = await page.evaluate(
      (written) => {
        const pen = document.createElement('canvas').getContext('2d')!;
        const lists = [...document.querySelectorAll('main select')] as HTMLSelectElement[];
        const short = lists.filter((list) => !written.includes(list.id));
        const cutOff = short.flatMap((list) => {
          const style = getComputedStyle(list);
          pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const room =
            list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return [...list.options]
            .filter((option) => pen.measureText(option.text).width > room)
            .map((option) => option.text);
        });
        return { lists: short.length, cutOff };
      },
      longestNames.map(({ id }) => id)
    );
    expect(oneLine.lists, 'one-line lists found').toBe(3);
    expect.soft(oneLine.cutOff, 'sort, sex and stud words cut off').toEqual([]);

    for (const { id, choices, shownInFull, cutOff, broken } of found) {
      expect(choices, `${id}: choices listed`).toBeGreaterThan(100);
      expect.soft(shownInFull, `${id}: the chosen name is read in full`).toBe(true);
      expect.soft(cutOff, `${id}: names cut off`).toEqual([]);
      // Names wrap between words.
      expect.soft(broken, `${id}: words broken in two`).toEqual([]);
    }
  });
}

test('the breed list still works from the keyboard and is named once', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Advanced filters' }).click();
  const breed = page.getByRole('combobox', { name: 'Breed', exact: true });
  await expect(breed.locator('option')).not.toHaveCount(1);

  await breed.focus();
  await page.keyboard.type('Cavallo Romano');
  await expect(breed.locator('option:checked')).toHaveText('Cavallo Romano della Maremma Laziale');
  // The name written over the list follows it, and screen readers skip it.
  const written = page.locator('#filter-breedId + [aria-hidden="true"]');
  await expect(written).toHaveText('Cavallo Romano della Maremma Laziale');
  // A click on the written name reaches the list.
  const reached = await written.evaluate((name) => {
    name.scrollIntoView({ block: 'center' });
    const box = name.getBoundingClientRect();
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.id;
  });
  expect(reached).toBe('filter-breedId');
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
