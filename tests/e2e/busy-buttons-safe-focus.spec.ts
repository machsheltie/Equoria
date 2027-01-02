/**
 * Friends, Unblock and Report: the keyboard keeps its place while a button is busy,
 * and after the answer it rests where a second Enter does nothing (Equoria-r4j5y).
 *
 * A real browser takes the focus off a button that is disabled or taken away, draws
 * the focus ring itself and repeats a key that is held down; a page test does none
 * of that. So this presses with the keyboard only, in a real browser.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { drawn, lineTo, pressAndInsist, pressByKeyboard, test } from './fixtures/keyboardPlayers';
import type { SeededPlayerSession } from './fixtures/seededPlayer';

/** Long enough for a request that was going to go to have gone. */
async function pause(page: Page) {
  await drawn(page);
  await page.waitForTimeout(600);
}

/**
 * A deliberate second Enter: later than the 400 ms in which a stray press counts for
 * nothing on a friends line that has just changed.
 */
async function pressAgain(page: Page) {
  await pause(page);
  await page.keyboard.press('Enter');
  await pause(page);
}

/** The focus is here, and the browser draws the ring that shows it. */
async function restsHere(target: Locator, what: string) {
  await expect.soft(target, what).toBeFocused();
  const ring = await target.evaluate((element) => {
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(element);
    return {
      keyboard: element.matches(':focus-visible'),
      outlineStyle,
      outlineWidth,
      seeThrough: outlineColor === 'rgba(0, 0, 0, 0)',
    };
  });
  expect
    .soft(ring, `${what}: the ring`)
    .toEqual({ keyboard: true, outlineStyle: 'solid', outlineWidth: '2px', seeThrough: false });
}

/** One player does one thing about the friendship, the way the game does. */
async function friendDeed(who: SeededPlayerSession, about: SeededPlayerSession, action: string) {
  const path = `/api/v1/friends/${encodeURIComponent(about.username)}/${action}`;
  const done = await who.request.post(path, { headers: { 'X-CSRF-Token': who.csrfToken } });
  expect(done.ok(), await done.text()).toBe(true);
}

/** The other player's profile, and the way to whatever is done about the friendship. */
async function profileOf(page: Page, otherPlayer: SeededPlayerSession) {
  // Every action is a POST to its own address but Remove, which is a DELETE of the friend.
  const oneAction = /^\/api\/v1\/friends\/[^/]+(\/[^/]+)?$/;
  const line = await lineTo(page, oneAction, ['POST', 'DELETE']);
  await page.goto(`/players/${encodeURIComponent(otherPlayer.username)}`, {
    waitUntil: 'domcontentloaded',
  });
  const friendship = page.getByRole('group', { name: `You and ${otherPlayer.username}` });
  const ask = friendship.getByRole('button', { name: 'Ask to be friends' });
  const words = friendship.locator('.friend-line__words');
  return { line, friendship, ask, words };
}

test('a friend button keeps the keyboard through a failure and an answer', async ({
  page,
  otherPlayer,
}) => {
  const { line, friendship, ask, words } = await profileOf(page, otherPlayer);

  line.lost = true;
  line.hold();
  await pressAndInsist(page, ask);
  line.release();
  await expect(friendship.getByRole('alert')).toBeVisible();
  await expect(ask, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, ask);
  line.release();
  await expect(words).toHaveText(/^You asked /);
  await restsHere(friendship, 'focus after the answer');
  expect(line.sent).toBe(2);
});

const friendActions: {
  action: string;
  button: string | RegExp;
  /** Who has done what before the page is opened. */
  before: ['player' | 'other', string][];
  words: (_other: string) => string | RegExp;
}[] = [
  { action: 'Ask', button: 'Ask to be friends', before: [], words: () => /^You asked / },
  { action: 'Accept', button: /^Accept /, before: [['other', 'ask']], words: () => /^Friends / },
  {
    action: 'Decline',
    button: /^Decline /,
    before: [['other', 'ask']],
    words: (other) => `You turned down ${other}’s request.`,
  },
  {
    action: 'Withdraw',
    button: /^Withdraw your request/,
    before: [['player', 'ask']],
    words: (other) => `You took back your request to ${other}.`,
  },
  {
    action: 'Remove',
    button: /^Remove /,
    before: [
      ['player', 'ask'],
      ['other', 'accept'],
    ],
    words: (other) => `${other} is no longer on your friends list.`,
  },
];

