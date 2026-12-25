/**
 * The stable page's tabs and tools in a real browser (Equoria-7ho8q.6.6): what
 * only layout can show. One row on a computer as drawn, two-line tabs on a
 * phone, nothing sliding sideways at any size, the row staying while the horses
 * go by, and Refine between the top bar and the bottom menu.
 *
 * To give them any horses, this opens the public sign-in
 * page and mounts the real ones beside it with stableToolsHarness.tsx.
 */
import { test, expect, type Page } from '@playwright/test';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({ storageState: { cookies: [], origins: [] } });

/** The stable in Stacey's picture: 19, 41, 17, 22 and 9, with 32 needing care. */
function drawnStable() {
  const today = new Date().toISOString();
  const kinds = [
    { sex: 'Stallion', ageYears: 8, count: 19 },
    { sex: 'Mare', ageYears: 7, count: 41 },
    { sex: 'Colt', ageYears: 2, count: 17 },
    { sex: 'Filly', ageYears: 1, count: 22 },
    { sex: 'Mare', ageYears: 22, count: 9 },
  ];
  let id = 0;
  const horses = kinds.flatMap(({ sex, ageYears, count }) =>
    Array.from({ length: count }, () => {
      id += 1;
      return {
        id,
        name: `Horse ${id}`,
        sex,
        ageYears,
        breed: { id: id % 3, name: ['Morgan', 'Arabian', 'Shire'][id % 3] },
        temperament: id % 2 ? 'Calm' : 'Spirited',
        healthStatus: 'Good',
        displayedHealth: 'Good',
        feedHealth: 'Good',
        lastFedDate: id <= 32 ? null : today,
        lastShod: today,
        lastGroomed: today,
        lastVettedDate: today,
      };
    })
  );
  return { horses, assignments: [] };
}

/** Of every health, and a rider for the first horse, so that every choice has its words. */
function mixedStable(count = Infinity) {
  const healths = ['Excellent', 'Very Good', 'Good', 'Fair', 'Bad'];
  return {
    horses: drawnStable()
      .horses.slice(0, count)
      .map((horse, index) => ({ ...horse, healthStatus: healths[index % 5] })),
    assignments: [{ id: 1, riderId: 7, horseId: 1, riderName: 'Mirabel Ashdown', isActive: true }],
  };
}

async function setTextSize(page: Page, px: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard: px, fixed: 13 } });
}

