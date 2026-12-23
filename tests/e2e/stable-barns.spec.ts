/**
 * The player's own barns above the stable page's tabs, in a real browser
 * (Equoria-7ho8q.6.11): what only layout can show. The row and its small forms
 * cut nothing and cover nothing beside Refine, the pinned tools and the bottom
 * menu, with scroll bars shown, however many barns and however long their names.
 *
 * No page holds the row before Equoria-7ho8q.6.9, so this mounts the real parts
 * beside the public sign-in page with stableToolsHarness.tsx. What each button
 * does is in StableBarns.test.tsx.
 */
import { test, expect, type Page } from '@playwright/test';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const fewNames = ['Show String', 'Sales Prospects'];
const manyNames = [
  'Moonlit Broodmares',
  'Wide Words WWWWWWWWWWWWWWWWWWWWWWWWWWWWW', // 40 letters
  'Unbrokennamethatneverhasaspaceinitatall1',
  ...Array.from({ length: 21 }, (_, index) => `Hill Barn ${index + 1}`),
];

function stable(names: string[]) {
  const today = new Date().toISOString();
  const horses = Array.from({ length: 108 }, (_, index) => ({
    id: index + 1,
    name: `Horse ${index + 1}`,
    sex: index % 2 ? 'Mare' : 'Stallion',
    ageYears: 6,
    breed: { id: 1, name: 'Morgan' },
    healthStatus: 'Good',
    displayedHealth: 'Good',
    feedHealth: 'Good',
    lastFedDate: today,
    lastShod: today,
    lastGroomed: today,
    lastVettedDate: today,
  }));
  // Barn 1 holds sixty horses; the others hold one or none.
  const homeOf = (id: number) => (id <= 60 ? 1 : id <= 59 + names.length ? id - 59 : null);
  const housed = horses.map(({ id, name }) => ({ id, name, customBarnId: homeOf(id) }));
  const barns = names.map((name, index) => ({
    id: index + 1,
    name,
    isActive: index === 1,
    horses: housed.filter(({ customBarnId }) => customBarnId === index + 1),
  }));
  return { horses, assignments: [], barns: { slots: names.length + 1, horses: housed, barns } };
}

