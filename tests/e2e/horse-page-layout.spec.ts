/**
 * The horse page put together, in the real game in a real browser (Equoria-mz0at.15):
 * what only layout, real focus and real history can show. The stall by itself is in
 * horse-stall-layout.spec.ts; what the page says is in HorsePage.test.tsx beside it.
 */
import { test, expect, type Page } from '@playwright/test';
import { screenName, setTextSize, type Screen } from './helpers/rosterPage';
import {
  horsePageApp,
  patternedAnswers,
  refuse,
  thunder,
  usualAnswers,
  visited,
  type HorseAnswers,
} from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const usual: Screen[] = [
  { width: 1920, height: 940 },
  { width: 1440, height: 780 },
  { width: 1366, height: 650 },
  { width: 1280, height: 590 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 320, height: 568 },
];
const smallestWithLargeText: Screen = { width: 320, height: 568, text: 32 };
const sizes: Screen[] = [
  ...usual,
  { width: 1280, height: 590, text: 32 },
  { width: 390, height: 844, text: 32 },
  smallestWithLargeText,
];
const sections = [
  'Overview',
  'Disciplines',
  'Genetics',
  'Conformation',
  'Gaits',
  'Progression',
  'Training',
  'Show Results',
  'Pedigree',
  'Progeny',
  'Tack',
  'Stud / Sale',
];
const longName = 'Moonflower of the Quiet Silver River Bay';

async function open(
  page: Page,
  screen: Screen,
  answers: HorseAnswers = usualAnswers(),
  address = '/horses/7'
) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await horsePageApp(page, answers);
  await page.goto(address);
  // Large text that did not take would prove nothing.
  await expect(page.locator('html')).toHaveCSS('font-size', `${screen.text ?? 16}px`);
  await page.evaluate(() => document.fonts.ready);
}
const plate = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** Pixels the page slides sideways, and what makes it. */
const slides = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth <= clientWidth) return [];
    const isCut = (part: Element): boolean =>
      !!part.parentElement &&
      (getComputedStyle(part.parentElement).overflowX !== 'visible' || isCut(part.parentElement));
    const wide = [...document.querySelectorAll('main *')]
      .filter((part) => part.getBoundingClientRect().right > clientWidth + 1 && !isCut(part))
      .map((part) => `${part.tagName} .${part.getAttribute('class')}`);
    return [`by ${scrollWidth - clientWidth} px`, ...wide.slice(0, 6)];
  });

/** Of these parts, those that do not stand wholly between the top bar and the ribbon. */
const outOfTheFirstView = (page: Page, parts: string[]) =>
  page.evaluate((selectors) => {
    const ribbon = document.querySelector('[data-testid="bottom-nav"]')!.getBoundingClientRect();
    return selectors.flatMap((selector) => {
      const found = [...document.querySelectorAll(selector)];
      if (found.length === 0) return [`${selector} is not there`];
      return found
        .map((part) => part.getBoundingClientRect())
        .filter((box) => box.height === 0 || box.top < 0 || box.bottom > ribbon.top + 1)
        .map((box) => `${selector} ${Math.round(box.top)} to ${Math.round(box.bottom)}`);
    });
  }, parts);

for (const screen of sizes) {
  test(`the page stands whole at ${screenName(screen)}`, async ({ page }) => {
    await open(page, screen, usualAnswers({ name: longName, sireId: null }));
    await expect(plate(page, longName)).toBeVisible();
    await expect(page.getByText('Hazel Brook').first()).toBeVisible();
    expect(await slides(page), 'sideways').toEqual([]);

    const wrong = await page.evaluate(() => {
      const box = (part: Element) => part.getBoundingClientRect();
      const tabs = [...document.querySelectorAll('.horse-chapters__tab')];
      const linesOf = (part: Element) => {
        const words = document.createRange();
        words.selectNodeContents(part);
        return new Set([...words.getClientRects()].map(({ top }) => Math.round(top))).size;
      };
      const name = document.querySelector('.stall-nameplate h1')!;
      return {
        tabs: tabs.length,
        smallTabs: tabs
          .filter((part) => box(part).height < 44 || box(part).width < 44)
          .map((part) => part.textContent),
        // "Conformation" has no place to break: two lines are a cut word.
        cutTabs: tabs
          .filter(
            (part) =>
              part.scrollWidth > part.clientWidth + 1 ||
              linesOf(part) > part.textContent!.split(/\s+/).length
          )
          .map((part) => part.textContent),
        nameCut:
          name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 2,
        emptyRows: [...document.querySelectorAll('.horse-page-strip__row')].filter(
          (row) => row.childElementCount === 0 && box(row).height > 0
        ).length,
      };
    });
    expect(wrong).toEqual({ tabs: 12, smallTabs: [], cutTabs: [], nameCut: false, emptyRows: 0 });

    // Computers first: her buttons are in the first view (DESIGN.md).
    if (screen.width >= 1024 && !screen.text) {
      expect(await outOfTheFirstView(page, ['.stall-actions button'])).toEqual([]);
    }
  });
}