async function openTools(page: Page, screen: Screen, link = '', stable: object = drawnStable()) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.goto(`/login${link}`);
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/stableToolsHarness.tsx').then((harness) =>
      harness.mountStableTools(${JSON.stringify(stable)}))`
  );
  await page.evaluate(() => document.querySelector('[data-harness]')!.classList.add('app-shell'));
  await expect(page.getByRole('tab', { name: 'All', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Parts of the pinned row that are cut off or hang past the screen. */
const cutOff = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.stable-bar *, .stable-find *')]
      .filter((part) => !part.closest('.stable-spoken, .stable-sort__list'))
      .filter((part) => {
        const box = part.getBoundingClientRect();
        const spills = part.matches('.stable-tabs__tab') && part.scrollWidth > part.clientWidth + 1;
        return box.width > 1 && (box.left < -1 || box.right > innerWidth + 1 || spills);
      })
      .map((part) => part.className || part.textContent)
  );

/** How many rows the matching parts stand in. */
const rows = (page: Page, selector: string) =>
  page.evaluate(
    (query) =>
      new Set(
        [...document.querySelectorAll(query)].map((part) =>
          Math.round(part.getBoundingClientRect().top / 8)
        )
      ).size,
    selector
  );

const screens: (Screen & { tabRows: number })[] = [
  { width: 1920, height: 1080, tabRows: 1 },
  { width: 1440, height: 900, tabRows: 1 },
  { width: 1200, height: 800, tabRows: 1 },
  { width: 768, height: 1024, tabRows: 1 },
  { width: 390, height: 844, tabRows: 1 },
  { width: 320, height: 568, tabRows: 2 },
  { width: 320, height: 568, text: 32, tabRows: 3 },
  { width: 1280, height: 800, text: 32, tabRows: 2 },
];

for (const screen of screens) {
  test(`nothing is cut or slides sideways at ${screenName(screen)}`, async ({ page }, info) => {
    await openTools(page, screen);
    await page.screenshot({ path: info.outputPath('tools.png') });
    expect(await cutOff(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      screen.width
    );
    const tabRows = await rows(page, '.stable-tabs__tab');
    if (screen.text) expect(tabRows).toBeLessThanOrEqual(screen.tabRows);
    else expect(tabRows).toBe(screen.tabRows);
  });
}

test('one row of tabs and tools at 1440, as drawn', async ({ page }) => {
  await openTools(page, { width: 1440, height: 900 });
  expect(await rows(page, '.stable-tabs, .stable-tools')).toBe(1);
});

// With the 17px a Windows scroll bar takes, which this browser does not draw.
for (const width of [1260, 1280, 1366, 1440]) {
  test(`one row at ${width} px, whichever way it is sorted and with a filter on`, async ({
    page,
  }) => {
    for (const order of ['youngest', 'oldest', 'name-asc', 'name-desc']) {
      await openTools(page, { width, height: 768 }, `?breed=Morgan&order=${order}`);
      await page.evaluate(() => {
        document.documentElement.style.paddingRight = '17px';
      });
      // Middles, since the parts are not all as tall.
      const middles = await page.evaluate(() =>
        [...document.querySelectorAll('.stable-tabs__tab, .stable-tools > *')].map((part) => {
          const box = part.getBoundingClientRect();
          return Math.round(box.top + box.height / 2);
        })
      );
      expect(middles.length).toBe(11);
      expect(Math.max(...middles) - Math.min(...middles), order).toBeLessThanOrEqual(2);
      const search = page.getByRole('searchbox', { name: 'Find a horse' });
      const cut = await search.evaluate((field) => {
        const pen = document.createElement('canvas').getContext('2d')!;
        const { font, fontSize } = getComputedStyle(field);
        pen.font = font;
        // The browser keeps about a letter's height at the end for its clear button.
        return pen.measureText('Find a horse').width + parseFloat(fontSize) - field.clientWidth;
      });
      expect(cut, 'its words are cut').toBeLessThanOrEqual(0);
    }
  });
}

// Small words are the price of one line; a row that wraps anyway keeps the drawn size.
test('the words of the row are small only where that makes it one line', async ({ page }) => {
  await openTools(page, { width: 1440, height: 768 }, '?breed=Morgan');
  await page.evaluate(() => {
    document.documentElement.style.paddingRight = '17px';
  });
  const wasted: string[] = [];
  for (let width = 1200; width <= 1440; width += 8) {
    await page.setViewportSize({ width, height: 768 });
    const row = await page.evaluate(() => {
      const parts = [...document.querySelectorAll('.stable-tabs__tab, .stable-tools > *')];
      const middles = parts.map((part) => {
        const box = part.getBoundingClientRect();
        return box.top + box.height / 2;
      });
      return {
        isOneLine: Math.max(...middles) - Math.min(...middles) <= 2,
        words: parseFloat(getComputedStyle(parts[0]).fontSize),
      };
    });
    if (!row.isOneLine && row.words < 13) wasted.push(`${width} px: ${row.words} px words`);
  }
  expect(wasted).toEqual([]);
});

/** The bars the horses pass under: the pinned row's foot and the real menu's top. */
const openRoom = (page: Page) =>
  page.evaluate(() => ({
    top: document.querySelector('.stable-bar')!.getBoundingClientRect().bottom,
    foot: document
      .querySelector('[data-harness] nav[aria-label="Primary navigation"]')!
      .getBoundingClientRect().top,
  }));

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 1024, height: 440 },
]) {
  test(`no card reached with Tab or Shift+Tab is partly covered, at ${screenName(screen)}, ${screen.height} px tall`, async ({
    page,
  }) => {
    await openTools(page, screen);
    await page.getByRole('button', { name: 'List view' }).focus();
    const bad: string[] = [];
    let cards = 0;
    const walk = async (key: string, steps: number) => {
      for (let step = 0; step < steps; step += 1) {
        await page.keyboard.press(key);
        const card = await page.evaluate(() => {
          const focused = document.activeElement!;
          if (!focused.matches('.stable-harness__panel li a')) return null;
          const { top, bottom } = focused.getBoundingClientRect();
          return { name: focused.textContent, top, bottom };
        });
        if (!card) continue;
        cards += 1;
        const room = await openRoom(page);
        if (card.top < room.top - 0.5)
          bad.push(`${key} ${card.name}: ${room.top - card.top} px on top`);
        if (card.bottom > room.foot + 0.5) {
          bad.push(`${key} ${card.name}: ${card.bottom - room.foot} px at the foot`);
        }
      }
    };
    await walk('Tab', 30);
    await walk('Shift+Tab', 27);
    expect(cards).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });
}

test('the pinned controls do not move the page when they are reached', async ({ page }) => {
  await openTools(page, { width: 1280, height: 720 });
  await page.evaluate(() => scrollTo(0, 1500));
  const before = await page.evaluate(() => scrollY);
  await page.getByRole('tab', { name: 'All', exact: true }).evaluate((tab) => {
    (tab as HTMLElement).focus({ preventScroll: true });
  });
  for (const part of ['searchbox', 'button', 'combobox', 'button', 'button', 'button']) {
    await page.keyboard.press('Tab');
    await expect(page.locator('.stable-bar :focus')).toHaveRole(part as 'button');
    expect(await page.evaluate(() => scrollY)).toBe(before);
  }
});

for (const screen of [
  { width: 1024, height: 768 },
  { width: 1100, height: 800 },
  { width: 1199, height: 800 },
  { width: 1200, height: 800 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 700 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1536, height: 864, text: 20 },
  { width: 390, height: 844 },
  { width: 1200, height: 800, view: 'list' },
  { width: 1280, height: 720, view: 'list' },
  { width: 1366, height: 768, view: 'list' },
  { width: 1440, height: 900, view: 'list' },
  { width: 1920, height: 1080, view: 'list' },
] as (Screen & { view?: 'list' })[]) {
  const isList = screen.view === 'list';
  test(`Refine ends at the bottom menu, hides no control and Clear All works, at ${screenName(screen)}, ${screen.height} px tall${isList ? ', in the list view' : ''}`, async ({
    page,
  }, info) => {
    await openTools(page, screen, `?breed=Morgan&refine=open${isList ? '&mode=ledger' : ''}`);
    // The care side stands beside the grid only; the list has the whole width.
    const stable = (await page.locator('[data-harness-stable]').boundingBox())!;
    expect(stable.width).toBe(screen.width - (screen.width >= 1200 && !isList ? 320 : 0));
    const panel = page.locator('.refine-board, .refine-view');
    await expect(panel).toBeVisible();
    await page.screenshot({ path: info.outputPath('refine.png') });
    const box = (await panel.boundingBox())!;
    const barFoot = await page.evaluate(
      () => document.querySelector('[data-harness] > div')!.getBoundingClientRect().bottom
    );
    expect(Math.abs(box.y - barFoot)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height - (await openRoom(page)).foot)).toBeLessThanOrEqual(1);

    // What can still take focus stands beside it, never under it.
    const under = await page.evaluate(() => {
      const region = document.querySelector('.refine-board, .refine-view')!;
      const { left, right } = region.getBoundingClientRect();
      const controls = 'a[href], button, input, select, [tabindex="0"]';
      return [
        ...document.querySelectorAll<HTMLElement>('[data-harness-stable] :is(' + controls + ')'),
      ]
        .filter((each) => !region.contains(each) && !each.closest('[inert]'))
        .filter((each) => {
          const at = each.getBoundingClientRect();
          return at.width > 0 && at.right > left + 1 && at.left < right - 1;
        })
        .map((each) => each.getAttribute('aria-label') ?? each.textContent);
    });
    expect(under).toEqual([]);

    // Its last control is reached by scrolling the panel itself, not the page.
    const isPanel = await panel.evaluate((region) => region.matches('.refine-board'));
    expect(isPanel).toBe(screen.width >= 1200 && !isList);
    const clear = panel.getByRole('button', { name: /^Clear/ });
    const last = isPanel ? clear : panel.getByRole('button', { name: 'Cancel' });
    await panel.hover({ position: { x: box.width / 2, y: box.height / 2 } });
    await page.mouse.wheel(0, 2000);
    for (const control of [last, clear]) {
      await expect
        .poll(() =>
          control.evaluate((element) => {
            const at = element.getBoundingClientRect();
            return [at.top + 2, at.bottom - 2].every((y) =>
              element.contains(document.elementFromPoint(at.left + at.width / 2, y))
            );
          })
        )
        .toBe(true);
    }
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await clear.click();
    await expect(panel.getByLabel('Breed')).toHaveValue('');
  });
}

for (const screen of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the row stays under the top bar while the horses go by, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openTools(page, screen);
    await page.evaluate(() => scrollTo(0, 1500));
    // The stand-in for the top bar is the harness's first part.
    const barBottom = await page.evaluate(
      () => document.querySelector('[data-harness] > div')!.getBoundingClientRect().bottom
    );
    const tabTop = (await page.getByRole('tab', { name: 'All', exact: true }).boundingBox())!.y;
    expect(tabTop).toBeGreaterThanOrEqual(barBottom - 1);
    expect(tabTop).toBeLessThan(barBottom + 40);
    const find = await page.getByRole('searchbox', { name: 'Find a horse' }).boundingBox();
    // A phone's search row scrolls away; a computer's field stays in the row.
    if (screen.width < 720) expect(find!.y).toBeLessThan(0);
    else expect(find!.y).toBeGreaterThan(0);
  });

  test(`every control is pressed 44px tall, at ${screenName(screen)}`, async ({ page }) => {
    await openTools(page, screen, '?health=needsCare');
    const controls = [
      page.getByRole('tab', { name: 'Mares' }),
      page.getByRole('button', { name: /^Refine/ }),
      page.getByRole('button', { name: 'Needs Care' }),
      page.getByRole('button', { name: 'List view' }),
      page.getByRole('button', { name: 'Clear All' }),
    ];
    for (const control of controls) {
      const reach = await control.evaluate((element) => {
        element.scrollIntoView({ block: 'center' });
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const middle = box.top + box.height / 2;
        return [-21, 21].every((dy) => element.contains(document.elementFromPoint(x, middle + dy)));
      });
      expect(reach, (await control.textContent()) ?? '').toBe(true);
    }
  });

  test(`Refine stays on the screen and closes with Escape or Cancel, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openTools(page, screen);
    const refine = page.getByRole('button', { name: /^Refine/ });
    await refine.click();
    const panel = page.getByRole('region', { name: 'Refine', exact: true });
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height + 1);
    if (screen.width >= 1200) {
      expect(Math.round(box.width)).toBe(320);
      await page.keyboard.press('Escape');
    } else {
      for (let step = 0; step < 30; step += 1) {
        await page.keyboard.press('Tab');
        const under = await page.evaluate(
          () =>
            !!document.activeElement?.closest('.stable-bar, .stable-find, .stable-harness__panel')
        );
        expect(under).toBe(false);
      }
      await panel.getByRole('button', { name: 'Cancel' }).click();
    }
    await expect(panel).toBeHidden();
    await expect(refine).toBeFocused();
  });
}

