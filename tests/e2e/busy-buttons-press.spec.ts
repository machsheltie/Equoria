/**
 * The bank, a stat point, a Hall of Fame nomination, a message to the stewards and a
 * steward's change to a post: the keyboard keeps its place while the button is busy and after the answer
 * (Equoria-r4j5y, slice 4). The server and its answers are real; see
 * fixtures/keyboardPlayers.ts.
 */
import { randomUUID } from 'crypto';
import { expect, type Page } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { drawn, lineTo, pressAndInsist, test } from './fixtures/keyboardPlayers';
import type { SeededPlayerSession } from './fixtures/seededPlayer';
import { seedOwnedHorses } from './fixtures/ownedHorses';

type Prisma = {
  horse: {
    update: (_args: object) => Promise<unknown>;
    findUniqueOrThrow: (_args: object) => Promise<{ breedId: number }>;
  };
  user: { update: (_args: object) => Promise<unknown> };
  staffTrustedDevice: { create: (_args: object) => Promise<unknown> };
  forumThread: { create: (_args: object) => Promise<{ id: number; posts: { id: number }[] }> };
};
const database = async () => (await loadE2ePrisma()) as unknown as Prisma;

/** A thread of four posts by another player, open in the browser of a moderator who checked in. */
async function openAsModerator(page: Page, player: SeededPlayerSession, writerId: string) {
  const { forumThread, staffTrustedDevice, user } = await database();
  await user.update({ where: { id: player.userId }, data: { role: 'moderator' } });
  // Signed in again, so the session carries the role.
  const login = await player.request.post('/api/v1/auth/login', {
    data: { email: player.email, password: 'Password123!' },
  });
  expect(login.status(), 'the moderator signs in again').toBe(200);
  await page.context().addCookies(await player.context.cookies());
  const { hashDeviceToken, staffDeviceCookie, trustedDeviceTtlMs } =
    await import('../../backend/modules/staff/services/staffCheckinService.mjs');
  const token = `${randomUUID()}${randomUUID()}`;
  await staffTrustedDevice.create({
    data: {
      userId: player.userId,
      tokenHash: hashDeviceToken(token),
      expiresAt: new Date(Date.now() + trustedDeviceTtlMs),
    },
  });
  await page
    .context()
    .addCookies([
      { name: staffDeviceCookie, value: token, domain: 'localhost', path: '/', httpOnly: true },
    ]);
  const words = ['Show me your foals', 'Mine is a bay', 'Mine is grey', 'Mine is a roan'];
  const thread = await forumThread.create({
    data: {
      section: 'general',
      title: `Spring foals ${Date.now()}`,
      authorId: writerId,
      posts: {
        create: words.map((content, at) => ({
          authorId: writerId,
          content,
          createdAt: new Date(Date.now() - 60_000 * (words.length - at)),
        })),
      },
    },
    include: { posts: { orderBy: { createdAt: 'asc' } } },
  });
  await page.goto(`/message-board/${thread.id}`, { waitUntil: 'domcontentloaded' });
  const cards = thread.posts.map(({ id }) => page.getByTestId(`post-${id}`));
  const openTools = async (at: number) => {
    await cards[at].getByRole('button', { name: 'Moderate' }).click();
    await cards[at].getByLabel(/Reason/).fill('Tidied');
  };
  return { threadId: thread.id, cards, openTools };
}

/** The roll of stewards is shared by every player in the run. */
const backToPlayer = async ({ userId }: SeededPlayerSession) =>
  (await database()).user.update({ where: { id: userId }, data: { role: 'user' } });

