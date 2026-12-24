/**
 * The top of the horse page in a real browser (Equoria-mz0at.3, .4): what only layout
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
  equippedFeedType: 'basic',
  feedHealth: 'good',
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

async function openStall(
  page: Page,
  screen: Screen,
  horse: object = {},
  scene: object = {},
  link = ''
) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto(`/login${link}`);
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

/** The server refuses every press. */
const refuse = (page: Page) =>
  page.route(/^[^?]*:\d+\/api\//, (route) =>
    route.request().url().includes('csrf')
      ? route.fulfill({ json: { csrfToken: 'token' } })
      : route.fulfill({ status: 400, json: { success: false, message: 'refused' } })
  );

/** Boxes on the screen; the menu's top is that of its highest part. */
function measure(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const harness = document.querySelector('[data-harness]')!;
    const menu = harness.querySelector('.equoria-bottom-ribbon-wrap')!;
    const parts = [...menu.querySelectorAll('*')].map(box).filter((b) => b.width && b.height);
    const horse = box(harness.querySelector('.horse-stall__horse')!);
    const cross = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const always = [
      '.horse-stall__back',
      '.stall-nameplate',
      '.stall-rosettes',
      '.stall-actions__five',
      '.stall-actions__tags',
    ];
    const overTheHorse = [
      ...harness.querySelectorAll(
        [...always, '.stall-door__owner', '.stall-door__tags > *', '.stall-actions__notes'].join()
      ),
    ]
      .filter((part) => box(part).width > 0 && cross(box(part), horse))
      .map((part) => part.className);
    const five = [...harness.querySelectorAll('.stall-action')];
    const pressed = [...five, ...harness.querySelectorAll('.stall-tag')];
    const notes = box(harness.querySelector('.stall-actions__notes')!);
    const { scrollWidth, clientWidth } = document.documentElement;
    return {
      missing: always.filter((part) => !harness.querySelector(part)?.getClientRects().length),
      overTheHorse,
      buttons: pressed.length,
      tooSmall: pressed
        .filter((button) => box(button).width < 44 || box(button).height < 44)
        .map((button) => button.textContent),
      cutWords: pressed
        .filter((button) => button.scrollWidth > button.clientWidth + 1)
        .map((button) => button.textContent),
      rowsOfFive: new Set(five.map((button) => Math.round(box(button).top))).size,
      notes: { width: notes.width, bottom: notes.bottom },
      notesOverRosettes: cross(notes, box(harness.querySelector('.stall-rosettes')!)),
      horseHeight: horse.height,
      menuTop: Math.min(...parts.map((b) => b.top)),
      fiveBottom: box(harness.querySelector('.stall-actions__five')!).bottom,
      tagsBottom: box(harness.querySelector('.stall-actions__tags')!).bottom,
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
    expect.soft(found.missing).toEqual([]);
    expect.soft(found.overTheHorse).toEqual([]);
    expect.soft(found.horseHeight, 'the horse is still worth looking at').toBeGreaterThan(150);
    expect.soft(found.pageOver, 'page wider than the screen').toBeLessThanOrEqual(0);
    expect.soft(found.buttons).toBe(8);
    expect.soft(found.tooSmall, 'under 44 px').toEqual([]);
    expect.soft(found.cutWords).toEqual([]);
    expect.soft(found.notes.width, 'nothing to say, so no plaque').toBe(0);
    if (!screen.text) expect.soft(found.rowsOfFive).toBe(1);
    if (windows.includes(screen)) {
      expect.soft(found.fiveBottom, 'buttons').toBeLessThanOrEqual(found.menuTop + 0.5);
      // On this low phone the tags follow on scrolling.
      if (screen.height !== 667)
        expect.soft(found.tagsBottom, 'tags').toBeLessThanOrEqual(found.menuTop + 0.5);
    }
  });
}

