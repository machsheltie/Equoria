/**
 * Friends (Equoria-korit.2): two real players ask, answer and part; a no stays quiet; and the
 * register keeps its shape on every screen with the longest names and a full list.
 *
 * Real pages, server and database. The full lists are written by fixtures/friends.ts.
 */

import { test as base, expect, type Page } from '@playwright/test';
import { fillFriendLists } from './fixtures/friends';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { setTextSize } from './helpers/rosterPage';

/** Two players, each in their own browser. `page` is not used: it is the shared player's. */
const test = base.extend<{ asker: SeededPlayerSession; other: SeededPlayerSession }>({
  asker: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  other: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
});
test.setTimeout(120_000);

const register = (page: Page) => page.getByTestId('friends-register');
const friendLine = (page: Page) => page.getByRole('group', { name: /^You and / });

async function openPage(player: SeededPlayerSession, path: string): Promise<Page> {
  const page = await player.context.newPage();
  await page.goto(path);
  return page;
}

test('ask, hear of it, accept, and part', async ({ asker, other }) => {
  const asking = await openPage(asker, `/players/${other.username}`);
  await asking.getByRole('button', { name: 'Ask to be friends' }).click();
  await expect(friendLine(asking)).toContainText(`You asked ${other.username} on `);

  // The bell's notice leads to the answer.
  const answering = await openPage(other, '/messages');
  await answering.getByTestId('tab-notifications').click();
  await answering.getByRole('link', { name: `${asker.username} asked to be friends` }).click();
  await expect(answering).toHaveURL(/\/players$/);
  await register(answering)
    .getByRole('button', { name: `Accept ${asker.username}` })
    .click();
  await expect(
    register(answering).getByText(`You and ${asker.username} are friends.`)
  ).toBeVisible();
  await expect(
    register(answering).getByRole('button', { name: `Remove ${asker.username}` })
  ).toBeVisible();

  // The asker's open page hears of the yes by itself.
  await expect(friendLine(asking)).toContainText('Friends since ');

  await asking.getByRole('button', { name: `Remove ${other.username}` }).click();
  await expect(asking.getByRole('button', { name: 'Ask to be friends' })).toBeVisible();
  await answering.reload();
  await expect(register(answering)).toContainText('No names here yet.');
});

test('a no is quiet: the asker sees the same pages before and after', async ({ asker, other }) => {
  const profile = await openPage(asker, `/players/${other.username}`);
  await profile.getByRole('button', { name: 'Ask to be friends' }).click();
  await expect(friendLine(profile)).toContainText('You asked ');
  const list = await openPage(asker, '/players');
  await expect(register(list).getByRole('heading', { name: 'You asked' })).toBeVisible();
  const messages = await openPage(asker, '/messages');
  await messages.getByTestId('tab-notifications').click();
  const seen = async () => ({
    profile: await friendLine(profile).innerHTML(),
    list: await register(list).innerHTML(),
    notices: await messages
      .locator('[data-notif-type]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-notif-type'))),
  });
  await expect(messages.getByRole('main')).not.toContainText(/loading/i);
  const before = await seen();

  const declining = await openPage(other, '/players');
  await register(declining)
    .getByRole('button', { name: `Decline ${asker.username}` })
    .click();
  await expect(
    register(declining).getByText(`You turned down ${asker.username}’s request.`)
  ).toBeVisible();

  await Promise.all([profile.reload(), list.reload(), messages.reload()]);
  await messages.getByTestId('tab-notifications').click();
  await expect(friendLine(profile)).toContainText('You asked ');
  await expect(register(list).getByRole('heading', { name: 'You asked' })).toBeVisible();
  await expect(messages.getByRole('main')).not.toContainText(/loading/i);
  expect(await seen()).toEqual(before);
});

test('the keyboard: focus goes on to the next name, then to the heading', async ({ asker }) => {
  const tag = asker.userId.slice(0, 8);
  const names = [`Amberley_${tag}`, `Bracken_${tag}`];
  const remove = await fillFriendLists(asker.userId, { friends: names });
  try {
    const page = await openPage(asker, '/players');
    const list = register(page);
    for (const [index, name] of names.entries()) {
      const button = list.getByRole('button', { name: `Remove ${name}` });
      // The first press after a change counts for nothing for 400 ms, so press until it is heard.
      await expect(async () => {
        await button.focus({ timeout: 1000 });
        await page.keyboard.press('Enter');
        await expect(button).toBeHidden({ timeout: 1000 });
      }).toPass();
      const next = names[index + 1];
      await expect(
        next
          ? list.getByRole('link', { name: next })
          : list.getByRole('heading', { name: 'Friends', exact: true })
      ).toBeFocused();
    }
  } finally {
    await remove();
  }
});

