/**
 * The stable page put together, in the real game in a real browser
 * (Equoria-7ho8q.6.13): what only layout, real focus and real history can show. What
 * it says is in StablePage.test.tsx beside it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import { screenName } from './helpers/rosterPage';
import { answersOf, stablePageApp, type StableAnswers } from './helpers/stablePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const day = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * day).toISOString();

const makeHorses = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Horse ${index + 1}`,
    sex: index % 2 ? 'Mare' : 'Stallion',
    ageYears: 6,
    breed: { id: 1, name: 'Morgan' },
    imageUrl: '/images/breeds/morgan/whitegrey.webp',
    phenotype: { colorName: 'White Grey' },
    displayedHealth: 'Good',
    vetHealth: 'Good',
    feedHealth: 'Good',
    lastFedDate: daysAgo(index % 3 ? 0 : 2),
    lastGroomed: daysAgo(0),
    lastShod: daysAgo(0),
    lastVettedDate: gameCalendarDate(new Date()),
    breedingState: index % 4 === 0 ? 'requestWaiting' : 'breedable',
  }));

const horses = makeHorses(60);
const housed = horses.map(({ id, name }) => ({ id, name, customBarnId: id <= 9 ? 20 : null }));
const barns = {
  slots: 3,
  horses: housed,
  barns: [
    { id: 20, name: 'Show String', isActive: false, horses: housed.slice(0, 9) },
    { id: 21, name: 'Young Hopefuls', isActive: false, horses: [] },
  ],
};
const stable: StableAnswers = { horses, barns };

const cards = (page: Page) => page.locator('.stable-card');
const card = (page: Page, name: string) => page.locator('.stable-card', { hasText: name }).first();
const viewButton = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function open(
  page: Page,
  size: { width: number; height: number },
  answers = answersOf(stable),
  address = '/'
) {
  await page.setViewportSize(size);
  await stablePageApp(page, answers);
  await page.goto(address);
  await expect(cards(page).first().or(page.getByRole('table'))).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** How far the page can be slid sideways: 0 when everything fits. */
const slidesBy = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });

/** As a player sets it in the browser. */
async function doubleTextSize(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
}

/** Longer than the page holds back the second half of a double click. */
const secondClickIsOver = (page: Page) => page.waitForTimeout(450);

test("opening Tonight's Care again, a second press never follows the link that comes under the pointer", async ({
  page,
}) => {
  await open(page, { width: 1440, height: 900 });
  const fold = (word: string) => viewButton(page, `${word} Tonight's Care and the Almanac`);
  const link = page.locator('.care-side .care-row__link').first();
  const box = (await link.boundingBox({ timeout: 10_000 }))!;
  const place = { x: box.x + box.width - 6, y: box.y + box.height / 2 };
  const pressAt = async (clickCount: number) => {
    await page.mouse.down({ clickCount });
    await page.mouse.up({ clickCount });
  };
  // A slow double click, as Windows still counts one; then two presses of their own.
  for (const [pause, count] of [
    [440, 2],
    [550, 1],
  ]) {
    await fold('Hide').click();
    await expect(fold('Show')).toBeVisible();
    await secondClickIsOver(page);
    await page.mouse.move(place.x, place.y);
    await pressAt(1);
    await expect(fold('Hide')).toBeVisible();
    await page.waitForTimeout(pause);
    // The link is what lies there: without it this would prove nothing.
    expect(
      await page.evaluate(
        ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.care-row__link'),
        place
      )
    ).toBe(true);
    await pressAt(count);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL('/');
    await expect(fold('Hide')).toBeVisible();
  }
  await page.waitForTimeout(1000);
  await link.click();
  await expect(page).not.toHaveURL('/');
});