async function openBarns(page: Page, screen: Screen, names: string[], link = '') {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto(`/login${link}`);
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/stableToolsHarness.tsx').then((harness) =>
      harness.mountStableTools(${JSON.stringify(stable(names))}))`
  );
  await page.evaluate(() => document.querySelector('[data-harness]')!.classList.add('app-shell'));
  await expect(page.getByRole('region', { name: 'Your Barns' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(
    await page.evaluate(() => innerWidth - document.documentElement.clientWidth)
  ).toBeGreaterThan(5);
}

/** Every fault in the row as it stands: cut, sideways, covered, or too small to press. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) found.push(`page slides: ${root.scrollWidth}`);
    const row = document.querySelector<HTMLElement>('.stable-barns')!;
    const rowBox = row.getBoundingClientRect();
    const barBox = document.querySelector('.stable-bar')!.getBoundingClientRect();
    if (rowBox.bottom > barBox.top + 0.5) found.push('the row runs under the tabs');
    for (const part of row.querySelectorAll<HTMLElement>('*:not(.stable-spoken, option)')) {
      const box = part.getBoundingClientRect();
      const called = part.textContent || part.className;
      if (box.left < rowBox.left - 0.5 || box.right > rowBox.right + 0.5) {
        found.push(`hangs out: ${called}`);
      }
      if (part.matches('button') && part.scrollWidth > part.clientWidth + 1) {
        found.push(`words cut: ${called}`);
      }
    }
    for (const control of row.querySelectorAll<HTMLElement>('button, input, select')) {
      control.scrollIntoView({ block: 'center' });
      const box = control.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const middle = box.top + box.height / 2;
      if (
        ![-21, 0, 21].every((dy) => control.contains(document.elementFromPoint(x, middle + dy)))
      ) {
        found.push(`not 44px to press: ${control.textContent || control.tagName}`);
      }
    }
    scrollTo(0, 0);
    return found;
  });

const screens: Screen[] = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 1200, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 1280, height: 800, text: 32 },
  { width: 390, height: 844, text: 32 },
];

for (const screen of screens) {
  for (const [kind, names] of [
    ['two barns', fewNames],
    ['many barns with long names', manyNames],
  ] as const) {
    test(`${kind}: nothing is cut, covered or too small to press at ${screenName(screen)}`, async ({
      page,
    }) => {
      await openBarns(page, screen, [...names], '?barn=1');
      expect(await faults(page), 'the row').toEqual([]);
      if (names === manyNames) {
        await page.getByRole('button', { name: 'All 24 Barns' }).click();
        expect(await faults(page), 'every barn').toEqual([]);
      }
      for (const form of ['New Barn', 'Move a Horse', 'Edit Barn']) {
        await page.getByRole('button', { name: form }).click();
        expect(await faults(page), form).toEqual([]);
      }
    });
  }
}

for (const width of [1024, 1200, 1280, 1440, 1920]) {
  test(`two barns take one slim line at ${width} px`, async ({ page }) => {
    await openBarns(page, { width, height: 800 }, fewNames, '?barn=1');
    const row = await page.getByRole('region', { name: 'Your Barns' }).boundingBox();
    expect(row!.height).toBeLessThanOrEqual(56);
  });

  test(`Refine and an open form do not touch at ${width} px`, async ({ page }) => {
    await openBarns(page, { width, height: 800 }, manyNames, '?barn=2');
    await page.getByRole('button', { name: 'Edit Barn' }).click();
    await page.getByRole('button', { name: /^Refine/ }).click();
    const refine = page.locator('.refine-board, .refine-view');
    await expect(refine).toBeVisible();
    const isView = await refine.evaluate((panel) => panel.matches('.refine-view'));
    expect(isView).toBe(width < 1200);
    const row = page.locator('.stable-barns');
    if (isView) {
      // It covers the whole page: nothing behind it can be reached.
      expect(await row.evaluate((each) => !!each.closest('[inert]'))).toBe(true);
      return;
    }
    const [rowBox, refineBox] = [(await row.boundingBox())!, (await refine.boundingBox())!];
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(refineBox.x + 0.5);
    expect(await faults(page)).toEqual([]);
  });
}

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
]) {
  test(`the row goes by, the tabs stay, and the keyboard finds it clear of the bars at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openBarns(page, screen, fewNames, '?barn=1');
    await page.getByRole('button', { name: 'Edit Barn' }).click();
    const room = () =>
      page.evaluate(() => ({
        top: document.querySelector('[data-harness] > div')!.getBoundingClientRect().bottom,
        foot: document
          .querySelector('[data-harness] nav[aria-label="Primary navigation"]')!
          .getBoundingClientRect().top,
      }));
    await page.evaluate(() => scrollTo(0, 2500));
    const row = page.locator('.stable-barns');
    const rowBox = (await row.boundingBox())!;
    expect(rowBox.y + rowBox.height).toBeLessThan((await room()).top);
    await expect(page.getByRole('tab', { name: 'All', exact: true })).toBeInViewport();

    // Back up through it, from the last control before the tabs.
    await page.getByRole('button', { name: 'Close' }).focus();
    const covered: string[] = [];
    for (let step = 0; step < 70; step += 1) {
      const at = await page.evaluate(() => {
        const held = document.activeElement!;
        if (!held.closest('.stable-barns')) return null;
        const { top, bottom } = held.getBoundingClientRect();
        return { name: held.textContent || held.tagName, top, bottom };
      });
      if (!at) break;
      const { top, foot } = await room();
      if (at.top < top - 0.5 || at.bottom > foot + 0.5) covered.push(at.name);
      await page.keyboard.press('Shift+Tab');
    }
    expect(covered).toEqual([]);
  });
}
