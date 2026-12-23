/**
 * The stable page's tabs and tools in a real browser (Equoria-7ho8q.6.6): what
 * only layout can show. One row on a computer as drawn, two-line tabs on a
 * phone, nothing sliding sideways at any size, the row staying while the horses
 * go by, and Refine within the screen.
 *
 * No page holds them before Equoria-7ho8q.6.9, so this opens the public sign-in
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

async function setTextSize(page: Page, px: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard: px, fixed: 13 } });
}

async function openTools(page: Page, screen: Screen, link = '') {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.goto(`/login${link}`);
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/stableToolsHarness.tsx').then((harness) =>
      harness.mountStableTools(${JSON.stringify(drawnStable())}))`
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
  { width: 1280, height: 800, text: 32, tabRows: 1 },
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

for (const screen of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the row stays under the top bar while the horses go by, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openTools(page, screen);
    await page.evaluate(() => scrollTo(0, 1500));
    const { top, pin } = await page.evaluate(() => ({
      top: document.querySelector('.stable-bar')!.getBoundingClientRect().top,
      pin: parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--roster-pin-top') || '0'
      ),
    }));
    const tabTop = (await page.getByRole('tab', { name: 'All', exact: true }).boundingBox())!.y;
    expect(tabTop).toBeGreaterThan(0);
    expect(tabTop).toBeLessThan(150);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(pin).toBeGreaterThanOrEqual(0);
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
    const panel = page.getByRole('region', { name: 'Refine Roster' });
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