test.describe('at every size', () => {
  for (const screen of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 1366, height: 650 },
    { width: 1280, height: 720 },
    { width: 1200, height: 800 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`nothing slides sideways, and all of the horses are there, at ${screenName(screen)}`, async ({
      page,
    }) => {
      await open(page, screen);
      await expect(cards(page)).toHaveCount(60);
      expect(await slidesBy(page), 'cards').toBe(0);
      const hasSide = await page.locator('.care-side').count();
      expect(hasSide).toBe(screen.width >= 1200 ? 1 : 0);
      if (hasSide) {
        const side = (await page.locator('.care-side').boundingBox())!;
        const last = (await page.locator('.stable-panel').boundingBox())!;
        expect(last.x + last.width).toBeLessThanOrEqual(side.x + 1);
      }

      const pill = page.locator('.stable-card__pill', { hasText: 'Request Waiting' }).first();
      const wide = await pill.evaluate((element) => [
        element.getBoundingClientRect().width,
        element
          .closest('.stable-card')!
          .querySelector('.stable-card__arch')!
          .getBoundingClientRect().width,
      ]);
      expect(wide[0], 'the pill and its arch').toBeLessThanOrEqual(wide[1]);

      await viewButton(page, 'List view').click();
      await expect(page.getByRole('table')).toBeVisible();
      expect(await slidesBy(page), 'list').toBe(0);
      await expect(page.locator('.stable-scene')).toHaveCount(0);
      await secondClickIsOver(page);
      await page.getByRole('button', { name: 'Refine' }).click();
      await expect(page.getByRole('heading', { name: 'Refine' })).toBeVisible();
      expect(await slidesBy(page), 'Refine').toBe(0);
    });
  }
});

for (const screen of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`nothing slides sideways at twice the text size, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await doubleTextSize(page);
    await open(page, screen);
    expect(await slidesBy(page)).toBe(0);
  });
}

for (const [screen, text] of [
  [{ width: 1440, height: 900 }, 'usual'],
  [{ width: 390, height: 844 }, 'usual'],
  [{ width: 320, height: 640 }, 'usual'],
  [{ width: 390, height: 844 }, 'double'],
  [{ width: 320, height: 640 }, 'double'],
] as const) {
  test(`Dismiss covers nothing of the first day's card, at ${screenName(screen)}, ${text} text size`, async ({
    page,
  }) => {
    if (text === 'double') await doubleTextSize(page);
    await page.addInitScript(() => sessionStorage.setItem('equoria-day1', '1'));
    await open(page, screen);
    const dismiss = page.getByRole('button', { name: 'Dismiss' });
    await dismiss.scrollIntoViewIfNeeded();
    const covered = await dismiss.evaluate((button) => {
      const pill = button.getBoundingClientRect();
      return [...button.closest('.first-visit__card')!.querySelectorAll('h2, b, li span')]
        .filter((part) => {
          const words = document.createRange();
          words.selectNodeContents(part);
          return [...words.getClientRects()].some(
            (line) =>
              line.left < pill.right &&
              line.right > pill.left &&
              line.top < pill.bottom &&
              line.bottom > pill.top
          );
        })
        .map((part) => part.textContent);
    });
    expect(covered).toEqual([]);
    expect(await slidesBy(page), 'sideways').toBe(0);
  });
}

// The scroll bar takes 15 px that a phone does not lose: 335 is a phone 320 px wide.
for (const width of [335, 360, 375]) {
  test(`every word of the menu is whole on a phone ${width} px wide`, async ({ page }) => {
    await open(page, { width, height: 667 });
    const cut = await page.locator('.equoria-realm-btn__label').evaluateAll((labels) =>
      labels.map((label) => ({
        word: label.textContent,
        isCut: label.scrollWidth > label.clientWidth,
      }))
    );
    expect(cut.map(({ word }) => word)).toContain('Community');
    expect(cut.filter(({ isCut }) => isCut)).toEqual([]);
  });
}

test("a new player's welcome fits a small phone at twice the text size", async ({ page }) => {
  await doubleTextSize(page);
  const answers = answersOf({ ...stable, user: { completedOnboarding: false } });
  await open(page, { width: 320, height: 640 }, answers);
  await expect(page.getByRole('heading', { name: 'Your Adventure Begins' })).toBeVisible();
  expect(await slidesBy(page)).toBe(0);
});

