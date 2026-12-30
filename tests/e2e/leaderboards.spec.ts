/**
 * Leaderboards: the champions' board on the real page, server and database
 * (Equoria-a566t; the page of Stacey's approved pictures since Equoria-yaagy.5).
 *
 * Auth: storageState from tests/e2e/global-setup.ts. Every wait for an answer is a real check:
 * a board that never asks, asks for the wrong thing or gets an error fails here.
 */
import { test, expect, type Page } from '@playwright/test';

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