for (const width of [1440, 1024, 390]) {
  test(`the mouse picks words in Find a horse, and its x empties it, at ${width} px`, async ({
    page,
  }) => {
    await openTools(page, { width, height: 844 });
    const search = page.getByRole('searchbox', { name: 'Find a horse' });
    await search.fill('Horse 12');
    const box = (await search.boundingBox())!;
    const middle = box.y + box.height / 2;
    await page.mouse.dblclick(box.x + 10, middle);
    const picked = await search.evaluate((field: HTMLInputElement) =>
      field.value.slice(field.selectionStart!, field.selectionEnd!).trim()
    );
    expect(picked).toBe('Horse');
    // The browser draws its x at the very end of the field.
    await page.mouse.click(box.x + box.width - 6, middle);
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(page).not.toHaveURL(/search=/);

    // The pill's edge, 20 px off its middle, still reaches the field.
    await search.evaluate((field: HTMLElement) => field.blur());
    await page.mouse.click(box.x + 10, middle + 20);
    await expect(search).toBeFocused();
  });
}

for (const { width, link } of [
  { width: 1024, link: '' },
  { width: 390, link: '' },
  { width: 1440, link: '?mode=ledger' },
]) {
  test(`Escape leaves the full Refine view with nothing changed, at ${width} px${link && ', in the list view'}`, async ({
    page,
  }) => {
    await openTools(page, { width, height: 844 }, link);
    const refine = page.getByRole('button', { name: /^Refine/ });
    await refine.click();
    const view = page.locator('.refine-view');
    await view.getByLabel('Breed').selectOption('Morgan');
    // As in the panel, the first Escape empties a search with words in it.
    await view.getByRole('searchbox').fill('Horse');
    await page.keyboard.press('Escape');
    await expect(view.getByRole('searchbox')).toHaveValue('');
    await expect(view).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(view).toBeHidden();
    await expect(refine).toBeFocused();
    await expect(refine).toHaveAccessibleName('Refine');
    await expect(page).not.toHaveURL(/breed=|refine=/);
  });
}