test.describe('a double click on the view switch', () => {
  for (const screen of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test(`only turns the view, at ${screenName(screen)}`, async ({ page }) => {
      await open(page, screen);
      for (const [to, shown] of [
        ['List view', page.getByRole('table')],
        ['Grid view', cards(page).first()],
      ] as const) {
        const box = (await viewButton(page, to).boundingBox())!;
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await expect(shown).toBeVisible();
        await secondClickIsOver(page);
        expect(new URL(page.url()).pathname).toBe('/');
        await expect(page.getByRole('button', { name: 'Refine' })).toHaveAttribute(
          'aria-expanded',
          'false'
        );
        await expect(page.getByRole('heading', { name: 'Refine' })).toHaveCount(0);
        await expect(shown).toBeVisible();
      }
    });
  }
});

/**
 * Which of these places on screen hold no drawing: an even blue, with hardly a step
 * between one pixel and the next. Elements can be there and still not be painted, so
 * this reads the screen.
 */
async function evenPlaces(page: Page, places: number[][]): Promise<number[]> {
  const screen = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ([png, boxes]) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${png}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      const pen = canvas.getContext('2d')!;
      pen.drawImage(picture, 0, 0);
      const isEven = ([left, top, width, height]: number[]) => {
        const { data } = pen.getImageData(left, top, width, height);
        for (let at = 4; at < data.length; at += 4) {
          if ((at / 4) % width === 0) continue;
          const step = [0, 1, 2].reduce(
            (sum, color) => sum + Math.abs(data[at + color] - data[at + color - 4]),
            0
          );
          if (step >= 14) return false;
        }
        return true;
      };
      return boxes.flatMap((box, index) => (isEven(box) ? [index] : []));
    },
    [screen, places] as const
  );
}

/** How many of the list's arches on screen are drawn without their horse. */
async function emptyArches(page: Page): Promise<number> {
  const arches = await page.locator('.roster-ledger__night').evaluateAll((all) => {
    const list = document.querySelector('.roster-ledger__scroll')!.getBoundingClientRect();
    return all
      .map((arch) => arch.getBoundingClientRect())
      .filter(({ bottom }) => bottom < list.bottom)
      .map(({ x, y, width, height }) => [x + 5, y + 8, width - 10, height - 12].map(Math.round));
  });
  expect(arches.length).toBeGreaterThan(10);
  return (await evenPlaces(page, arches)).length;
}

/** The parts of the page that are on screen by their place, and not drawn there. */
async function undrawnParts(page: Page): Promise<string[]> {
  const parts = [
    '.equoria-top-hud',
    '.stable-card',
    '.care-side',
    'nav[aria-label="Primary navigation"]',
  ];
  const places = await page.evaluate(
    (queries) =>
      queries.map((query) => {
        const box = document.querySelector(query)!.getBoundingClientRect();
        const [left, top] = [box.left, box.top].map((edge) => Math.ceil(Math.max(0, edge)));
        const right = Math.floor(Math.min(document.documentElement.clientWidth, box.right));
        return [left, top, right - left, Math.floor(Math.min(innerHeight, box.bottom)) - top];
      }),
    parts
  );
  return (await evenPlaces(page, places)).map((index) => parts[index]);
}

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  // Equoria-ta49k: Chrome left the whole page undrawn, with every element in its place.
  test(`Show and Hide on Tonight's Care leave the whole page drawn, at ${screenName(screen)}`, async ({
    page,
  }) => {
    // The horse's picture comes with the answer, as one the browser has kept: one that
    // is still to load has the page drawn again when it comes, and hides the fault.
    const picture = readFileSync(
      new URL('../../frontend/public/images/breeds/morgan/whitegrey.webp', import.meta.url)
    ).toString('base64');
    const [horse] = makeHorses(1);
    const kept = { ...horse, imageUrl: `data:image/webp;base64,${picture}` };
    await open(page, screen, answersOf({ horses: [kept] }));
    expect(await undrawnParts(page), 'at first').toEqual([]);
    for (const [press, then] of [
      ['Hide', 'Show'],
      ['Show', 'Hide'],
      ['Hide', 'Show'],
      ['Show', 'Hide'],
    ]) {
      await viewButton(page, `${press} Tonight's Care and the Almanac`).click();
      await expect(viewButton(page, `${then} Tonight's Care and the Almanac`)).toBeVisible();
      expect(await undrawnParts(page), `after ${press}`).toEqual([]);
      await secondClickIsOver(page);
    }
  });
}

