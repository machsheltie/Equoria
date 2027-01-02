/**
 * The bank, a stat point, a Hall of Fame nomination and a message to the stewards:
 * the keyboard keeps its place while the button is busy and after the answer
 * (Equoria-r4j5y, slice 4). The server and its answers are real; see
 * fixtures/keyboardPlayers.ts.
 */
import { expect } from '@playwright/test';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';
import { lineTo, pressAndInsist, test } from './fixtures/keyboardPlayers';
import { seedOwnedHorses } from './fixtures/ownedHorses';

type Prisma = {
  horse: {
    update: (_args: object) => Promise<unknown>;
    findUniqueOrThrow: (_args: object) => Promise<{ breedId: number }>;
  };
  user: { update: (_args: object) => Promise<unknown> };
};
const database = async () => (await loadE2ePrisma()) as unknown as Prisma;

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