for (const deed of friendActions) {
  test(`a second Enter after ${deed.action} sends nothing`, async ({
    page,
    player,
    otherPlayer,
  }) => {
    for (const [who, action] of deed.before) {
      await (who === 'player'
        ? friendDeed(player, otherPlayer, action)
        : friendDeed(otherPlayer, player, action));
    }
    const { line, friendship, words } = await profileOf(page, otherPlayer);

    line.hold();
    await pressAndInsist(page, friendship.getByRole('button', { name: deed.button }));
    line.release();
    await expect(words).toHaveText(deed.words(otherPlayer.username));
    await restsHere(friendship, 'focus on the friend line');

    await pressAgain(page);
    expect(line.sent).toBe(1);
    await expect(words).toHaveText(deed.words(otherPlayer.username));
  });
}

test('Enter held down on a friend button sends once', async ({ page, otherPlayer }) => {
  const { line, friendship, ask } = await profileOf(page, otherPlayer);
  line.lost = true;
  line.hold();
  await ask.focus();
  await page.keyboard.down('Enter');
  await expect(ask).toHaveAttribute('aria-busy', 'true');
  line.release();
  await expect(friendship.getByRole('alert')).toBeVisible();
  await expect(ask).toBeFocused();
  // A second keydown of a key still down is a repeat.
  await page.keyboard.down('Enter');
  await pause(page);
  await page.keyboard.up('Enter');
  expect(line.sent).toBe(1);
});

test('a player who has gone to blank page while asking stays there', async ({
  page,
  otherPlayer,
}) => {
  const { line, friendship, ask } = await profileOf(page, otherPlayer);
  const withdraw = friendship.getByRole('button', { name: /^Withdraw your request/ });
  line.hold();
  await pressByKeyboard(page, ask);
  await expect(ask).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('heading', { level: 1 }).click();
  line.release();
  await expect(withdraw).toBeEnabled();
  await drawn(page);
  await expect(withdraw).not.toBeFocused();
  await expect(friendship).not.toBeFocused();
});

test('a line that leaves the register hands the keyboard to the next name', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  await friendDeed(otherPlayer, player, 'ask');
  await friendDeed(thirdPlayer, player, 'ask');
  await page.clock.install();
  await page.goto('/players', { waitUntil: 'domcontentloaded' });
  const register = page.getByTestId('friends-register');
  const accept = register.getByRole('button', { name: `Accept ${otherPlayer.username}` });
  await expect(accept).toBeVisible();

  // The request is taken back while the page still shows it.
  await friendDeed(otherPlayer, player, 'withdraw');
  await pressByKeyboard(page, accept);
  await expect(register.getByRole('alert')).toBeVisible();
  const name = register.getByRole('link', { name: otherPlayer.username });
  await expect(name).toBeFocused();

  // Two minutes on, the read on coming back to the tab takes the line off.
  await page.clock.fastForward('02:00');
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(name).toHaveCount(0);
  await expect(
    register.getByRole('link', { name: thirdPlayer.username }),
    'focus after the line goes'
  ).toBeFocused();
});

/** Settings with both other players blocked or muted, and the way to taking one off. */
async function twoOnTheList(
  page: Page,
  player: SeededPlayerSession,
  others: SeededPlayerSession[],
  kind = 'block'
) {
  for (const other of others) {
    const done = await player.request.put(`/api/v1/player-blocks/${other.userId}`, {
      data: { kind },
      headers: { 'X-CSRF-Token': player.csrfToken },
    });
    expect(done.status(), await done.text()).toBe(200);
  }
  const line = await lineTo(page, /^\/api\/v1\/player-blocks\/[^/]+$/, 'DELETE');
  await page.goto('/settings?section=blocked', { waitUntil: 'domcontentloaded' });
  const section = page.getByTestId('settings-blocked');
  const rows = section.getByRole('listitem');
  const undo = section.getByRole('button', { name: /^(Unblock|Unmute) / });
  await expect(undo).toHaveCount(2);
  const heading = section.getByRole('heading', { name: 'Muted and Blocked Players' });
  return { line, section, rows, undo, heading };
}

test('Unblock keeps the keyboard, then rests on the next row and the heading', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  const others = [otherPlayer, thirdPlayer];
  const { line, section, rows, undo, heading } = await twoOnTheList(page, player, others);

  line.lost = true;
  line.hold();
  await pressAndInsist(page, undo.first());
  await expect(undo.nth(1)).toBeDisabled();
  line.release();
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(undo.first(), 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, undo.first());
  line.release();
  await expect(rows).toHaveCount(1);
  await restsHere(rows.first(), 'focus on the next row');
  expect(line.sent).toBe(2);

  // One Tab reaches that row's button; when it goes, nothing is left but the heading.
  await page.keyboard.press('Tab');
  await expect(undo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(0);
  await restsHere(heading, 'focus when nobody is left');
  expect(line.sent).toBe(3);
});