/** The horses, each with another picture, as in a real stable: one shared by all is painted at once. */
function withCoats() {
  const coats = readdirSync(
    new URL('../../frontend/public/images/breeds/morgan', import.meta.url)
  ).filter((name) => name.endsWith('.webp'));
  return horses.map((horse, index) => ({
    ...horse,
    imageUrl: `/images/breeds/morgan/${coats[index % coats.length]}`,
  }));
}

test('every horse in sight in the list has its picture painted', async ({ page }) => {
  await open(
    page,
    { width: 1920, height: 1080 },
    answersOf({ ...stable, horses: withCoats() }),
    '/?mode=ledger'
  );
  await expect
    .poll(() =>
      page
        .locator('.roster-ledger__night img')
        .first()
        .evaluate((image) => (image as HTMLImageElement).complete)
    )
    .toBe(true);
  await page.waitForTimeout(3000);
  expect(await emptyArches(page)).toBe(0);
});

/**
 * The pictures in sight that are loaded and still not painted: the screen is the same
 * there with the picture as without it. An arch has stars of its own, so an even blue
 * is no sign here.
 */
async function unpainted(page: Page): Promise<string[]> {
  const pictures = await page.locator('.stable-scene img, .stable-arch__horse').evaluateAll((all) =>
    all.flatMap((image) => {
      const frame = image.closest('.stable-arch, .stable-scene')!;
      const { x, y, width, height } = frame.getBoundingClientRect();
      const menu = document.querySelector('.equoria-bottom-ribbon')!.getBoundingClientRect().top;
      const name = image.closest('.care-row, .stable-card')?.textContent?.slice(0, 20) ?? 'scene';
      if (y < 0 || y + height > menu || !(image as HTMLImageElement).naturalWidth) return [];
      return [{ name, box: [x, y, width, height].map(Math.round) }];
    })
  );
  expect(pictures.length).toBeGreaterThan(10);
  const shoot = async () => (await page.screenshot()).toString('base64');
  const withThem = await shoot();
  const hidden = await page.addStyleTag({
    content: '.stable-scene img, .stable-arch__horse { visibility: hidden !important; }',
  });
  const withoutThem = await shoot();
  await hidden.evaluate((style) => (style as HTMLElement).remove());
  return page.evaluate(
    async ([one, other, all]) => {
      const pixels = await Promise.all(
        [one, other].map(async (png) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${png}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          const pen = canvas.getContext('2d')!;
          pen.drawImage(picture, 0, 0);
          return pen;
        })
      );
      return all
        .filter(({ box: [x, y, width, height] }) => {
          const [seen, bare] = pixels.map((pen) => pen.getImageData(x, y, width, height).data);
          let changed = 0;
          for (let at = 0; at < seen.length; at += 4) {
            if (Math.abs(seen[at] - bare[at]) + Math.abs(seen[at + 2] - bare[at + 2]) > 6) {
              changed += 1;
            }
          }
          return changed < (width * height) / 50;
        })
        .map(({ name }) => name);
    },
    [withThem, withoutThem, pictures] as const
  );
}

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`every horse in sight on the cards and in Tonight's Care is painted, at ${screenName(screen)}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const missing: string[] = [];
    // The hungry ones have their cards far down the page: only such a horse stayed empty in
    // Tonight's Care, and in about half of the loads.
    const farDown = withCoats().map((horse, index) => ({
      ...horse,
      lastFedDate: daysAgo(index >= 50 ? 2 : 0),
    }));
    for (let load = 1; load <= 8; load += 1) {
      await open(page, screen, answersOf({ ...stable, horses: farDown }));
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      missing.push(...(await unpainted(page)).map((name) => `load ${load}: ${name}`));
    }
    expect(missing).toEqual([]);
  });
}

test.describe('back from a horse', () => {
  const hasRing = (page: Page) => page.evaluate(() => !!document.querySelector(':focus-visible'));
  const focused = (page: Page) =>
    page.evaluate(() => document.activeElement?.getAttribute('href') ?? null);

  for (const view of ['cards', 'list'] as const) {
    const horse = (page: Page) => page.locator('.stable-panel a[href="/horses/47"]');
    const address = view === 'list' ? '/?mode=ledger' : '/';

    test(`${view}: it is in the same place and has focus, with no ring for a mouse`, async ({
      page,
    }) => {
      await open(page, { width: 1440, height: 900 }, answersOf(stable), address);
      await horse(page).scrollIntoViewIfNeeded();
      const before = (await horse(page).boundingBox())!;
      await horse(page).click();
      await expect(page).toHaveURL(/\/horses\/47$/);
      await page.goBack();
      await expect(horse(page)).toBeFocused();
      const after = (await horse(page).boundingBox())!;
      expect(Math.abs(after.y - before.y)).toBeLessThan(3);
      expect(await hasRing(page)).toBe(false);
    });

    test(`${view}: a keyboard's ring is there again`, async ({ page }) => {
      await open(page, { width: 1440, height: 900 }, answersOf(stable), address);
      await horse(page).focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/horses\/47$/);
      await page.keyboard.press('Alt+ArrowLeft');
      if (/horses/.test(page.url())) await page.goBack();
      await expect(horse(page)).toBeFocused();
      expect(await hasRing(page)).toBe(true);
      expect(await focused(page)).toBe('/horses/47');
    });
  }
});

