/**
 * The boards as laid out (Equoria-yaagy.5, Equoria-xvlf0): brass plates of one size, names that
 * start in one line, nothing cut and no sideways scroll, on every screen and text size; the
 * winners' stand with first place highest and the You ribbon in front of the horse; and the
 * board's turns.
 *
 * Real page, server and database. The places are written by fixtures/leaderboardPlaces.ts.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { fillFriendsBoards } from './fixtures/leaderboardPlaces';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { setTextSize } from './helpers/rosterPage';

/** With the player, places 1 to 103: a last turn that holds place 100 and the player's own. */
const friendCount = 102;

const test = base.extend<object, { player: SeededPlayerSession }>({
  player: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      const tag = player.userId.slice(0, 4);
      const remove = await fillFriendsBoards(
        player,
        // Names of 30 characters, the longest there are, each with nowhere to break.
        Array.from({ length: friendCount }, (_, index) => ({
          username: `Willowmere_Moon_Stable_${tag}${String(index).padStart(3, '0')}`,
          horseName: `Grandmoonlitmeadowsovereign${String(index).padStart(3, '0')}`,
        }))
      );
      await use(player);
      await remove();
      await player.context.close();
    },
    { scope: 'worker' },
  ],
});
test.setTimeout(180_000);

const friendsXp = '/leaderboards?view=friends&category=player-xp';
const friendsEarnings = '/leaderboards?view=friends&category=horse-earnings';
const screens = [320, 390, 1366].flatMap((width) => [16, 32].map((text) => ({ width, text })));

async function open(player: SeededPlayerSession, path: string, width: number, text = 16) {
  const page = await player.context.newPage();
  await page.setViewportSize({ width, height: width < 400 ? 844 : 900 });
  await setTextSize(page, text);
  await page.goto(path);
  await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
  await expect(page.getByTestId('board-foot')).toBeVisible();
  // The player's own places arrive by themselves, after the board.
  await expect(
    page.getByRole('region', { name: /Your rosettes|My horses in the running/ })
  ).not.toContainText('Loading');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return page;
}