test('List view, pressed beside the open Refine panel, shows the list', async ({ page }) => {
  await openTools(page, { width: 1440, height: 900 }, '?mode=portrait');
  await page.getByRole('button', { name: 'Refine' }).click();
  await page.locator('.refine-board').getByLabel('Breed').selectOption('Morgan');
  const list = page.getByRole('button', { name: 'List view' });
  await list.click();
  await expect(page).toHaveURL(/mode=ledger/);
  await expect(page).not.toHaveURL(/refine=/);
  await expect(page.locator('.refine-board, .refine-view')).toHaveCount(0);
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await expect(list).toBeFocused();
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(page).toHaveURL(/breed=Morgan/);
  // Refine opens again from there, as a view of its own.
  await page.getByRole('button', { name: /^Refine/ }).click();
  await expect(page.locator('.refine-view')).toBeVisible();
});

for (const width of [320, 768, 1200]) {
  test(`every tab and tool is pressed 44px tall where the row wraps, at ${width} px`, async ({
    page,
  }) => {
    await openTools(page, { width, height: 844 });
    const short = await page.evaluate(() =>
      [...document.querySelectorAll('.stable-bar :is([role="tab"], button, input, select)')]
        .filter((control) => {
          const reach = control.closest('.stable-search') ?? control;
          const box = reach.getBoundingClientRect();
          const middle = box.top + box.height / 2;
          return ![-21, 21].every((dy) =>
            reach.contains(document.elementFromPoint(box.left + box.width / 2, middle + dy))
          );
        })
        .map((control) => control.textContent || control.getAttribute('aria-label'))
    );
    expect(short).toEqual([]);
  });
}