test.describe('with 108 horses, far down the page', () => {
  const many = answersOf({ ...stable, horses: makeHorses(108) });
  const horse = (page: Page) => page.locator('.stable-panel a[href="/horses/49"]');
  const topOf = (page: Page) =>
    horse(page).evaluate((link) => Math.round(link.getBoundingClientRect().top));

  /** Scrolled so that horse 49 stands just under the pinned tabs. */
  async function openAtHorse(page: Page, answers: typeof many) {
    await open(page, { width: 1440, height: 900 }, answers);
    await expect(
      page.getByRole('heading', { name: 'Your Barns' }).or(failedBarns(page))
    ).toBeVisible();
    // A card has its own height once it has been on screen: go there as a player does.
    for (let left = 40; left > 0 && (await topOf(page)) > 300; left -= 1) {
      await page.mouse.move(600, 600);
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(50);
    }
    await page.evaluate((by) => scrollBy(0, by), (await topOf(page)) - 180);
    await page.waitForTimeout(400);
    expect(await topOf(page)).toBeGreaterThan(150);
    expect(await topOf(page)).toBeLessThan(210);
    return topOf(page);
  }
  const failedBarns = (page: Page) => page.getByText('Your barns could not be loaded.');

  for (const [when, horsesMs, barnsMs] of [
    ['long after the horses', 0, 1500],
    ['just after the horses', 0, 400],
    ['before the horses', 600, 0],
  ] as const) {
    test(`a refresh keeps the place when the barns answer ${when}`, async ({ page }) => {
      const answers = { ...many };
      const before = await openAtHorse(page, answers);
      for (const [path, ms] of [
        ['/horses', horsesMs],
        ['/custom-barns', barnsMs],
      ] as const) {
        answers[path] = async (route) => {
          await new Promise((resolve) => setTimeout(resolve, ms));
          return many[path](route);
        };
      }
      await page.reload();
      await expect(horse(page)).toBeVisible();
      await page.waitForTimeout(800);
      expect(Math.abs((await topOf(page)) - before), 'moved by').toBeLessThan(3);

      // The same after a refresh on the horse's own page.
      await horse(page).click();
      await expect(page).toHaveURL(/\/horses\/49$/);
      await page.reload();
      await page.goBack();
      await expect(horse(page)).toBeFocused();
      await page.waitForTimeout(400);
      expect(Math.abs((await topOf(page)) - before), 'moved by, after a horse').toBeLessThan(3);
    });
  }

  for (const [way, again] of [
    ['Try Again', (page: Page) => page.getByRole('button', { name: 'Try Again' }).press('Enter')],
    [
      'coming back to the tab',
      (page: Page) =>
        page.evaluate(() =>
          document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
        ),
    ],
  ] as const) {
    test(`barns that failed take no horse away on a new try: ${way}`, async ({ page }) => {
      const answers = { ...many };
      let asked = 0;
      // A refusal, which the game does not ask for again by itself.
      answers['/custom-barns'] = async (route) => {
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 400));
        return route.fulfill({ status: 404, json: { success: false, message: 'No' } });
      };
      await openAtHorse(page, answers);
      if (way === 'Try Again') {
        await page.getByRole('button', { name: 'Try Again' }).focus();
        await page.waitForTimeout(200);
      }
      const askedBefore = asked;
      await page.evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { seenPlaces: seen });
        const look = () => {
          const at = `${document.querySelectorAll('.stable-card').length} cards at ${Math.round(scrollY)}`;
          if (seen.at(-1) !== at) seen.push(at);
          requestAnimationFrame(look);
        };
        look();
      });
      await again(page);
      await expect.poll(() => asked).toBeGreaterThan(askedBefore);
      await page.waitForTimeout(1200);
      const seen = await page.evaluate(
        () => (window as unknown as { seenPlaces: string[] }).seenPlaces
      );
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatch(/^108 cards/);
    });
  }
});