test('a double click takes one friend off the list, not two', async ({ asker }) => {
  const tag = asker.userId.slice(0, 8);
  const names = [`Amberley_${tag}`, `Bracken_${tag}`, `Clover_${tag}`];
  const remove = await fillFriendLists(asker.userId, { friends: names });
  try {
    const page = await openPage(asker, '/players');
    const first = register(page).getByRole('button', { name: `Remove ${names[0]}` });
    await first.scrollIntoViewIfNeeded();
    const box = (await first.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    await expect(first).toBeHidden();
    await page.mouse.click(x, y);
    await page.reload();
    await expect(register(page).getByRole('link')).toHaveText(names.slice(1));
  } finally {
    await remove();
  }
});

test('the list is loading, then lost, then there: never empty by mistake', async ({ asker }) => {
  const name = `Amberley_${asker.userId.slice(0, 8)}`;
  const remove = await fillFriendLists(asker.userId, { friends: [name] });
  try {
    const page = await asker.context.newPage();
    // Slow, then lost on the way. No answer is made up.
    let lose = () => {};
    const lost = new Promise<void>((resolve) => (lose = resolve));
    await page.route('**/api/v1/friends', async (route) => {
      await lost;
      await route.abort();
    });
    await page.goto('/players');
    const list = register(page);
    await expect(list.getByRole('status', { name: 'Loading your friends' })).toBeVisible();
    await expect(list).not.toContainText('No names here yet');

    lose();
    // The app asks four times before it gives up.
    await expect(list.getByText('Your friends list could not be loaded.')).toBeVisible({
      timeout: 30_000,
    });
    await expect(list).not.toContainText('No names here yet');
    await page.getByTestId('player-search-input').fill(name.slice(0, 12));
    await expect(page.getByTestId(`player-result-${name}`)).toBeVisible();
    await page.getByTestId('player-search-input').fill('');

    // The book opens again and asks again: lost once more.
    await expect(list.getByText('Your friends list could not be loaded.')).toBeVisible({
      timeout: 30_000,
    });
    await page.unroute('**/api/v1/friends');
    await list.getByRole('button', { name: 'Try Again' }).click();
    await expect(list.getByRole('link', { name })).toBeVisible();
    await expect(list.getByRole('heading', { name: 'Friends', exact: true })).toBeFocused();
  } finally {
    await remove();
  }
});

/** What is wrong with the friends' lines as laid out. Empty when all is well. */
const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) {
      problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px`);
    }
    const holder = document.querySelector('.friends-register, .friend-line')!;
    const bounds = holder.getBoundingClientRect();
    for (const el of Array.from(holder.querySelectorAll('a, button, p, h2, span'))) {
      const box = el.getBoundingClientRect();
      const what = `${el.tagName} "${el.textContent?.slice(0, 40)}"`;
      if (box.left < bounds.left - 1 || box.right > bounds.right + 1)
        problems.push(`${what} sticks out`);
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') {
        problems.push(`${what} is cut off: ${el.scrollWidth} in ${el.clientWidth}px`);
      }
      if (el.matches('a, button') && (box.width < 44 || box.height < 44)) {
        problems.push(`${what} is ${Math.round(box.width)} x ${Math.round(box.height)}px`);
      }
    }
    for (const line of Array.from(holder.querySelectorAll('li'))) {
      const [entry, actions] = Array.from(line.children, (part) => part.getBoundingClientRect());
      if (actions.top < entry.bottom - 1 && actions.left < entry.right - 1) {
        problems.push(`buttons lie over "${line.textContent}"`);
      }
    }
    return problems;
  });

test('full lists and the longest names fit every screen and text size', async ({ asker }) => {
  const tag = asker.userId.slice(0, 6);
  // 30 characters, the longest a name can be, with nowhere to break.
  const long = (first: string) => `${first}${'W'.repeat(30 - first.length - tag.length)}${tag}`;
  const friends = Array.from({ length: 98 }, (_, index) => `Rider${index}_${tag}`);
  const remove = await fillFriendLists(asker.userId, {
    friends: [long('A'), long('B'), ...friends],
    received: [long('C'), ...Array.from({ length: 49 }, (_, index) => `Asks${index}_${tag}`)],
    sent: [long('D'), ...Array.from({ length: 19 }, (_, index) => `Asked${index}_${tag}`)],
  });
  try {
    for (const [width, text] of [320, 390, 1366].flatMap((w) => [16, 32].map((t) => [w, t]))) {
      const page = await asker.context.newPage();
      await page.setViewportSize({ width, height: width < 400 ? 844 : 768 });
      await setTextSize(page, text);
      await page.goto('/players');
      await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
      await expect(register(page).getByRole('listitem')).toHaveCount(170);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await layoutProblems(page), `Player Search, ${width}px, text ${text}px`).toEqual([]);
      for (const first of ['A', 'C', 'D']) {
        await page.goto(`/players/${long(first)}`);
        await expect(friendLine(page).getByRole('button').first()).toBeVisible();
        expect(await layoutProblems(page), `profile ${first}, ${width}px, ${text}px`).toEqual([]);
      }
      await page.close();
    }
  } finally {
    await remove();
  }
});
