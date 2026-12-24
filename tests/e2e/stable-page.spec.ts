/**
 * The stable page put together, in the real game in a real browser
 * (Equoria-7ho8q.6.13): what only layout, real focus and real history can show. What
 * it says is in StablePage.test.tsx beside it.
 */
import { readdirSync } from 'node:fs';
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

/** Longer than the page holds back the second half of a double click. */
const secondClickIsOver = (page: Page) => page.waitForTimeout(450);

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
      const slides = () =>
        page.evaluate(() => {
          const root = document.documentElement;
          return root.scrollWidth - root.clientWidth;
        });
      await expect(cards(page)).toHaveCount(60);
      expect(await slides(), 'cards').toBe(0);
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
      expect(await slides(), 'list').toBe(0);
      await expect(page.locator('.stable-scene')).toHaveCount(0);
      await secondClickIsOver(page);
      await page.getByRole('button', { name: 'Refine' }).click();
      await expect(page.getByRole('heading', { name: 'Refine' })).toBeVisible();
      expect(await slides(), 'Refine').toBe(0);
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
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await open(page, screen);
    expect(
      await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.clientWidth;
      })
    ).toBe(0);
  });
}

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
 * How many of the list's arches on screen are drawn without their horse. A picture can
 * be loaded and still not be painted, so this reads the screen: an empty arch is an
 * even blue, with hardly a step between one pixel and the next.
 */
async function emptyArches(page: Page): Promise<number> {
  const screen = (await page.screenshot()).toString('base64');
  const arches = await page.locator('.roster-ledger__night').evaluateAll((all) => {
    const list = document.querySelector('.roster-ledger__scroll')!.getBoundingClientRect();
    return all
      .map((arch) => arch.getBoundingClientRect())
      .filter(({ bottom }) => bottom < list.bottom)
      .map(({ x, y, width, height }) => [x + 5, y + 8, width - 10, height - 12].map(Math.round));
  });
  expect(arches.length).toBeGreaterThan(10);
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
      const isEmpty = ([left, top, width, height]: number[]) => {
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
      return boxes.filter(isEmpty).length;
    },
    [screen, arches] as const
  );
}

test('every horse in sight in the list has its picture painted', async ({ page }) => {
  // Different pictures, as in a real stable: one shared by all is painted at once.
  const coats = readdirSync(
    new URL('../../frontend/public/images/breeds/morgan', import.meta.url)
  ).filter((name) => name.endsWith('.webp'));
  const varied = horses.map((horse, index) => ({
    ...horse,
    imageUrl: `/images/breeds/morgan/${coats[index % coats.length]}`,
  }));
  await open(
    page,
    { width: 1920, height: 1080 },
    answersOf({ ...stable, horses: varied }),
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

  test('See all in the sheet shows as many as it says, and Back takes that away', async ({
    page,
  }) => {
    await open(page, { width: 390, height: 844 });
    await page.getByRole('button', { name: /Fed/ }).first().click();
    const sheet = page.getByRole('dialog', { name: "Tonight's Care" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /^See all 20/ }).click();
    await expect(sheet).toHaveCount(0);
    await expect(cards(page)).toHaveCount(20);
    await expect(page).toHaveURL(/health=needsCare/);
    await page.waitForTimeout(400);
    await expect(cards(page), 'the closing sheet takes nothing back').toHaveCount(20);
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