test.describe("Tonight's Care", () => {
  test('is one key away from the start of the page', async ({ page }) => {
    await open(page, { width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Skip to main content' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: "Skip to Tonight's Care" });
    await expect(skip).toBeFocused();
    // Drawn while it has focus, and not under the top bar.
    const hit = await skip.evaluate((link) => {
      const { left, top, width, height } = link.getBoundingClientRect();
      return link.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
    expect(hit).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: "Tonight's Care" })).toBeFocused();
    expect(new URL(page.url()).hash, 'the address stays as it was').toBe('#main-content');
  });

  test('Back closes the sheet in place, and takes away its See all arrival', async ({ page }) => {
    await open(page, { width: 390, height: 844 });
    const before = page.url();
    const fed = page.getByRole('button', { name: /Fed/ }).first();
    const sheet = page.getByRole('dialog', { name: "Tonight's Care" });
    const openSheet = async () => {
      await fed.focus();
      await page.keyboard.press('Enter');
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('heading', { name: "Tonight's Care" })).toBeFocused();
      // The dialog puts its extra same-address entry into history on the next tick.
      await page.waitForFunction(() => Boolean(window.history.state?.equoriaDialogEntry));
    };

    await openSheet();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(before);
    await expect(fed).toBeFocused();
    await expect(cards(page)).toHaveCount(60);

    await openSheet();
    await sheet.getByRole('button', { name: /^See all 20/ }).click();
    await expect(sheet).toHaveCount(0);
    await expect(cards(page)).toHaveCount(20);
    await expect(page).toHaveURL(/health=needsCare/);
    await page.waitForTimeout(400);
    await expect(cards(page), 'the closing sheet takes nothing back').toHaveCount(20);

    await page.goBack();
    await expect(page).toHaveURL(before);
    await expect(sheet).toHaveCount(0);
    await expect(cards(page)).toHaveCount(60);
  });
});