/** What is wrong with the page as laid out. Empty when all is well. */
const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const all = (parts: string) => Array.from(document.querySelectorAll<HTMLElement>(parts));
    const screenWidth = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > screenWidth) {
      problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px`);
    }
    // Everything with words. The stand and the board themselves have ornaments over their edges.
    const words =
      '.board-signs button, .board-signs span, .champions-board__inner *, .stand-plaque, .stand-plaque *, .own-horses *, .rosette-rail *';
    for (const el of all(words)) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || el.closest('.board-hidden, svg')) continue;
      const what = `${el.tagName}.${el.className} "${el.textContent?.slice(0, 40)}"`;
      if (box.left < 0 || box.right > screenWidth + 1) problems.push(`${what} is off the screen`);
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') {
        problems.push(`${what} is cut off: ${el.scrollWidth} in ${el.clientWidth}px`);
      }
    }
    const spread = (sizes: number[]) => Math.max(...sizes) - Math.min(...sizes);
    const plates = all('.board-row__stall').map((el) => el.getBoundingClientRect());
    if (spread(plates.map(({ width }) => width)) > 1) problems.push('plates of several widths');
    if (spread(plates.map(({ height }) => height)) > 1) problems.push('plates of several heights');
    const names = all('.board-row__name').map((el) => el.getBoundingClientRect().left);
    if (spread(names) > 1) problems.push(`names start at ${[...new Set(names)].join(', ')}`);
    return problems;
  });

test('every row keeps its plate, its line and its whole name on every screen', async ({
  player,
}) => {
  for (const { width, text } of screens) {
    for (const [path, places] of [
      [`${friendsXp}&from=93`, ['93', '100', '103']],
      [friendsEarnings, ['4', '9', '10', '14']],
    ] as const) {
      const page = await open(player, path, width, text);
      const where = `${path}, ${width}px, text ${text}px`;
      const plates = await page.locator('.board-row__stall').allTextContents();
      expect(plates, where).toHaveLength(11);
      expect(plates, where).toEqual(expect.arrayContaining([...places]));
      expect(await layoutProblems(page), where).toEqual([]);
      await page.close();
    }
  }
});

test('the club board fits every screen and text size', async ({ player }) => {
  for (const { width, text } of screens) {
    const page = await player.context.newPage();
    await page.setViewportSize({ width, height: 844 });
    await setTextSize(page, text);
    await page.goto('/leaderboards?category=club-wins');
    await expect(page.getByRole('region', { name: 'Most club wins' })).not.toContainText('Loading');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      `${width}px, text ${text}px`
    ).toBeLessThanOrEqual(0);
    await page.close();
  }
});

test('a sign’s name stays on one line on a phone with larger text', async ({ player }) => {
  for (const text of [16, 22, 24, 32]) {
    const page = await open(player, friendsXp, 390, text);
    const lines = await page.locator('.board-sign__name').evaluateAll((names) =>
      names.map((name) => {
        const words = document.createRange();
        words.selectNodeContents(name);
        return new Set(Array.from(words.getClientRects(), ({ top }) => Math.round(top))).size;
      })
    );
    expect(lines, `text ${text}px`).toEqual([1, 1, 1, 1]);
    await page.close();
  }
});

test('first place stands highest, and the You ribbon hangs in front of the horse', async ({
  player,
}) => {
  for (const width of [390, 1366]) {
    const page = await open(player, friendsEarnings, width);
    const heights = await page
      .locator('.stand-plinth')
      .evaluateAll((plinths) => plinths.map((plinth) => plinth.getBoundingClientRect().height));
    expect(heights, `${width}px`).toHaveLength(3);
    expect(heights[0], `${width}px`).toBeGreaterThan(heights[1]);
    expect(heights[1], `${width}px`).toBeGreaterThan(heights[2]);

    const own = page.locator('.stand-winner--you');
    await own.locator('.stand-winner__horse').scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        own
          .locator('img')
          .first()
          .evaluate((img: HTMLImageElement) => img.naturalWidth)
      )
      .toBeGreaterThan(0);
    const ribbon = await own.evaluate((place) => {
      const box = place.querySelector('.standings-you')!.getBoundingClientRect();
      const horse = place.querySelector('.stand-winner__horse')!.getBoundingClientRect();
      const y = box.top + box.height / 2;
      return {
        behind: horse.right - box.left,
        onTop: [0.1, 0.3, 0.5, 0.7].map(
          (part) => document.elementFromPoint(box.left + box.width * part, y)?.className
        ),
      };
    });
    // On a computer the horse reaches behind the ribbon; otherwise this would show nothing.
    if (width === 1366) expect(ribbon.behind).toBeGreaterThan(0);
    expect(ribbon.onTop, `${width}px`).toEqual(Array(4).fill('standings-you'));
    await page.close();
  }
});

test('the board turns, and finds the player’s own horse on the stand', async ({ player }) => {
  const page = await open(player, friendsEarnings, 1366);
  const plates = page.locator('.board-row__stall');
  await expect(plates.first()).toHaveText('4');
  await page.getByRole('button', { name: 'Further down the board' }).click();
  await expect(page).toHaveURL(/from=15/);
  await expect(plates.first()).toHaveText('15');
  await expect(plates.last()).toHaveText('25');
  await expect(page.getByRole('list', { name: 'The first three' })).toContainText(
    'Grandmoonlitmeadowsovereign000'
  );

  await page.goBack();
  await expect(plates.first()).toHaveText('4');

  const own = page.getByRole('region', { name: 'My horses in the running' });
  await own.getByRole('listitem').first().getByRole('button').click();
  await expect(page.locator('.stand-winner--you button')).toBeFocused();
  await page.close();
});