test('no horse shows beside the bottom menu under the full Refine view, at 1024 px', async ({
  page,
}) => {
  await openTools(page, { width: 1024, height: 768 }, '?refine=open');
  await expect(page.locator('.refine-view')).toBeVisible();
  const { foot } = await openRoom(page);
  const seen = await page.evaluate((top) => {
    const at = (x: number, y: number) => document.elementFromPoint(x, y)!;
    return {
      beside: [2, 100, innerWidth - 100, innerWidth - 2].flatMap((x) =>
        [top + 2, innerHeight - 2].map((y) => !!at(x, y).closest('.refine-view'))
      ),
      isMenuOnTop: !!at(innerWidth / 2, top + 30).closest('nav'),
    };
  }, foot);
  expect(seen).toEqual({ beside: Array(8).fill(true), isMenuOnTop: true });
});

/* ─── Refine: what is on it, and the place it gives back (Equoria-1sx3d.8) ───────── */

const refinePill = (page: Page) => page.getByRole('button', { name: /^Refine/ });
const refineRegion = (page: Page) => page.getByRole('region', { name: 'Refine', exact: true });
const refineTitle = (page: Page) => page.getByRole('heading', { name: 'Refine', exact: true });
const horseCards = (page: Page) => page.locator('ul[aria-label="Horses"] > li');
const scrolled = (page: Page) => page.evaluate(() => scrollY);

