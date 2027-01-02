/**
 * The bank, a stat point, a Hall of Fame nomination, a message to the stewards, a
 * steward's change to a post, pay, training, a stud fee and a listing: the keyboard has
 * its place after the answer (Equoria-r4j5y, slices 4 and 5). The server and its answers are real; see
 * fixtures/keyboardPlayers.ts.
 */
import { randomUUID } from 'crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { drawn, lineTo, pressAndInsist, pressByKeyboard, test } from './fixtures/keyboardPlayers';
import type { SeededPlayerSession } from './fixtures/seededPlayer';
import { seedOwnedHorses } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { makeHorseReadyToTrain, removeFixtureTrainer } from './fixtures/trainingReadiness';
import { csrfMutate } from './helpers/api';
import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../backend/utils/gameTime.mjs';

type Prisma = {
  horse: {
    update: (_args: object) => Promise<unknown>;
    findUniqueOrThrow: (_args: object) => Promise<{ breedId: number }>;
  };
  user: { update: (_args: object) => Promise<unknown> };
  groomEngagement: { updateMany: (_args: object) => Promise<unknown> };
  groomSalaryPayment: { updateMany: (_args: object) => Promise<unknown> };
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

// Slice 5: these buttons are off while they are busy, so the keyboard comes back once the
// answer is in.

/** Press by keyboard, then try to press again while the button is off. */
async function pressWhileOff(page: Page, button: Locator) {
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await button.dispatchEvent('click');
}

/** A groom the player has hired, last paid a week ago, so this week's pay is due. */
async function groomToPay(player: SeededPlayerSession): Promise<number> {
  const offers = await player.request.get('/api/v1/groom-marketplace');
  const marketplaceId = (await offers.json()).data.grooms[0].marketplaceId;
  const hired = await csrfMutate(player, 'POST', '/api/v1/groom-marketplace/hire', {
    marketplaceId,
  });
  expect(hired.ok(), await hired.text()).toBe(true);
  const groomId = (await hired.json()).data.groom.id as number;
  const lastWeek = startOfGameDayIndex(gameDayIndex(startOfGameWeek(new Date(), 0)) - 7);
  const { groomEngagement, groomSalaryPayment } = await database();
  await groomEngagement.updateMany({ where: { groomId }, data: { startedAt: lastWeek } });
  await groomSalaryPayment.updateMany({
    where: { groomId },
    data: { paymentDate: lastWeek, createdAt: lastWeek, weekKey: gameDateKey(lastWeek) },
  });
  return groomId;
}

test('paying a groom comes back to the button, then rests on "Paid this week"', async ({
  page,
  player,
}) => {
  const groomId = await groomToPay(player);
  const line = await lineTo(page, `/api/v1/groom-salaries/grooms/${groomId}/pay`, 'POST');
  await page.goto('/staff', { waitUntil: 'domcontentloaded' });
  const button = page.getByTestId(`pay-groom-${groomId}`);
  await expect(button).toBeEnabled();

  line.lost = true;
  line.hold();
  await pressWhileOff(page, button);
  line.release();
  await expect(button, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressWhileOff(page, button);
  line.release();
  const paid = page.getByTestId(`staff-groom-${groomId}`).getByText('Paid this week');
  await expect(paid).toBeFocused();
  expect(line.sent).toBe(2);
});

test('two grooms paid in a row: the keyboard rests where the second one was paid', async ({
  page,
  player,
}) => {
  const { user } = await database();
  await user.update({ where: { id: player.userId }, data: { money: 50_000 } });
  const grooms = [await groomToPay(player), await groomToPay(player)];
  const lines: Awaited<ReturnType<typeof lineTo>>[] = [];
  for (const id of grooms) {
    lines.push(await lineTo(page, `/api/v1/groom-salaries/grooms/${id}/pay`, 'POST'));
  }
  await page.goto('/staff', { waitUntil: 'domcontentloaded' });
  const buttons = grooms.map((id) => page.getByTestId(`pay-groom-${id}`));
  await expect(buttons[0]).toBeEnabled();
  await expect(buttons[1]).toBeEnabled();

  lines[0].lost = true;
  lines.forEach((line) => line.hold());
  await pressWhileOff(page, buttons[0]);
  await pressWhileOff(page, buttons[1]);

  // The first is refused while the second is on its way: one more Enter must not pay it.
  lines[0].release();
  await expect(buttons[0]).toBeEnabled();
  await drawn(page);
  await expect(buttons[0]).not.toBeFocused();
  await page.keyboard.press('Enter');

  lines[1].release();
  const paid = page.getByTestId(`staff-groom-${grooms[1]}`).getByText('Paid this week');
  await expect(paid).toBeFocused();
  expect(lines.map(({ sent }) => sent)).toEqual([1, 1]);
});

test('paying a groom by mouse draws no outline', async ({ page, player }) => {
  const groomId = await groomToPay(player);
  await page.goto('/staff', { waitUntil: 'domcontentloaded' });
  await page.getByTestId(`pay-groom-${groomId}`).click();
  const paid = page.getByTestId(`staff-groom-${groomId}`).getByText('Paid this week');
  await expect(paid).toBeFocused();
  expect(await paid.evaluate((line) => line.matches(':focus-visible'))).toBe(false);
});

test('training comes back to Train, then rests on the status line', async ({ page, player }) => {
  const horseId = player.starterHorseId;
  await markHorseFedTwoDaysAgo(horseId);
  const trainerId = await makeHorseReadyToTrain(horseId);
  try {
    const line = await lineTo(page, '/api/v1/training/train', 'POST');
    await page.goto(`/horses/${horseId}?tab=training`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /select dressage/i }).click();
    const button = page.getByTestId('train-button');

    line.lost = true;
    line.hold();
    await pressWhileOff(page, button);
    line.release();
    await expect(button, 'focus after the failure').toBeFocused();
    expect(line.sent).toBe(1);

    line.lost = false;
    line.hold();
    await pressWhileOff(page, button);
    line.release();
    const status = page.getByTestId('training-status-line');
    await expect(status).toContainText('Next training available');
    await expect(status).toBeFocused();
    expect(line.sent).toBe(2);
  } finally {
    await removeFixtureTrainer(trainerId);
  }
});

test('saving a stud fee comes back to Save, and a refused one to the fee', async ({
  page,
  player,
}) => {
  const { horse } = await database();
  const { breedId } = await horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  const [stallion] = await seedOwnedHorses(
    player,
    [{ breedId, name: `Orchard ${Date.now()}`, sex: 'stallion', age: 6 }],
    { requireHorseListVisibility: false }
  );
  await horse.update({
    where: { id: stallion.id },
    data: { studStatus: 'At Public Stud', studFee: 500 },
  });
  const line = await lineTo(page, `/api/v1/horses/${stallion.id}/stud-listing`, 'POST');
  await page.goto(`/horses/${stallion.id}?tab=stud-sale`, { waitUntil: 'domcontentloaded' });
  const fee = page.getByLabel('Stud fee (EQ)');
  const save = page.getByRole('button', { name: /^Sav/ });

  await fee.fill('600');
  line.lost = true;
  line.hold();
  await pressWhileOff(page, save);
  line.release();
  await expect(fee, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressWhileOff(page, save);
  line.release();
  await expect(page.getByText(/stands at Public Stud for 600 EQ/)).toBeVisible();
  await expect(save, 'focus after the save').toBeFocused();
  expect(line.sent).toBe(2);
});

test('a listing rests on the price when refused, and on what opened the window when made', async ({
  page,
  player,
}) => {
  const horseId = player.starterHorseId;
  const line = await lineTo(page, '/api/v1/marketplace/list', 'POST');
  await page.goto(`/horses/${horseId}`, { waitUntil: 'domcontentloaded' });
  await pressByKeyboard(page, page.getByTestId('action-list-for-sale'));
  const price = page.getByLabel('Price (EQ)');
  await price.fill('500');
  const confirm = page.getByRole('button', { name: /^(Confirm|Listing)/ });

  line.lost = true;
  line.hold();
  await pressWhileOff(page, confirm);
  line.release();
  await expect(price, 'focus after the failure').toBeFocused();
  expect(line.sent).toBe(1);

  line.lost = false;
  line.hold();
  await pressWhileOff(page, confirm);
  line.release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The button that opened the window; listing the horse has turned it into Delist.
  await expect(page.getByTestId('action-delist')).toBeFocused();
  expect(line.sent).toBe(2);
});