test.describe('the buttons', () => {
  const groomed = { groomedToday: true, canGroomToday: false };
  test('two reasons at once stay clear of the horse and rosettes on a low window', async ({
    page,
  }, info) => {
    await refuse(page);
    await openStall(page, { width: 1280, height: 590 }, {}, { care: groomed });
    await page.getByTestId('action-feed').click();
    await expect(page.getByRole('alert')).toContainText("couldn't be fed");
    await page.screenshot({ path: info.outputPath('refused.png') });
    const found = await measure(page);
    expect(found.notes.width).toBeGreaterThan(100);
    expect(found.overTheHorse).toEqual([]);
    expect(found.notesOverRosettes).toBe(false);
    expect(found.notes.bottom).toBeLessThanOrEqual(found.menuTop);
  });

  test('a refused Groom is brought above the menu on a phone', async ({ page }) => {
    await refuse(page);
    await openStall(page, { width: 375, height: 667 });
    await page.getByTestId('action-groom-horse').click();
    const alert = page.getByRole('alert');
    await expect(alert).toBeInViewport({ ratio: 1 });
    const { menuTop } = await measure(page);
    const bottom = await alert.evaluate((line) => line.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(menuTop);
  });

  test("a foal's activities stay on the screen when the phone is turned", async ({ page }) => {
    const activities = ['Leading', 'Tying', 'Hoof handling'].map((label) => ({ id: label, label }));
    const foal = { day: 4, band: { label: 'Socialization and Environment' }, activities };
    await openStall(page, { width: 375, height: 667 }, {}, { care: { foal } });
    await page.getByTestId('action-groom-horse').click();
    const list = page.getByTestId('groom-activity-picker');
    await expect(list).toBeInViewport({ ratio: 1 });

    await page.setViewportSize({ width: 667, height: 375 });
    const [left, right] = await list.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return [box.left, document.documentElement.clientWidth - box.right];
    });
    expect(Math.min(left, right)).toBeGreaterThanOrEqual(0);
    await list.getByRole('button', { name: 'Tying' }).click({ trial: true });
  });

  test('a #care link shows the whole of Groom with 32 px text', async ({ page }) => {
    await openStall(page, { width: 390, height: 844, text: 32 }, {}, {}, '#care');
    const groom = page.getByTestId('action-groom-horse');
    await expect(groom).toBeFocused();
    await expect(groom).toBeInViewport({ ratio: 1 });
    const { menuTop } = await measure(page);
    const bottom = await groom.evaluate((button) => button.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(menuTop);
  });
});

test.describe('the name on the plate', () => {
  const letterSize = (page: Page) =>
    page.locator('.stall-nameplate__name').evaluate((name) => getComputedStyle(name).fontSize);

  /** On how many lines each word of the name stands, then the whole name. */
  const lines = (page: Page, word = /\S+/g) =>
    page.locator('.stall-nameplate__name').evaluate((heading, pattern) => {
      const text = heading.firstChild!;
      const linesOf = (from: number, to: number) => {
        const range = document.createRange();
        range.setStart(text, from);
        range.setEnd(text, to);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      };
      const words = [...text.textContent!.matchAll(new RegExp(pattern, 'g'))];
      return {
        words: words.map((word) => linesOf(word.index, word.index + word[0].length)),
        name: linesOf(0, text.textContent!.length),
      };
    }, word.source);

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

    // Not at 1280x590, whose narrow plate gives this name three lines.
    if (!ordinaryText.includes(screen)) continue;
    test(`40 letters take two lines at most, at ${nameOf(screen)}`, async ({ page }) => {
      await openStall(page, screen, { name: 'Moonflower of the Quiet Silver River Bay' });
      const found = await lines(page);
      expect(found.words).toEqual([1, 1, 1, 1, 1, 1, 1]);
      expect(found.name).toBeLessThanOrEqual(2);
    });
  }

  test('a hyphenated name breaks only after its hyphens, on a low window', async ({ page }) => {
    await openStall(page, { width: 1280, height: 590 }, { name: 'Thunder- and- Lightning' });
    const spaced = await letterSize(page);
    await openStall(page, { width: 1280, height: 590 }, { name: 'Thunder-and-Lightning' });
    expect(await letterSize(page), 'as large as with spaces').toBe(spaced);
    expect((await lines(page, /[^-]+-?/g)).words).toEqual([1, 1, 1]);
  });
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

    const formIsClear = async () => {
      const { missing, plateTop, backBottom, overTheHorse } = await measure(page);
      expect(missing).toEqual([]);
      expect(overTheHorse).toEqual([]);
      expect(plateTop, 'the form is below the back link').toBeGreaterThanOrEqual(backBottom);
    };
    await formIsClear();

    // Really pressed, with nothing in the way: a new name clears the reason, Save
    // is refused by the server with a longer one, Cancel closes.
    await refuse(page);
    await page.getByLabel('Horse name').fill('Moonflower of the Quiet River Bay');
    await expect(page.locator('#horse-rename-error')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#horse-rename-error')).toContainText('was not accepted');
    await formIsClear();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Edit horse name' })).toBeFocused();
  });
}