for (const screen of [
  { width: 320, height: 568 },
  { width: 320, height: 568, text: 32 },
  { width: 375, height: 667 },
  { width: 375, height: 667, text: 32 },
  { width: 768, height: 1024 },
  { width: 768, height: 1024, text: 32 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1280, height: 800, text: 20 },
  { width: 1280, height: 800, text: 32 },
] as Screen[]) {
  test(`everything on Refine is seen whole and reached with Tab, at ${screenName(screen)}`, async ({
    page,
  }, info) => {
    await openTools(page, screen, '', mixedStable());
    await refinePill(page).click();
    await expect(refineTitle(page)).toBeFocused();
    await page.screenshot({ path: info.outputPath('refine.png') });
    const before = await scrolled(page);
    const bad: string[] = [];
    let seen = 0;
    for (let step = 0; step < 40; step += 1) {
      await page.keyboard.press('Tab');
      const found = await page.evaluate(() => {
        const focused = document.activeElement as HTMLElement;
        const region = document.querySelector('.refine-board, .refine-view')!;
        if (!region.contains(focused)) return null;
        const shown = focused.closest('.refine-choice') ?? focused;
        const box = shown.getBoundingClientRect();
        // Its top and foot must be what is drawn there, not a bar over it.
        const isCovered = [box.top + 2, box.bottom - 2].some((y) => {
          const top = document.elementFromPoint(box.left + box.width / 2, y);
          return !top || !(shown.contains(top) || top.contains(shown));
        });
        // How tall it is to a finger. A top button may be drawn smaller than it can be
        // pressed; a row or a field is drawn as tall as that.
        const middle = box.top + box.height / 2;
        const reach = (way: 1 | -1) => {
          let far = 0;
          while (far < 60) {
            const at = document.elementFromPoint(box.left + box.width / 2, middle + way * far);
            if (!at || !shown.contains(at)) break;
            far += 0.5;
          }
          return far;
        };
        const press = focused.matches('.roster-control') ? reach(-1) + reach(1) : box.height;
        return { name: (shown.textContent || focused.id).slice(0, 40), isCovered, press };
      });
      if (!found) break;
      seen += 1;
      if (found.isCovered) bad.push(`${found.name}: covered`);
      // Half a pixel each way is rounding.
      if (found.press < 43) bad.push(`${found.name}: ${found.press} px to press`);
      // Asked here, while focus is on Refine: from the panel, Tab goes on to the horses.
      if ((await scrolled(page)) !== before) bad.push(`${found.name}: moved the page`);
    }
    expect(seen).toBeGreaterThanOrEqual(6);
    expect(bad).toEqual([]);
    // The full view keeps the page still even once Tab has left it.
    if (screen.width < 1200) expect(await scrolled(page), 'the page under it').toBe(before);

    const cut = await page.evaluate(() => {
      const region = document.querySelector('.refine-board, .refine-view')!;
      const words = '.refine-choice__words, legend, label, h2, p:not(.roster-spoken), button';
      return [...region.querySelectorAll<HTMLElement>(words)]
        .filter((each) => each.scrollWidth > each.clientWidth + 1 && each.clientWidth > 1)
        .map((each) => each.textContent);
    });
    expect(cut, 'cut words').toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      'sideways'
    ).toBeLessThanOrEqual(screen.width);
  });
}

