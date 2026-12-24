/**
 * The top of the horse page in a real browser (Equoria-mz0at.3): what only layout
 * can show. Nothing stands over the horse, the plate and the buttons are above the
 * menu ribbon on ordinary windows, no name is split, and the open name form can be
 * used on a low window.
 *
 * No live page has it before Equoria-mz0at.5, so this opens the public sign-in
 * page and mounts the real pieces beside it with horseStallHarness.tsx.
 */
import { test, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // With scroll bars that take room, as on Windows. Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const born = (days: number) => gameCalendarDate(new Date(), -days).toISOString();

const thunder = {
  id: 7,
  name: 'Thunder',
  breed: 'American Saddlebred',
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  age: 5,
  ageYears: 5,
  gender: 'Stallion',
  dateOfBirth: born(37),
  displayedHealth: 'Very Good',
  currentTitle: 'Noteworthy',
  titlePoints: 30,
  stats: {
    precision: 31,
    strength: 132,
    speed: 33,
    agility: 34,
    intelligence: 36,
    stamina: 237,
    balance: 38,
    flexibility: 40,
    obedience: 41,
    focus: 42,
  },
};

const record = { wins: 12, secondPlaces: 3, thirdPlaces: 1, totalPrizeMoney: 12500 };

async function openStall(page: Page, screen: Screen, horse: object = {}, scene: object = {}) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto('/login');
  const whole = {
    horse: { ...thunder, ...horse },
    record,
    points: 2350,
    types: ['Dressage', 'Show Jumping'],
    ...scene,
  };
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/horse-detail/__tests__/horseStallHarness.tsx').then((harness) =>
      harness.mountHorseStall(${JSON.stringify(whole)}))`
  );
  await expect(page.locator('.stall-nameplate__name')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Boxes on the screen; the menu's top is that of its highest part. */
function measure(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const harness = document.querySelector('[data-harness]')!;
    const menu = harness.querySelector('.equoria-bottom-ribbon-wrap')!;
    const parts = [...menu.querySelectorAll('*')].map(box).filter((b) => b.width && b.height);
    const horse = box(harness.querySelector('.horse-stall__horse')!);
    const overTheHorse = [
      ...harness.querySelectorAll(
        '.horse-stall__back, .stall-nameplate, .stall-door__owner, .stall-door__tags > *, .stall-rosettes, .horse-stall__actions'
      ),
    ]
      .filter((part) => {
        const b = box(part);
        const across = Math.min(b.right, horse.right) - Math.max(b.left, horse.left);
        const down = Math.min(b.bottom, horse.bottom) - Math.max(b.top, horse.top);
        return b.width > 0 && across > 1 && down > 1;
      })
      .map((part) => part.className);
    const { scrollWidth, clientWidth } = document.documentElement;
    return {
      overTheHorse,
      horseHeight: horse.height,
      menuTop: Math.min(...parts.map((b) => b.top)),
      actionsBottom: box(harness.querySelector('.horse-stall__actions')!).bottom,
      plateTop: box(harness.querySelector('.stall-nameplate')!).top,
      backBottom: box(harness.querySelector('.horse-stall__back')!).bottom,
      pageOver: scrollWidth - clientWidth,
    };
  });
}

const smallestPhone: Screen = { width: 320, height: 568 };
const windows: Screen[] = [
  { width: 1920, height: 940 },
  { width: 1440, height: 780 },
  { width: 1366, height: 650 },
  { width: 1280, height: 590 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 375, height: 667 },
];
const largeText: Screen[] = [
  { width: 1280, height: 720, text: 32 },
  { width: 390, height: 844, text: 32 },
];

const nameOf = (screen: Screen) => `${screenName(screen)}, ${screen.height} px high`;

for (const screen of [...windows, smallestPhone, ...largeText]) {
  test(`nothing stands over the horse, at ${nameOf(screen)}`, async ({ page }, info) => {
    await openStall(page, screen);
    await page.screenshot({ path: info.outputPath('stall.png') });
    const found = await measure(page);
    expect.soft(found.overTheHorse).toEqual([]);
    expect.soft(found.horseHeight, 'the horse is still worth looking at').toBeGreaterThan(150);
    expect.soft(found.pageOver, 'page wider than the screen').toBeLessThanOrEqual(0);
    if (windows.includes(screen)) {
      expect.soft(found.actionsBottom, 'buttons').toBeLessThanOrEqual(found.menuTop + 0.5);
    }
  });
}

test.describe('the name on the plate', () => {
  /** On how many lines each word of the name stands, then the whole name. */
  const lines = (page: Page) =>
    page.locator('.stall-nameplate__name').evaluate((heading) => {
      const text = heading.firstChild!;
      const linesOf = (from: number, to: number) => {
        const range = document.createRange();
        range.setStart(text, from);
        range.setEnd(text, to);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      };
      const words = [...text.textContent!.matchAll(/\S+/g)];
      return {
        words: words.map((word) => linesOf(word.index, word.index + word[0].length)),
        name: linesOf(0, text.textContent!.length),
      };
    });

  const ordinaryText: Screen[] = [
    { width: 1366, height: 650 },
    { width: 1024, height: 768 },
    { width: 375, height: 667 },
    { width: 360, height: 740 },
    smallestPhone,
  ];
  for (const screen of [...ordinaryText, { width: 1280, height: 590 }, ...largeText]) {
    for (const name of ['Thunder', 'Thunderstruck', 'Constellationist', 'Mammamia']) {
      test(`${name} stands on one line, at ${nameOf(screen)}`, async ({ page }) => {
        await openStall(page, screen, { name });
        expect(await lines(page)).toEqual({ words: [1], name: 1 });
      });
    }

    if (!ordinaryText.includes(screen)) continue;
    test(`40 letters take two lines at most, at ${nameOf(screen)}`, async ({ page }) => {
      await openStall(page, screen, { name: 'Moonflower of the Quiet Silver River Bay' });
      const found = await lines(page);
      expect(found.words).toEqual([1, 1, 1, 1, 1, 1, 1]);
      expect(found.name).toBeLessThanOrEqual(2);
    });
  }
});

for (const screen of [
  { width: 1366, height: 650 },
  { width: 1280, height: 590 },
  { width: 375, height: 667 },
]) {
  test(`a refused name can be put right, at ${nameOf(screen)}`, async ({ page }, info) => {
    await openStall(page, screen);
    await page.getByRole('button', { name: 'Edit horse name' }).click();
    await page.getByLabel('Horse name').fill('Moonflower of the Quiet <3 River Bay');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#horse-rename-error')).toBeVisible();
    await page.screenshot({ path: info.outputPath('rename.png') });

    const { plateTop, backBottom, overTheHorse } = await measure(page);
    expect(overTheHorse).toEqual([]);
    expect(plateTop, 'the form is below the back link').toBeGreaterThanOrEqual(backBottom);

    // Really pressed, with nothing in the way: Save refuses again, Cancel closes.
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#horse-rename-error')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Edit horse name' })).toBeFocused();
  });
}