test('collecting pay keeps the keyboard through a failure, then rests on the pay line', async ({
  page,
}) => {
  const line = await lineTo(page, '/api/v1/bank/claim', 'POST');
  await page.goto('/bank', { waitUntil: 'domcontentloaded' });
  const button = page.getByTestId('claim-button');
  await expect(button).toBeEnabled();

  line.lost = true;
  line.hold();
  await pressAndInsist(page, button);
  line.release();
  await expect(button).not.toHaveAttribute('aria-busy');
  await expect(button, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressAndInsist(page, button);
  line.release();
  await expect(page.getByText(/Come back next week/)).toBeFocused();
  expect(line.sent).toBe(2);
});

test('collecting pay with the connection gone rests on the line that says so', async ({ page }) => {
  const claim = await lineTo(page, '/api/v1/bank/claim', 'POST');
  const status = await lineTo(page, '/api/v1/bank/claim-status', 'GET');
  await page.goto('/bank', { waitUntil: 'domcontentloaded' });
  const button = page.getByTestId('claim-button');
  await expect(button).toBeEnabled();

  claim.lost = true;
  status.lost = true;
  claim.hold();
  await pressAndInsist(page, button);
  claim.release();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(button).toBeDisabled();
  await drawn(page);
  await expect(page.getByText('We couldn’t check your pay.')).toBeFocused();
  expect(claim.sent).toBe(1);
});

test('the last stat point is sent once, however slowly the points are read again', async ({
  page,
  player,
}) => {
  const horseId = player.starterHorseId;
  const { horse } = await database();
  await horse.update({ where: { id: horseId }, data: { availableStatPoints: 1 } });
  const line = await lineTo(page, `/api/v1/horses/${horseId}/allocate-stat`, 'POST');
  const points = await lineTo(page, `/api/v1/horses/${horseId}/xp`, 'GET');
  await page.goto(`/horses/${horseId}/allocate-stats`, { waitUntil: 'domcontentloaded' });
  const button = page.getByRole('button', { name: 'Allocate', exact: true });
  await expect(button).toBeVisible();

  const read = points.sent;
  points.hold();
  await pressAndInsist(page, button);
  await expect.poll(() => points.sent, 'the points are asked for again').toBeGreaterThan(read);
  await drawn(page);
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Enter');
  points.release();
  await expect(button).toHaveCount(0);
  await expect(page.getByText(/ is now \d+/)).toBeFocused();
  expect(line.sent).toBe(1);
});

test('saving changed words rests on Moderate, and a held Enter does not open it again', async ({
  page,
  player,
  otherPlayer,
}) => {
  try {
    const { cards, openTools } = await openAsModerator(page, player, otherPlayer.userId);
    const line = await lineTo(page, /\/staff\/forum\/posts\/\d+\/edit$/, 'POST');
    const moderate = cards[1].getByRole('button', { name: 'Moderate' });
    const save = cards[1].getByRole('button', { name: 'Save edit' });

    await openTools(1);
    await cards[1].getByLabel('Post', { exact: true }).fill('Mine is a bay colt');
    line.hold();
    await pressAndInsist(page, save);
    line.release();
    await expect(cards[1].locator('p', { hasText: 'Mine is a bay colt' })).toBeVisible();
    await drawn(page);
    await expect(moderate, 'focus once the new words are shown').toBeFocused();
    expect(line.sent).toBe(1);

    await openTools(1);
    await cards[1].getByLabel('Post', { exact: true }).fill('Mine is a bay filly');
    await save.focus();
    await page.keyboard.down('Enter');
    await expect(cards[1].locator('p', { hasText: 'Mine is a bay filly' })).toBeVisible();
    // The key is still down: the browser sends it again and again.
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await drawn(page);
    await expect(moderate, 'focus after the held Enter').toBeFocused();
    await expect(save).toHaveCount(0);
    expect(line.sent).toBe(2);
  } finally {
    await backToPlayer(player);
  }
});

test('removing a post is busy until the thread is read again, then rests on the post beside it', async ({
  page,
  player,
  otherPlayer,
}) => {
  try {
    const { threadId, cards, openTools } = await openAsModerator(page, player, otherPlayer.userId);
    const line = await lineTo(page, /\/staff\/forum\/posts\/\d+\/remove$/, 'POST');
    const thread = await lineTo(page, `/api/v1/forum/threads/${threadId}`, 'GET');
    const writer = (at: number) => cards[at].getByText(otherPlayer.username, { exact: true });
    const remove = (at: number) => cards[at].getByRole('button', { name: 'Remove post' });

    await openTools(1);
    thread.hold();
    await pressAndInsist(page, remove(1));
    await expect.poll(() => thread.sent, 'the thread is asked for again').toBeGreaterThan(0);
    await drawn(page);
    await expect(remove(1)).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Enter');
    thread.release();
    await expect(cards[1]).toHaveCount(0);
    await drawn(page);
    await expect(writer(2), 'focus on the post now in its place').toBeFocused();
    expect(line.sent).toBe(1);

    await openTools(3);
    line.hold();
    await pressAndInsist(page, remove(3));
    line.release();
    await expect(cards[3]).toHaveCount(0);
    await drawn(page);
    await expect(writer(2), 'focus on the post before the last one').toBeFocused();
    expect(line.sent).toBe(2);
  } finally {
    await backToPlayer(player);
  }
});

test('spending stat points keeps the keyboard, then rests on what changed', async ({
  page,
  player,
}) => {
  const horseId = player.starterHorseId;
  const { horse } = await database();
  await horse.update({ where: { id: horseId }, data: { availableStatPoints: 2 } });
  const line = await lineTo(page, `/api/v1/horses/${horseId}/allocate-stat`, 'POST');
  await page.goto(`/horses/${horseId}/allocate-stats`, { waitUntil: 'domcontentloaded' });
  const button = page.getByRole('button', { name: 'Allocate', exact: true });

  line.hold();
  await pressAndInsist(page, button);
  line.release();
  await expect(page.getByText(/ is now \d+/)).toBeVisible();
  await expect(button).not.toHaveAttribute('aria-busy');
  await expect(button, 'focus while another point is ready').toBeFocused();
  expect(line.sent).toBe(1);

  line.hold();
  await pressAndInsist(page, button);
  line.release();
  await expect(button).toHaveCount(0);
  await expect(page.getByText(/ is now \d+/), 'focus after the last point').toBeFocused();
  expect(line.sent).toBe(2);
});

test('nominating keeps the keyboard, then rests on what replaced the button', async ({
  page,
  player,
}) => {
  const { horse } = await database();
  const { breedId } = await horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  const name = `Lantern ${Date.now()}`;
  const [retired] = await seedOwnedHorses(player, [{ breedId, name, sex: 'mare', age: 22 }], {
    requireHorseListVisibility: false,
  });
  const line = await lineTo(page, '/api/v1/hall-of-fame/nominations', 'POST');
  await page.goto(`/horses/${retired.id}`, { waitUntil: 'domcontentloaded' });
  const button = page.getByRole('button', { name: 'Nominate horse to the Hall of Fame' });

  line.hold();
  await pressAndInsist(page, button);
  line.release();
  await expect(page.getByText(`${name} has been nominated to the Hall of Fame.`)).toBeFocused();
  expect(line.sent).toBe(1);
});

test('a message to the stewards keeps the keyboard, then rests on the line that says it went', async ({
  page,
  otherPlayer,
}) => {
  const { user } = await database();
  await user.update({ where: { id: otherPlayer.userId }, data: { role: 'moderator' } });
  try {
    const line = await lineTo(page, '/api/v1/messages', 'POST');
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: `Message ${otherPlayer.username}` }).click();
    await page.getByRole('textbox').fill('My horse is stuck.');
    const button = page.getByRole('button', { name: 'Send message' });

    line.hold();
    await pressAndInsist(page, button);
    line.release();
    await expect(page.getByText(/Your message has gone to/)).toBeFocused();
    expect(line.sent).toBe(1);
  } finally {
    // The roll of stewards is shared by every player in the run.
    await user.update({ where: { id: otherPlayer.userId }, data: { role: 'user' } });
  }
});
