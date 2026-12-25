/**
 * One trainer, many horses, in a real browser (Equoria-sriba; owner ruling 2026-12-25,
 * chat-1225-trainers: "Trainers shouldnt only be able to train one horse").
 *
 * A player hires one trainer, gives them two horses from My Trainers, sees both listed and
 * removes one. A second trainer takes six, where only a browser can say what matters: the
 * fifth row shows in part, so the list is plainly longer than it looks (phones and Macs hide
 * the scrollbar), and the keyboard reaches the last row.
 *
 * The player, the hires, the assignments and the page are real. No player route makes a horse
 * with a chosen name and age, so the extra horses come from fixtures/ownedHorses.ts, before
 * any page has read this player's horse list.
 */

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { csrfMutate } from './helpers/api';
import { seedOwnedHorses, type SeededHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

type Stable = { player: SeededPlayerSession; horses: SeededHorse[] };

const test = base.extend<object, { stable: Stable }>({
  stable: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      try {
        const breeds = await player.request.get('/api/v1/breeds');
        expect(breeds.ok(), `GET /api/v1/breeds: ${await breeds.text()}`).toBe(true);
        const breedId = (await breeds.json()).data[0].id as number;
        const stamp = Date.now();
        const horses = await seedOwnedHorses(
          player,
          ['Juniper', 'Comet', 'Willow', 'Ember', 'Sable', 'Marigold'].map((name) => ({
            breedId,
            name: `${name} ${stamp}`,
            sex: 'mare' as const,
            age: 5,
          }))
        );
        await use({ player, horses });
      } finally {
        await player.context.close();
      }
    },
    { scope: 'worker' },
  ],
  storageState: async ({ stable }, use) => {
    await use(stable.player.storageStatePath);
  },
});

async function hireTrainer(player: SeededPlayerSession): Promise<number> {
  const market = await player.request.get('/api/v1/trainers/marketplace');
  expect(market.ok(), `GET trainers marketplace: ${await market.text()}`).toBe(true);
  const marketplaceId = (await market.json()).data?.trainers?.[0]?.marketplaceId;
  expect(marketplaceId, 'the trainer marketplace must offer someone').toBeTruthy();
  const hired = await csrfMutate(player, 'POST', '/api/v1/trainers/marketplace/hire', {
    marketplaceId,
  });
  expect(hired.ok(), `hire a trainer: ${await hired.text()}`).toBe(true);
  return (await hired.json()).data.trainer.id as number;
}

async function horsesOf(player: SeededPlayerSession, trainerId: number): Promise<number[]> {
  const res = await player.request.get('/api/v1/trainers/assignments');
  expect(res.ok(), `GET trainer assignments: ${await res.text()}`).toBe(true);
  const rows = (await res.json()).data as Array<{ trainerId: number; horseId: number }>;
  return rows
    .filter((row) => row.trainerId === trainerId)
    .map((row) => row.horseId)
    .sort((a, b) => a - b);
}

async function openMyTrainers(page: Page, trainerId: number): Promise<Locator> {
  await page.goto('/trainers', { waitUntil: 'domcontentloaded' });
  const card = page.getByTestId(`trainer-card-${trainerId}`);
  await expect(card).toBeVisible({ timeout: 20_000 });
  return card;
}

/** Give the trainer on this card a horse, through the picker, as a player does. */
async function assignFromCard(page: Page, trainerId: number, horse: SeededHorse): Promise<void> {
  await page.getByTestId(`assign-button-${trainerId}`).click();
  const picker = page.getByTestId('horse-picker-modal');
  const assigned = page.waitForResponse(
    (resp) =>
      resp.url().includes('/api/v1/trainers/assignments') && resp.request().method() === 'POST'
  );
  await picker.getByRole('button', { name: new RegExp(horse.name) }).click();
  expect((await assigned).status()).toBe(201);
  await expect(picker).toHaveCount(0);
}

test.describe('One trainer, many horses (Equoria-sriba)', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('two horses are assigned from My Trainers, both listed, and one is removed', async ({
    page,
    stable,
  }) => {
    const [first, second] = stable.horses;
    const trainerId = await hireTrainer(stable.player);
    const card = await openMyTrainers(page, trainerId);

    await assignFromCard(page, trainerId, first);
    await expect(card.getByText(first.name)).toBeVisible();
    await assignFromCard(page, trainerId, second);
    await expect(card.getByText(second.name)).toBeVisible();
    await expect(card.getByText(first.name)).toBeVisible();
    expect(await horsesOf(stable.player, trainerId)).toEqual(
      [first.id, second.id].sort((a, b) => a - b)
    );

    await card.getByRole('button', { name: `Unassign trainer from ${first.name}` }).click();
    await page.getByRole('button', { name: 'Remove Trainer' }).click();

    await expect(card.getByText(first.name)).toHaveCount(0);
    await expect(card.getByText(second.name)).toBeVisible();
    expect(await horsesOf(stable.player, trainerId)).toEqual([second.id]);
  });

  test('with six horses the next row shows in part and the keyboard reaches the last', async ({
    page,
    stable,
  }) => {
    const trainerId = await hireTrainer(stable.player);
    for (const horse of stable.horses) {
      const res = await csrfMutate(stable.player, 'POST', '/api/v1/trainers/assignments', {
        trainerId,
        horseId: horse.id,
      });
      expect(res.status(), await res.text()).toBe(201);
    }

    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const card = await openMyTrainers(page, trainerId);
      await expect(card.getByRole('heading', { name: '6 Assigned Horses' })).toBeVisible();

      const list = card.locator('.trainer-horses');
      const rows = list.locator(':scope > div');
      await expect(rows).toHaveCount(6);
      const listBox = (await list.boundingBox())!;
      const fifth = (await rows.nth(4).boundingBox())!;
      const shownOfFifth = listBox.y + listBox.height - fifth.y;
      // Enough of it to read as a row, and not all of it.
      expect(shownOfFifth, `at ${width}px`).toBeGreaterThanOrEqual(16);
      expect(shownOfFifth, `at ${width}px`).toBeLessThan(fifth.height);

      const removes = list.getByRole('button', { name: /^Unassign trainer from / });
      await removes.first().focus();
      for (let step = 0; step < 5; step += 1) {
        await page.keyboard.press('Tab');
      }
      await expect(removes.last()).toBeFocused();
      const last = (await rows.last().boundingBox())!;
      const scrolled = (await list.boundingBox())!;
      expect(last.y + last.height / 2, `at ${width}px`).toBeLessThanOrEqual(
        scrolled.y + scrolled.height
      );
    }
  });
});