for (const [kind, word] of [
  ['block', 'Blocked'],
  ['mute', 'Muted'],
] as const) {
  test(`a second Enter after taking a ${word} player off takes nobody else off`, async ({
    page,
    player,
    otherPlayer,
    thirdPlayer,
  }) => {
    const others = [otherPlayer, thirdPlayer];
    const { line, rows, undo } = await twoOnTheList(page, player, others, kind);
    const staying = (await undo.nth(1).getAttribute('aria-label'))!.split(' ')[1];

    line.hold();
    await pressAndInsist(page, undo.first());
    line.release();
    await expect(rows).toHaveCount(1);
    await restsHere(rows.first(), 'focus on the next row');
    await expect.soft(rows.first()).toHaveAccessibleName(new RegExp(`^${staying}\\s*${word}$`));

    await pressAgain(page);
    expect(line.sent).toBe(1);
    await expect(rows).toHaveCount(1);
  });
}

test('Unblock stays busy until the list has been read again', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  const others = [otherPlayer, thirdPlayer];
  const { line, rows, undo } = await twoOnTheList(page, player, others);
  const reads = await lineTo(page, '/api/v1/player-blocks', 'GET');
  reads.hold();
  const answered = page.waitForResponse((answer) => answer.request().method() === 'DELETE');
  await pressByKeyboard(page, undo.first());
  await answered;
  await expect.poll(() => reads.sent).toBeGreaterThan(0);

  await drawn(page);
  await expect.soft(undo.first()).toHaveAttribute('aria-busy', 'true');
  await pressAgain(page);
  expect(line.sent).toBe(1);
  reads.release();
  await expect(rows).toHaveCount(1);
});

test('Enter held down on Unblock sends once, and Tab held down still moves on', async ({
  page,
  player,
  otherPlayer,
  thirdPlayer,
}) => {
  const others = [otherPlayer, thirdPlayer];
  const { line, section, undo } = await twoOnTheList(page, player, others);
  line.lost = true;
  line.hold();
  await undo.first().focus();
  await page.keyboard.down('Enter');
  await expect(undo.first()).toHaveAttribute('aria-busy', 'true');
  line.release();
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(undo.first()).toBeFocused();
  await page.keyboard.down('Enter');
  await pause(page);
  await page.keyboard.up('Enter');
  expect(line.sent).toBe(1);

  await page.keyboard.down('Tab');
  await expect(undo.nth(1)).toBeFocused();
  await page.keyboard.down('Tab');
  await page.keyboard.up('Tab');
  await expect(undo.nth(1), 'a held Tab goes on').not.toBeFocused();
});

/** The report form on a message from the other player, open with a reason chosen. */
async function reportForm(page: Page, player: SeededPlayerSession, other: SeededPlayerSession) {
  const written = await other.request.post('/api/v1/messages', {
    data: { recipientId: player.userId, subject: 'Hay', content: 'The hay is in.' },
    headers: { 'X-CSRF-Token': other.csrfToken },
  });
  expect(written.status(), await written.text()).toBe(201);
  const line = await lineTo(page, /^\/api\/v1\/messages\/\d+\/report$/, 'POST');
  await page.goto('/messages', { waitUntil: 'domcontentloaded' });
  await page.getByText('Hay', { exact: true }).click();
  await pressByKeyboard(page, page.getByRole('button', { name: 'Report', exact: true }));
  const reason = page.getByRole('radio').first();
  await reason.check();
  const send = page.getByRole('button', { name: 'Send report' });
  const refusal = page.locator('.forum-report-form').getByRole('alert');
  const reported = page.locator('.forum-report-done');
  return { line, reason, send, refusal, reported };
}

test('a report keeps the keyboard through a failure and a send', async ({
  page,
  player,
  otherPlayer,
}) => {
  const { line, send, refusal, reported } = await reportForm(page, player, otherPlayer);

  line.lost = true;
  line.hold();
  await pressAndInsist(page, send);
  line.release();
  await expect(refusal).toBeVisible();
  await expect(send, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, send);
  line.release();
  await expect(send).toHaveCount(0);
  await restsHere(reported, 'focus after the send');
  await pressAgain(page);
  expect(line.sent).toBe(2);
});

for (const from of ['Send report', 'a reason'] as const) {
  test(`Enter held down on ${from} sends the report once`, async ({
    page,
    player,
    otherPlayer,
  }) => {
    const { line, reason, send, refusal } = await reportForm(page, player, otherPlayer);
    line.lost = true;
    line.hold();
    await (from === 'a reason' ? reason : send).focus();
    await page.keyboard.down('Enter');
    await expect(send).toHaveAttribute('aria-busy', 'true');
    line.release();
    await expect(refusal).toBeVisible();
    await page.keyboard.down('Enter');
    await pause(page);
    await page.keyboard.up('Enter');
    expect(line.sent).toBe(1);
  });
}