for (const screen of sizes) {
  test(`with no horse, the words stand in the first view at ${screenName(screen)}`, async ({
    page,
  }) => {
    const answers = usualAnswers();
    answers['/horses/7'] = refuse(400);
    await open(page, screen, answers);
    const retry = page.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    expect(await slides(page), 'sideways').toEqual([]);
    expect(await scrolled(page)).toBe(0);
    if (!screen.text) {
      expect(await outOfTheFirstView(page, ['.stall-board h1', '.stall-board button'])).toEqual([]);
    }
    const hidden = await page.evaluate(() => {
      const board = document.querySelector('.stall-board')!;
      const plate = document.querySelector('.stall-nameplate')!.getBoundingClientRect();
      const { left, right, top, bottom } = board.getBoundingClientRect();
      // In view, the point in the middle of the words must be the board's own.
      const behind = [...board.querySelectorAll('h1, p')].filter((words) => {
        const box = words.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        return y < innerHeight - 100 && !board.contains(document.elementFromPoint(x, y));
      });
      return {
        behindThePainting: behind.map((words) => words.textContent),
        onThePlate:
          left < plate.right && right > plate.left && top < plate.bottom && bottom > plate.top,
      };
    });
    expect(hidden).toEqual({ behindThePainting: [], onThePlate: false });
    // Pressed where it stands: nothing may lie over it.
    answers['/horses/7'] = thunder;
    const { x, y, width, height } = (await retry.boundingBox())!;
    if (!screen.text) await page.mouse.click(x + width / 2, y + height / 2);
    else await retry.click();
    await expect(plate(page, 'Thunder')).toBeVisible();
  });
}

for (const screen of [usual[0], usual[3], usual[6], usual[7], usual[8]]) {
  test(`an unpainted horse is told so in the first view at ${screenName(screen)}`, async ({
    page,
  }) => {
    const answers = usualAnswers();
    // A breed with no picture at all; another would lend a stand-in, with its own note.
    answers['/horses/99/visit'] = { ...visited, breed: 'Knabstrupper' };
    await open(page, screen, answers, '/horses/99');
    await expect(plate(page, 'Moonrise Sonata')).toBeVisible();
    await expect(page.getByTestId('stall-picture-note')).toHaveCount(1);
    expect(await outOfTheFirstView(page, ['[data-testid="stall-picture-note"]'])).toEqual([]);
    await expect(page.getByRole('tab')).toHaveCount(9);
    expect(await slides(page), 'sideways').toEqual([]);
  });
}