test('no horse moves once it is drawn, however late the barns are', async ({ page }) => {
  const answers = answersOf(stable);
  const usual = answers['/custom-barns'];
  answers['/custom-barns'] = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return usual(route);
  };
  await page.addInitScript(() => {
    const tops: number[] = [];
    Object.assign(window, { cardTops: tops });
    const look = () => {
      const first = document.querySelector('.stable-card');
      if (first) tops.push(Math.round(first.getBoundingClientRect().top));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await open(page, { width: 1440, height: 900 }, answers);
  await expect(page.getByRole('heading', { name: 'Your Barns' })).toBeVisible();
  await page.waitForTimeout(500);
  const tops = await page.evaluate(() => (window as unknown as { cardTops: number[] }).cardTops);
  expect(new Set(tops).size, [...new Set(tops)].join(' ')).toBe(1);
});

for (const [way, leave, address] of [
  ['a horse card', (page: Page) => card(page, 'Horse 3').click(), /\/horses\/3$/],
  [
    'the bottom menu',
    async (page: Page) => {
      await page.getByRole('button', { name: 'World', exact: true }).click();
      await page.locator('a[href="/vet"]').first().click();
    },
    /\/vet$/,
  ],
] as const) {
  test(`leaving by ${way} while a barn is being removed is final`, async ({ page }) => {
    const answers = answersOf(stable);
    let release = () => {};
    const until = new Promise<void>((resolve) => (release = resolve));
    let isRemoved = false;
    answers['DELETE /custom-barns/20'] = async (route) => {
      await until;
      isRemoved = true;
      answers['/custom-barns'] = (asked) =>
        asked.fulfill({
          json: { success: true, data: { ...barns, barns: barns.barns.slice(1) } },
        });
      return route.fulfill({ json: { success: true, data: { deleted: true } } });
    };
    await open(page, { width: 1440, height: 900 }, answers, '/?barn=20');
    await expect(cards(page)).toHaveCount(9);
    await page.getByRole('button', { name: 'Edit Barn' }).click();
    await page.getByRole('button', { name: 'Remove Barn' }).click();
    await leave(page);
    await expect(page).toHaveURL(address);
    release();
    await expect.poll(() => isRemoved).toBe(true);
    await page.waitForTimeout(400);
    await expect(page).toHaveURL(address);
    await page.goBack();
    await expect(cards(page)).toHaveCount(60);
    await expect(page.getByRole('tab', { name: 'All', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByRole('button', { name: /^Show String/ })).toHaveCount(0);
  });
}

/* ─── Tonight's Care folded away, and Stacey's painting (Equoria-7ho8q.6.14) ─── */

for (const screen of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1200, height: 800 },
]) {
  test(`folded away, Tonight's Care gives its room to the horses, also after a reload, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await open(page, screen);
    const across = () =>
      cards(page).evaluateAll((all) => {
        const top = all[0].getBoundingClientRect().top;
        return all.filter((one) => Math.abs(one.getBoundingClientRect().top - top) < 2).length;
      });
    const side = page.getByRole('complementary', { name: "Tonight's Care" });
    const gap = async () => {
      const [strip, last] = await Promise.all([
        side.boundingBox(),
        page.locator('.stable-cards').boundingBox(),
      ]);
      return strip!.x - (last!.x + last!.width);
    };
    const before = await across();
    await page.getByRole('button', { name: /^Hide Tonight's Care/ }).click();
    const show = page.getByRole('button', { name: /^Show Tonight's Care/ });
    await expect(show).toBeFocused();
    expect(await across()).toBeGreaterThan(before);
    expect(Math.abs(await gap())).toBeLessThan(1);
    expect(await slidesBy(page)).toBe(0);
    // Its three parts stand apart, whole, on the strip.
    const faults = await side.evaluate((strip) => {
      const own = strip.getBoundingClientRect();
      const parts = ['.care-side__fold', '.care-side__left', '.care-title'].map((query) =>
        strip.querySelector(query)!.getBoundingClientRect()
      );
      return [
        ...parts.filter(({ left, right }) => left < own.left || right > own.right),
        ...parts.slice(1).filter(({ top }, index) => top < parts[index].bottom),
        ...parts.filter(({ bottom }) => bottom > own.bottom + 1),
      ].length;
    });
    expect(faults).toBe(0);

    await page.reload();
    await expect(show).toBeVisible();
    await expect(cards(page).first()).toBeVisible();
    expect(await across()).toBeGreaterThan(before);
    // Pressed anywhere on the strip, and one press is enough.
    const strip = (await side.boundingBox())!;
    await page.mouse.click(strip.x + strip.width / 2, strip.y + strip.height * 0.8);
    await expect(page.getByRole('heading', { name: 'The Almanac' })).toBeVisible();
    expect(await across()).toBe(before);
  });
}

for (const [what, screen, isTouch] of [
  ['a computer', { width: 1440, height: 900 }, false],
  ['a tablet', { width: 820, height: 1180 }, true],
  ['a phone', { width: 390, height: 844 }, true],
] as const) {
  test.describe(`on ${what}`, () => {
    test.use({ hasTouch: isTouch, isMobile: isTouch });
    test('the stable painting lies behind the whole page and stays put', async ({ page }) => {
      const painting = page.waitForResponse((answer) => answer.url().endsWith('/bg-stable.webp'));
      await open(page, screen);
      expect((await painting).ok()).toBe(true);
      const seen = () =>
        page.evaluate(() => {
          const layer = document.querySelector('[data-testid="page-background"]')!;
          const { left, top, right, bottom } = layer.getBoundingClientRect();
          return {
            covers:
              left <= 0 &&
              top <= 0 &&
              right >= document.documentElement.clientWidth &&
              bottom >= innerHeight,
            picture: getComputedStyle(layer).backgroundImage.includes('/images/bg-stable.webp'),
            // Nothing between it and the horses is painted over all of it.
            hidden: ['.app-shell', '.full-width-page', '.stable-page', '.stable-panel']
              .map((query) => getComputedStyle(document.querySelector(query)!))
              .filter(
                (own) =>
                  own.backgroundImage !== 'none' || own.backgroundColor !== 'rgba(0, 0, 0, 0)'
              ).length,
          };
        });
      const whole = { covers: true, picture: true, hidden: 0 };
      expect(await seen()).toEqual(whole);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      expect(await seen()).toEqual(whole);
    });
  });
}

test('on a phone no edge shows from the foot of the barn scene to the end of the pinned row', async ({
  page,
}) => {
  await open(page, { width: 390, height: 844 });
  const [scene, bar] = await Promise.all([
    page.locator('.stable-scene__band').boundingBox(),
    page.locator('.stable-bar').boundingBox(),
  ]);
  const top = Math.round(scene!.y + scene!.height) - 4;
  // Down the free margin at the left, where nothing but the ground is drawn.
  const clip = { x: 2, y: top, width: 1, height: Math.round(bar!.y + bar!.height) - top };
  const png = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
  const steps = await page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(picture, 0, 0);
    const pixels = pen.getImageData(0, 0, picture.width, picture.height).data;
    const row = picture.width * 4;
    return Array.from({ length: picture.height - 1 }, (_, y) =>
      [0, 1, 2].reduce(
        (sum, color) => sum + Math.abs(pixels[(y + 1) * row + color] - pixels[y * row + color]),
        0
      )
    );
  }, png);
  expect(steps.length).toBeGreaterThan(100);
  expect(Math.max(...steps)).toBeLessThan(40);
});

for (const screen of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test(`the page ends clear of Tonight's Care and Refine, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await open(page, screen);
    const covered = (panel: string) =>
      page.evaluate((query) => {
        scrollTo(0, document.documentElement.scrollHeight);
        const left = document.querySelector(query)!.getBoundingClientRect().left;
        return [...document.querySelectorAll('.full-width-shell footer :is(a, p)')]
          .filter((part) => {
            const words = document.createRange();
            words.selectNodeContents(part);
            return words.getBoundingClientRect().right > left;
          })
          .map((part) => part.textContent);
      }, panel);
    expect(await covered('.care-side')).toEqual([]);
    await page.getByRole('button', { name: 'Refine' }).click();
    await expect(page.locator('.refine-board')).toBeVisible();
    expect(await covered('.refine-board')).toEqual([]);
    await expect(page.locator('.care-side')).toHaveAttribute('inert', '');
  });
}
