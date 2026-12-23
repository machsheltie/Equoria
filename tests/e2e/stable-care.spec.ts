/**
 * Tonight's Care and the Almanac in a real browser (Equoria-7ho8q.6.7): what only
 * layout can show. The care side between the top bar and the bottom menu with
 * nothing cut, also with a scroll bar's width gone and with large text; 44px
 * presses; and the sheet that holds the same on narrower screens.
 *
 * No page holds them before Equoria-7ho8q.6.9, so this opens the public sign-in
 * page and mounts the real ones beside it with careSideHarness.tsx.
 */
import { test, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({ storageState: { cookies: [], origins: [] } });

const day = 86_400_000;

/** The drawn stable: 21 unfed, 4 to groom, 5 to shoe and 2 for the vet. */
function drawnStable() {
  const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
  const dateAgo = (days: number) => gameCalendarDate(new Date(), -days).toISOString();
  const pictures = [
    ['Morgan', 'morgan/whitegrey'],
    ['Alter Real', 'alterReal/nonfadingblack'],
    ['Abaco Barb', 'abacoBarb/redchestnut'],
    ['Arabian', null],
    ['Abyssinian', 'abyssinian/dapplegrey'],
  ];
  let id = 0;
  const horse = (name: string, fields: Record<string, unknown> = {}) => {
    id += 1;
    const [breed, picture] = pictures[id % pictures.length];
    return {
      id,
      name,
      sex: 'Mare',
      ageYears: 7,
      breed: { id: 1, name: breed },
      imageUrl: picture && `/images/breeds/${picture}.webp`,
      displayedHealth: 'Good',
      vetHealth: 'Good',
      feedHealth: 'Good',
      lastFedDate: ago(0),
      lastGroomed: ago(0),
      lastShod: ago(5),
      lastVettedDate: dateAgo(0),
      ...fields,
    };
  };
  const horses = [
    horse('Lady Marigold', { lastFedDate: ago(3) }),
    horse('Banjo', { lastFedDate: ago(2), imageUrl: null, breed: { id: 9, name: 'Crossbred' } }),
    ...Array.from({ length: 19 }, (_, i) => horse(`Unfed ${i + 1}`, { lastFedDate: ago(1) })),
    horse("Nova's Echo", { lastGroomed: ago(4) }),
    ...Array.from({ length: 3 }, (_, i) => horse(`Rough ${i + 1}`, { lastGroomed: ago(3) })),
    horse('Juniper Jack', { lastShod: ago(9) }),
    ...Array.from({ length: 4 }, (_, i) => horse(`Barefoot ${i + 1}`, { lastShod: ago(7) })),
    horse('Midnight Sovereign', { lastVettedDate: dateAgo(9) }),
    horse('Tidewater', { lastVettedDate: dateAgo(8) }),
    horse('Ivory Lullaby', { inFoalSinceDate: ago(6) }),
    horse('Belle of the Barn', { inFoalSinceDate: ago(5) }),
    horse('Celestial Dream', { inFoalSinceDate: ago(4) }),
    ...Array.from({ length: 10 }, (_, i) => horse(`Well ${i + 1}`)),
  ];
  const shows = [
    {
      showId: 1,
      name: 'Moonlit Cup',
      discipline: 'Dressage',
      showType: 'ridden',
      runDate: new Date(Date.now() + 4 * day).toISOString(),
      horseCount: 3,
    },
  ];
  return { horses, shows };
}

type Stable = Partial<ReturnType<typeof drawnStable>> & { showsFailed?: boolean };

async function openCare(page: Page, screen: Screen, stable: Stable = drawnStable()) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto('/login');
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/careSideHarness.tsx').then((harness) =>
      harness.mountCareSide(${JSON.stringify(stable)}))`
  );
  await page.evaluate(() => document.querySelector('[data-harness]')!.classList.add('app-shell'));
  await expect(page.getByRole('heading', { level: 1, name: /Starlight Meadows/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await picturesDrawn(page);
}

async function openSheet(page: Page) {
  await page.getByRole('button', { name: /Open Tonight's Care/ }).click();
  await expect(page.getByRole('dialog', { name: "Tonight's Care" })).toBeVisible();
  await picturesDrawn(page);
}

const picturesDrawn = (page: Page) =>
  page.waitForFunction(() =>
    [...document.images].every((image) => {
      const { top, bottom } = image.getBoundingClientRect();
      return image.complete || bottom < 0 || top > innerHeight;
    })
  );

/** The longest words there can be: Bad health, 40 letters in a name, shows tonight. */
function wordyStable() {
  const { horses, shows } = drawnStable();
  const long = 'Bartholomew Featherstonehaugh the Third';
  const bad = horses.slice(0, 7).map((horse, i) => ({
    ...horse,
    name: `${long}${i}`,
    displayedHealth: 'Bad',
    vetHealth: 'Bad',
    lastVettedDate: gameCalendarDate(new Date(), -120 - i).toISOString(),
    inFoalSinceDate: new Date(Date.now() - 6 * day).toISOString(),
  }));
  const tonight = { runDate: new Date().toISOString(), name: `The ${long} Memorial Cup` };
  return { horses: [...bad, ...horses.slice(7)], shows: shows.map((s) => ({ ...s, ...tonight })) };
}

/** Parts of the care side or sheet whose words are cut or that hang past its edges. */
const cutOff = (page: Page, holder: string) =>
  page.evaluate((query) => {
    const board = document.querySelector<HTMLElement>(query)!;
    const { left, right } = board.getBoundingClientRect();
    return [...board.querySelectorAll<HTMLElement>('*')]
      .filter((part) => !part.closest('.care-side__spoken, .stable-arch, svg'))
      .filter((part) => {
        const box = part.getBoundingClientRect();
        const spills = part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0;
        return box.left < left - 1 || box.right > right + 1 || spills;
      })
      .map((part) => part.className || part.textContent);
  }, holder);

/** Presses smaller than 44px tall, or that another press lies over. */
const smallPresses = (page: Page, holder: string) =>
  page.evaluate(async (query) => {
    const presses = [...document.querySelectorAll<HTMLElement>(`${query} :is(a, button)`)];
    const wrong: (string | null)[] = [];
    for (const press of presses) {
      press.scrollIntoView({ block: 'center' });
      const box = press.getBoundingClientRect();
      const middle = box.top + box.height / 2;
      const reaches = [-21, 21].every((by) => {
        const hit = document.elementFromPoint(box.left + box.width / 2, middle + by);
        return hit !== null && press.contains(hit);
      });
      if (!reaches || box.width < 43.5) wrong.push(press.textContent);
    }
    return wrong;
  }, holder);

const wide: Screen[] = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1200, height: 800 },
  { width: 1440, height: 900, text: 32 },
];

for (const screen of wide) {
  test(`the care side stands whole between the bars at ${screenName(screen)}`, async ({
    page,
  }, info) => {
    await openCare(page, screen);
    await page.screenshot({ path: info.outputPath('care.png') });
    const room = await page.evaluate(() => {
      const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
      const side = box('.care-side');
      return {
        side: [side.top, side.bottom, side.left, side.right],
        topBar: box('[data-harness] > div').bottom,
        menu: box('[data-harness] nav[aria-label="Primary navigation"]').top,
        horses: box('main').right,
        slides: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(room.side[0]).toBeCloseTo(room.topBar, 0);
    expect(room.side[1]).toBeLessThanOrEqual(room.menu + 1);
    expect(room.side[2]).toBeGreaterThanOrEqual(room.horses - 1);
    expect(room.side[3]).toBeCloseTo(screen.width, 0);
    expect(room.slides).toBeLessThanOrEqual(0);
    expect(await cutOff(page, '.care-side')).toEqual([]);
    expect(await smallPresses(page, '.care-side')).toEqual([]);
  });
}

// The scroll bars a Windows browser draws take 17px; this browser hides them.
test('nothing is cut when a scroll bar takes its width', async ({ page }) => {
  await openCare(page, { width: 1280, height: 720 });
  await page.addStyleTag({ content: '.care-side { padding-right: calc(1.25rem + 17px); }' });
  expect(await cutOff(page, '.care-side')).toEqual([]);
  const counts = await page.evaluate(
    () =>
      new Set(
        [...document.querySelectorAll('.care-counts__box')].map((box) =>
          Math.round(box.getBoundingClientRect().top)
        )
      ).size
  );
  expect(counts, 'the four counts stand in one row').toBe(1);
});

test('six horses and the whole Almanac fit at 1440 by 900', async ({ page }) => {
  await openCare(page, { width: 1440, height: 900 });
  await expect(page.locator('.care-row')).toHaveCount(6);
  await expect(page.locator('.almanac__line')).toHaveCount(5);
  // The drawn long name keeps to its one line.
  const name = await page.getByText('Midnight Sovereign', { exact: true }).last().boundingBox();
  expect(name!.height).toBeLessThan(24);
  const over = await page
    .locator('.care-side')
    .evaluate((side) => side.scrollHeight - side.clientHeight);
  expect(over).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 700 });
  await expect(page.locator('.care-row')).toHaveCount(4);
});

test('every horse stands in its small arch, whichever way it looks', async ({ page }) => {
  await openCare(page, { width: 1440, height: 1080 });
  const arches = await page.evaluate(() =>
    [...document.querySelectorAll('.care-row__arch')].map((arch) => {
      const { width, height } = arch.getBoundingClientRect();
      const night = arch.querySelector('.stable-arch__night')!;
      night.scrollLeft = 50;
      return [Math.round(width), Math.round(height), night.scrollLeft];
    })
  );
  for (const arch of arches) expect(arch).toEqual([42, 44, 0]);
});

for (const screen of [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 390, height: 844, text: 32 },
] as Screen[]) {
  test(`the care sheet holds it all at ${screenName(screen)}`, async ({ page }, info) => {
    await openCare(page, screen);
    await expect(page.locator('.care-side')).toHaveCount(0);
    await openSheet(page);
    await page.screenshot({ path: info.outputPath('sheet.png') });
    const box = (await page.locator('.care-sheet').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeCloseTo(screen.height, 0);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    expect(await cutOff(page, '.care-sheet')).toEqual([]);
    expect(await smallPresses(page, '.care-sheet')).toEqual([]);
    await page.locator('.almanac__line').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.almanac__line').last()).toBeInViewport({ ratio: 1 });
  });
}

test('Escape, Back and Close each close the sheet and give focus back', async ({ page }) => {
  await openCare(page, { width: 390, height: 844 });
  const pill = page.getByRole('button', { name: /Open Tonight's Care/ });
  const address = page.url();
  const ways = [
    () => page.keyboard.press('Escape'),
    () => page.goBack(),
    () => page.getByRole('button', { name: 'Close', exact: true }).click(),
  ];
  for (const close of ways) {
    await openSheet(page);
    await expect(page.getByRole('heading', { name: "Tonight's Care" })).toBeFocused();
    await close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(pill).toBeFocused();
    expect(page.url()).toBe(address);
  }
});

test('"See all" in the sheet closes it and turns on Needs Care', async ({ page }) => {
  await openCare(page, { width: 390, height: 844 });
  await openSheet(page);
  await page.getByRole('button', { name: 'See all 32 horses that need care' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('horse-card')).toHaveCount(32);
  await expect(page.getByRole('button', { name: 'Needs Care' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('it stands beside the grid only: "See all" keeps it, Refine covers it, the list has no room', async ({
  page,
}) => {
  await openCare(page, { width: 1440, height: 900 });
  const side = page.getByRole('complementary', { name: "Tonight's Care" });
  await side.getByRole('button', { name: 'See all 32 horses that need care' }).click();
  await expect(page.getByTestId('horse-card')).toHaveCount(32);
  await expect(side).toBeVisible();

  await page.getByRole('button', { name: /^Refine/ }).click();
  const covered = await side.evaluate((care) => {
    const { left, top, width, height } = care.getBoundingClientRect();
    const spots = [0.1, 0.5, 0.95].map((by) =>
      document.elementFromPoint(left + width / 2, top + height * by)
    );
    return spots.every((spot) => spot?.closest('.refine-board'));
  });
  expect(covered).toBe(true);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'List view' }).click();
  await expect(side).toHaveCount(0);
});

test('the sheet leaves when the screen is wide enough for the care side', async ({ page }) => {
  await openCare(page, { width: 1024, height: 768 });
  await openSheet(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: "Tonight's Care" })).toBeVisible();
});

for (const [name, stable] of [
  ['still loading', {}],
  ['shows not read', { horses: drawnStable().horses, showsFailed: true }],
  ['the longest words', wordyStable()],
  ['everyone cared for', { horses: drawnStable().horses.slice(-10), shows: [] }],
] as [string, Stable][]) {
  test(`nothing is cut: ${name}`, async ({ page }, info) => {
    await openCare(page, { width: 1440, height: 900 }, stable);
    await page.screenshot({ path: info.outputPath('state.png') });
    expect(await cutOff(page, '.care-side')).toEqual([]);
    expect(await smallPresses(page, '.care-side')).toEqual([]);
  });
}