test('the open panel’s own controls do not move the page', async ({ page }) => {
  await openTools(page, { width: 1280, height: 800 }, '?refine=open');
  await page.evaluate(() => scrollTo(0, 900));
  await expect.poll(() => scrolled(page)).toBeGreaterThan(700);
  const before = await scrolled(page);
  await refineTitle(page).evaluate((title) => title.focus({ preventScroll: true }));
  let reached = 0;
  for (let press = 0; press < 30; press += 1) {
    await page.keyboard.press('Tab');
    const isInside = await page.evaluate(() => !!document.activeElement!.closest('.refine-board'));
    if (!isInside) break;
    reached += 1;
    expect(await scrolled(page)).toBe(before);
  }
  expect(reached).toBeGreaterThanOrEqual(6);
});

test('a choice that would leave no horse is dimmed, and only such a choice', async ({ page }) => {
  for (const width of [375, 1280]) {
    await openTools(
      page,
      { width, height: 800 },
      '?barn=mares&health=needsCare&refine=open',
      mixedStable()
    );
    const looks = await refineRegion(page).evaluate((region) => {
      const light = (element: Element) =>
        getComputedStyle(element)
          .color.match(/[\d.]+/g)!
          .slice(0, 3)
          .reduce((sum, part) => sum + Number(part), 0);
      const choices = [...region.querySelectorAll('.refine-choice:not(:has(:checked))')].map(
        (choice) => ({
          count: parseInt(choice.querySelector('.refine-choice__count')!.textContent!, 10),
          lights: ['words', 'count'].map((part) =>
            light(choice.querySelector(`.refine-choice__${part}`)!)
          ),
        })
      );
      const options = [...region.querySelectorAll('option')]
        .filter((option) => /\(\d+\)$/.test(option.text))
        .map((option) => ({
          count: Number(/\((\d+)\)$/.exec(option.text)![1]),
          lights: [light(option)],
        }));
      return { choices, options };
    });
    for (const [kind, all] of Object.entries(looks)) {
      const none = all.filter(({ count }) => count === 0);
      const some = all.filter(({ count }) => count > 0);
      expect(none.length, kind).toBeGreaterThan(0);
      expect(some.length, kind).toBeGreaterThan(0);
      for (const part of none[0].lights.keys()) {
        const brightest = Math.max(...none.map(({ lights }) => lights[part]));
        const dullest = Math.min(...some.map(({ lights }) => lights[part]));
        expect(brightest, `${kind} at ${width} px`).toBeLessThan(dullest - 60);
      }
    }
  }
});

test('says why nothing matches, and the button named puts it right', async ({ page }, info) => {
  for (const width of [375, 1280]) {
    const refineOpen = width > 1000 ? '&refine=open' : '';
    await openTools(
      page,
      { width, height: 800 },
      `?barn=mares&age=under3&health=needsCare${refineOpen}`
    );
    await expect(page.getByText('You have 41 mares:')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`no-match-${width}.png`) });
    await page.getByRole('button', { name: 'Remove Under 3' }).click();
    await expect(horseCards(page)).toHaveCount(13);
  }
});

