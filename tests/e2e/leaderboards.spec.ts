/**
 * Leaderboards: the champions' board on the real page, server and database
 * (Equoria-a566t; the page of Stacey's approved pictures since Equoria-yaagy.5).
 *
 * Auth: storageState from tests/e2e/global-setup.ts. Every wait for an answer is a real check:
 * a board that never asks, asks for the wrong thing or gets an error fails here.
 */
import { test, expect, type Page } from '@playwright/test';
import { fillFriendLists } from './fixtures/friends';
import { fillOwnHorses } from './fixtures/leaderboardPlaces';
import { createSeededPlayerSession } from './fixtures/seededPlayer';

test.setTimeout(60_000);

/** The server's answer for `board` with these choices in the request. */
const answer = (page: Page, board: string, wanted: Record<string, string>) =>
  page.waitForResponse(
    (resp) => {
      const url = new URL(resp.url());
      return (
        url.pathname === `/api/v1/leaderboards/boards/${board}` &&
        Object.entries(wanted).every(([name, value]) => url.searchParams.get(name) === value)
      );
    },
    { timeout: 20_000 }
  );

const board = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });

test('the page opens on the players: signs, winners, board and your rosettes', async ({ page }) => {
  const reply = answer(page, 'playerXp', { period: 'overall', from: '4', take: '11' });
  await page.goto('/leaderboards', { waitUntil: 'domcontentloaded' });
  expect((await reply).status()).toBe(200);

  await expect(page.getByRole('heading', { level: 1, name: 'Leaderboards' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Players', 'Horses', 'Disciplines', 'Clubs']);
  await expect(
    page.getByRole('list', { name: 'The first three' }).getByRole('listitem')
  ).toHaveCount(3);
  await expect(board(page, 'Most player XP')).toBeVisible();
  await expect(board(page, 'Your rosettes').getByRole('button')).toHaveCount(4);
});

test('a sign, a measure and a month each change the address and ask the server', async ({
  page,
}) => {
  await page.goto('/leaderboards', { waitUntil: 'domcontentloaded' });

  const points = answer(page, 'horsePoints', { period: 'overall' });
  await page.getByRole('tab', { name: 'Horses' }).click();
  await expect(page).toHaveURL(/category=horse-points/);
  expect((await points).status()).toBe(200);
  await expect(board(page, 'My horses in the running')).toBeVisible();

  const earnings = answer(page, 'horseEarnings', { period: 'overall' });
  await page.getByRole('button', { name: 'Earnings', exact: true }).click();
  await expect(page).toHaveURL(/category=horse-earnings/);
  expect((await earnings).status()).toBe(200);
  await expect(board(page, 'Most prize money')).toBeVisible();

  const month = answer(page, 'horseEarnings', { period: 'monthly' });
  await page.getByRole('button', { name: 'Monthly' }).click();
  await expect(page).toHaveURL(/period=monthly/);
  expect((await month).status()).toBe(200);

  await page.goBack();
  await expect(page).not.toHaveURL(/period=monthly/);
  await expect(page.getByRole('button', { name: 'Overall' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('the address of a board opens that board', async ({ page }) => {
  const wins = answer(page, 'playerWins', { period: 'monthly' });
  await page.goto('/leaderboards?category=player-wins&period=monthly', {
    waitUntil: 'domcontentloaded',
  });
  expect((await wins).status()).toBe(200);
  await expect(page.getByRole('tab', { name: 'Players' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Wins', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: 'Monthly' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('a discipline is asked for by its name', async ({ page }) => {
  const dressage = answer(page, 'discipline', { discipline: 'Dressage' });
  await page.goto('/leaderboards?category=discipline&discipline=dressage', {
    waitUntil: 'domcontentloaded',
  });
  expect((await dressage).status()).toBe(200);
  await expect(board(page, 'Most wins in Dressage')).toBeVisible();
});

test('the winners stand still through the turns of your own horses', async ({ browser }) => {
  const player = await createSeededPlayerSession(browser);
  const remove = await fillOwnHorses(player);
  // The Friends board: the server keeps an Everyone board for five minutes, so an earlier case
  // can leave it without these horses. A Friends board is read afresh for a new player.
  const removeFriend = await fillFriendLists(player.userId, {
    friends: [`standstill_${player.userId.slice(0, 8)}`],
  });
  try {
    const page = await player.context.newPage();
    // A computer too narrow for the signs beside the list's title, and a full-size one. Both
    // tall, so the yard has room to spare and the winners rest on whatever the list takes.
    for (const width of [1100, 1440]) {
      await page.setViewportSize({ width, height: 1100 });
      await page.goto('/leaderboards?category=horse-earnings&view=friends', {
        waitUntil: 'domcontentloaded',
      });
      const own = board(page, 'My horses in the running');
      const winners = page.getByRole('list', { name: 'The first three' });
      // The list has no box of its own, so a winner's place is what gets measured.
      const first = winners.getByRole('listitem').first();
      // Everything that decides where the winners stand: the three places, your own list, the
      // board beside them, the paintings (they have no set height) and the lettering.
      await expect(winners.getByRole('listitem')).toHaveCount(3);
      await expect(own.getByText('3 of 5')).toBeVisible();
      await expect(board(page, 'Most prize money').getByRole('row').nth(1)).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator('.winners-stand img')
            .evaluateAll(
              (imgs) =>
                imgs.length > 0 &&
                (imgs as HTMLImageElement[]).every((img) => img.complete && img.naturalWidth > 0)
            )
        )
        .toBe(true);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      // From the top of the page, so that scrolling to a sign does not count.
      const whole = page.getByTestId('leaderboards-page');
      const top = async () => (await first.boundingBox())!.y - (await whole.boundingBox())!.y;
      // Above the list, so what the list takes can move them.
      expect((await first.boundingBox())!.y).toBeLessThan((await own.boundingBox())!.y);
      const before = await top();

      await own.getByRole('button', { name: 'More of my horses' }).click();
      await expect(own.getByText('4 to 5 of 5')).toBeVisible();
      await expect(own.getByRole('listitem')).toHaveCount(2);
      expect(Math.abs((await top()) - before), `winners moved at ${width}px`).toBeLessThan(1);

      await own.getByRole('button', { name: 'Back to my best' }).click();
      await expect(own.getByText('3 of 5')).toBeVisible();
      expect(Math.abs((await top()) - before), `winners moved back at ${width}px`).toBeLessThan(1);
    }
  } finally {
    await removeFriend();
    await remove();
    await player.context.close();
  }
});
