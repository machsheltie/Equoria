/**
 * The Friends view on the leaderboards (Equoria-korit.3): the invitation, the board once there is
 * a friend, and a layout that keeps every name whole on every screen and text size.
 *
 * Real page, server and database. The friends are written by fixtures/friends.ts.
 */

import { test as base, expect, type Page } from '@playwright/test';
import { fillFriendLists } from './fixtures/friends';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { setTextSize } from './helpers/rosterPage';

const test = base.extend<{ player: SeededPlayerSession }>({
  player: async ({ browser }, use) => {
    const session = await createSeededPlayerSession(browser);
    await use(session);
    await session.context.close();
  },
});
test.setTimeout(120_000);

const friendsView = '/leaderboards?view=friends';
const invitation = 'Add a friend and you will be ranked here together.';

/** What is wrong with the Friends part of the page as laid out. Empty when all is well. */
const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const screenWidth = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > screenWidth) {
      problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px`);
    }
    const parts =
      '.champions-board__choices, .champions-board__choices *, .friends-invitation, .friends-invitation *, .friends-standings, .friends-standings *, .stand-plaque, .stand-plaque *';
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(parts))) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || el.closest('.board-hidden, svg')) continue;
      const what = `${el.tagName} "${el.textContent?.slice(0, 40)}"`;
      if (box.left < 0 || box.right > screenWidth + 1) problems.push(`${what} is off the screen`);
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') {
        problems.push(`${what} is cut off: ${el.scrollWidth} in ${el.clientWidth}px`);
      }
    }
    return problems;
  });

test('no friends yet: an invitation; then the friends are ranked together', async ({ player }) => {
  const page = await player.context.newPage();
  await page.goto('/leaderboards');
  await expect(page.getByRole('region', { name: 'Most player XP' })).toBeVisible();
  await page.getByRole('button', { name: 'Friends' }).click();
  await expect(page).toHaveURL(/view=friends/);
  await expect(page.getByText(invitation)).toBeVisible();
  await expect(page.locator('.friends-standings')).toBeHidden();
  await page.getByRole('link', { name: 'Find a player' }).click();
  await expect(page).toHaveURL(/\/players$/);
  // The address changes before the page does: going back too soon would never leave the board.
  await expect(page.getByTestId('friends-register')).toBeVisible();

  const tag = player.userId.slice(0, 8);
  const names = [`Amberley_${tag}`, `Bracken_${tag}`];
  const remove = await fillFriendLists(player.userId, { friends: names, xp: 5000 });
  try {
    await page.goBack();
    // The first three stand on the plinths; the rest are rows of the board.
    const rows = page
      .getByRole('list', { name: 'The first three' })
      .getByRole('listitem')
      .or(page.locator('.friends-standings tbody tr'));
    await expect(rows.filter({ hasText: names[0] })).toBeVisible();
    await expect(rows.filter({ hasText: names[1] })).toBeVisible();
    await expect(page.getByText(invitation)).toBeHidden();
    // Nobody but the player and the two friends.
    for (const text of await rows.allTextContents()) {
      const known = [...names, player.username, 'nobody yet'];
      expect(known.some((name) => text.includes(name))).toBe(true);
    }
    await page.reload();
    await expect(page.getByRole('button', { name: 'Friends' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(rows.filter({ hasText: names[0] })).toBeVisible();
  } finally {
    await remove();
  }
});

test('the invitation and the longest names fit every screen and text size', async ({ player }) => {
  const tag = player.userId.slice(0, 6);
  // 30 characters, the longest a name can be: one with nowhere to break, one a player might pick.
  // Four of them: with the player that fills the stand and leaves rows for the board.
  const names = [
    `W${'W'.repeat(23)}${tag}`,
    `Willowmere_Moon_Stable_${tag}x`,
    `M${'M'.repeat(23)}${tag}`,
    `Willowmere_Moon_Stable_${tag}y`,
  ];
  const screens = [320, 390, 1366].flatMap((width) => [16, 32].map((text) => ({ width, text })));
  const look = async (path: string, seen: (_page: Page) => Promise<void>) => {
    for (const { width, text } of screens) {
      const page = await player.context.newPage();
      await page.setViewportSize({ width, height: width < 400 ? 844 : 768 });
      await setTextSize(page, text);
      await page.goto(path);
      await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
      await seen(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await layoutProblems(page), `${path}, ${width}px, text ${text}px`).toEqual([]);
      await page.close();
    }
  };

  await look(friendsView, (page) => expect(page.getByText(invitation)).toBeVisible());
  const remove = await fillFriendLists(player.userId, { friends: names, xp: 1234567 });
  try {
    await look(friendsView, (page) => expect(page.getByText(names[0])).toBeVisible());
    await look(`${friendsView}&category=horse-win-rate`, (page) =>
      expect(page.getByText('None of your horses has entered 100 shows yet.')).toBeVisible()
    );
  } finally {
    await remove();
  }
});