test('a long line of what is on wraps, and nothing scrolls sideways', async ({ page }) => {
  test.setTimeout(90_000);
  const link =
    '?barn=stallions&breed=Arabian&age=3to20&health=status%3AVery%20Good&temperament=Spirited';
  for (const screen of screens) {
    await openTools(page, screen, link, mixedStable());
    await expect(page.locator('.stable-summary__words')).toHaveText(
      /^Stallions · Arabian · 3 to 20 · Health: Very Good · Spirited: \d of 19$/
    );
    expect(await cutOff(page), screenName(screen)).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      screenName(screen)
    ).toBeLessThanOrEqual(screen.width);
  }
});

test('the phone view covers a short page, down to the menu', async ({ page }) => {
  await openTools(page, { width: 375, height: 667 }, '', mixedStable(2));
  await refinePill(page).click();
  await expect(refineRegion(page)).toBeVisible();
  const { foot } = await openRoom(page);
  const uncovered = await page.evaluate((menu) => {
    const bar = document.querySelector('[data-harness] > div')!.getBoundingClientRect().bottom;
    const places: number[] = [];
    for (let y = bar + 2; y < menu - 1; y += 20) places.push(y);
    return [...places, menu - 2].filter(
      (y) => !document.elementFromPoint(innerWidth / 2, y)!.closest('.refine-view')
    );
  }, foot);
  expect(uncovered).toEqual([]);
});

/** The horses drawn, three hundred of them. */
const threeHundred = () => {
  const { horses, assignments } = drawnStable();
  return {
    assignments,
    horses: Array.from({ length: 300 }, (_, index) => ({
      ...horses[index % horses.length],
      id: index + 1,
      name: `Horse ${index + 1}`,
    })),
  };
};

for (const screen of [
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test(`closed without a change, Refine gives the place back among 300 horses, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openTools(page, screen, '', threeHundred());
    const isPhone = screen.width < 720;
    // A phone's Refine goes by with the page: as far down as it can still be pressed,
    // which is where the page puts a control it scrolls to. Any lower, and the press
    // below would itself move the page.
    await refinePill(page).evaluate((pill, stays) => {
      if (stays) scrollTo(0, 5000);
      else pill.scrollIntoView({ block: 'start' });
    }, !isPhone);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(isPhone ? 50 : 4000);
    const before = await scrolled(page);
    const isView = screen.width < 1200;

    for (const close of isView ? ['Cancel', 'Back', 'back'] : ['Close', 'back']) {
      await refinePill(page).click();
      await expect(refineTitle(page)).toBeFocused();
      if (isView) {
        await refineRegion(page).getByText('Under 3', { exact: true }).click();
        await refineTitle(page).hover();
        await page.mouse.wheel(0, 900); // over the view's own top: the page must not move
      }
      if (close === 'back') await page.goBack();
      else await refineRegion(page).getByRole('button', { name: close }).click();
      await expect(refineRegion(page)).toBeHidden();
      await expect(refinePill(page)).toBeFocused();
      await expect(horseCards(page)).toHaveCount(300);
      expect(await scrolled(page), close).toBe(before);
    }
  });
}

// So short a screen that the row is not pinned: the control that gets focus back is
// far above, and the page must not go there.
test('closed with Escape on a short screen, the page stays where it is', async ({ page }) => {
  await openTools(page, { width: 1280, height: 400 }, '?refine=open');
  await refineTitle(page).focus();
  await page.evaluate(() => scrollTo(0, 1500));
  await expect.poll(() => scrolled(page)).toBeGreaterThan(1200);
  const before = await scrolled(page);
  await page.keyboard.press('Escape');
  await expect(refineRegion(page)).toBeHidden();
  await expect(refinePill(page)).toBeFocused();
  expect(await scrolled(page)).toBe(before);
});