for (const width of [390, 375]) {
  test(`a phone ${width} px wide shows one way back, and no empty strip above it`, async ({
    page,
  }) => {
    await open(page, { width, height: 667 });
    await expect(page.getByRole('link', { name: 'Back to Horse List' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Back navigation' })).toHaveCount(0);
    await expect(page.locator('.equoria-top-hud__breadcrumb')).toBeHidden();
  });
}

test('a long name with no spaces stays on the screen in the phone back link', async ({ page }) => {
  const name = 'W'.repeat(40);
  await open(page, { width: 320, height: 667 }, usualAnswers({ name }), '/horses/7/equip');
  const back = page.getByRole('navigation', { name: 'Back navigation' }).getByRole('link');
  await expect(back).toContainText(name);
  const past = await back.evaluate((link) => {
    const { clientWidth } = document.documentElement;
    const text = document.createRange();
    text.selectNodeContents(link);
    return [...text.getClientRects()].filter((box) => box.right > clientWidth + 0.5).length;
  });
  expect(past).toBe(0);
});

test("a computer's path ends in the horse's name", async ({ page }) => {
  await open(page, { width: 1366, height: 650 });
  const trail = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(trail.getByRole('listitem').last()).toHaveText(/Thunder$/);
  await expect(trail.getByText('7', { exact: true })).toHaveCount(0);
});

test('every section fits the smallest phone at twice the text size', async ({ page }) => {
  await open(page, smallestWithLargeText, usualAnswers());
  await expect(plate(page, 'Thunder')).toBeVisible();
  const tooWide: Record<string, string[]> = {};
  for (const name of sections) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.horse-page-panel')).not.toContainText(/loading|opening/i);
    const wide = await slides(page);
    if (wide.length) tooWide[name] = wide;
  }
  expect(tooWide).toEqual({});
});

test('the horse is painted without the page being touched', async ({ page }) => {
  await open(page, usual[1]);
  const horse = page.locator('.horse-stall img[src*="american_saddlebred"]').first();
  await expect.poll(() => horse.evaluate((img) => (img as HTMLImageElement).complete)).toBe(true);
  await page.waitForTimeout(3000);
  const { x, y, width, height } = (await horse.boundingBox())!;
  const middle = { x: x + width * 0.4, y: y + height * 0.35, width: width * 0.2, height: 60 };
  // Loaded is not painted, so this reads the screen, with the horse and without.
  const seen = await page.screenshot({ clip: middle });
  await horse.evaluate((img) => (img.style.visibility = 'hidden'));
  const without = await page.screenshot({ clip: middle });
  expect(seen.equals(without)).toBe(false);
});

test.describe('where the page starts', () => {
  test('a parent opens at the top, a tab stays put, and Back returns to the place', async ({
    page,
  }) => {
    await open(page, usual[1]);
    await expect(plate(page, 'Thunder')).toBeVisible();
    await tab(page, 'Pedigree').click();
    const parent = page.locator('.horse-page-panel a[href^="/horses/"]').first();
    await expect(parent).toBeVisible();
    const address = (await parent.getAttribute('href'))!;
    // Where the page stands as she is pressed: reaching her scrolls it.
    await parent.evaluate((link) =>
      link.addEventListener('click', () => Object.assign(window, { leftAt: window.scrollY }))
    );
    await parent.click();
    const before = await page.evaluate(() => (window as unknown as { leftAt: number }).leftAt);
    expect(before).toBeGreaterThan(300);
    await expect(page).toHaveURL(new RegExp(`${address}$`));
    await expect(plate(page, 'Midnight Ledger')).toBeVisible();
    expect(await scrolled(page)).toBe(0);
    await page.goBack();
    await expect(plate(page, 'Thunder')).toBeVisible();
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before - 30);
    expect(await scrolled(page)).toBeLessThan(before + 30);
  });

  test('opening a section does not move the page', async ({ page }) => {
    await open(page, usual[1]);
    await expect(plate(page, 'Thunder')).toBeVisible();
    await expect(page.locator('.horse-page-panel')).not.toContainText(/loading/i);
    await tab(page, 'Gaits').scrollIntoViewIfNeeded();
    const before = (await tab(page, 'Gaits').boundingBox())!.y;
    await tab(page, 'Gaits').click();
    await expect(page.locator('.horse-page-panel')).toContainText('Rack');
    expect(Math.abs((await tab(page, 'Gaits').boundingBox())!.y - before)).toBeLessThan(3);
  });

  test('a link to #care brings the player to the Groom button', async ({ page }) => {
    await open(page, usual[7], usualAnswers(), '/horses/7#care');
    const groom = page.getByTestId('action-groom-horse');
    await expect(groom).toBeFocused();
    await page.waitForTimeout(600);
    expect(await outOfTheFirstView(page, ['[data-testid="action-groom-horse"]'])).toEqual([]);
  });
});

// Q-DESK-1088 A (Equoria-lzj11): the white pattern is the last words of a coat, so a cut
// coat loses it. jsdom lays nothing out: only a browser can say a word is cut.
// Both the page served today and the one waiting to replace it hold the same book.
for (const { shown, screen } of (['today', 'waiting'] as const).flatMap((shown) =>
  [usual[2], usual[6]].map((screen) => ({ shown, screen }))
)) {
  test(`every coat in the pedigree is read whole at ${screenName(screen)}, ${shown}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await horsePageApp(page, patternedAnswers(), shown);
    await page.goto('/horses/7');
    await tab(page, 'Pedigree').click();
    const coats = page.locator('.studbook-place__coat');
    await expect(coats).toHaveCount(30);
    await page.evaluate(() => document.fonts.ready);
    const cut = await coats.evaluateAll((all) =>
      all
        .filter(
          (coat) =>
            coat.scrollWidth > coat.clientWidth + 1 || coat.scrollHeight > coat.clientHeight + 1
        )
        .map(
          (coat) =>
            `${coat.closest('[data-generation]')!.getAttribute('data-generation')}: ${coat.textContent}`
        )
    );
    expect(cut, 'cut coats').toEqual([]);
    // A coat that wraps must not run into the place above or below it.
    const over = await page.locator('.studbook-place--recorded').evaluateAll((places) =>
      places
        .filter((place) => {
          const box = place.getBoundingClientRect();
          return [...place.children].some((part) => {
            const inner = part.getBoundingClientRect();
            return inner.top < box.top - 1 || inner.bottom > box.bottom + 1;
          });
        })
        .map((place) => place.textContent)
    );
    expect(over, 'places too small for their words').toEqual([]);
    // On a computer nothing runs past its page; a phone scrolls the chart sideways.
    if (screen.width >= 1024) {
      const past = await page
        .locator('.studbook-chart__scroll')
        .evaluateAll((charts) => charts.map((chart) => chart.scrollWidth - chart.clientWidth));
      expect(past, 'px past each page').toEqual([0, 0]);
    }
  });
}
