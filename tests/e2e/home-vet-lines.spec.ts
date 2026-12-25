/**
 * Home names every horse that needs the vet, where a player can see it
 * (Equoria-iua97; Stacey, 2026-12-23: nobody swipes through horses). Only a real
 * browser can measure that.
 *
 * Old contract: a line above the horses for every player, and a "training story" on
 * each card that stayed inside it (Equoria-k219j). Q-DESK-1108 A: the lines are for a
 * player's first visits, Tonight's Care names the horses for everyone else, and the
 * cards carry no story, so its three cases went with it (Equoria-7ho8q.6.9).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import { seedOwnedHorses } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
/** Horses in Bad health; every second one is hungry too. */
const patients = Array.from({ length: 24 }, (_, i) => `Patient ${i + 1}`);

interface HorseTable {
  horse: {
    findUniqueOrThrow: (_args: object) => Promise<{ breedId: number }>;
    update: (_args: object) => Promise<unknown>;
  };
}

const test = base.extend<object, { player: SeededPlayerSession }>({
  player: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      const { horse } = (await loadE2ePrisma()) as HorseTable;
      const where = { id: player.starterHorseId };
      const { breedId } = await horse.findUniqueOrThrow({ where });
      // A healthy horse whose latest event is a training session: the rest
      // ended an hour ago, so the session was a week before that.
      const now = Date.now();
      await horse.update({
        where,
        data: {
          // The newest arrival leads the horses Home shows.
          createdAt: new Date(now + hourMs),
          trainingCooldown: new Date(now - hourMs),
          lastVettedDate: gameCalendarDate(new Date(now), -10),
          lastFedDate: new Date(now - 10 * dayMs),
          hungerSince: new Date(now - dayMs),
          lastGroomed: null,
          lastShod: null,
        },
      });
      // The list must not be read (and cached) until these are ill, so the
      // fixture's own look at it is left out; every name is checked on the page.
      const seeded = await seedOwnedHorses(
        player,
        patients.map((name) => ({ breedId, name, sex: 'mare' as const, age: 5 })),
        { requireHorseListVisibility: false }
      );
      for (const [i, { id }] of seeded.entries()) {
        const lastFedDate = i % 2 === 0 ? new Date(now - dayMs) : null;
        await horse.update({
          where: { id },
          data: { lastVettedDate: null, lastFedDate, hungerSince: lastFedDate },
        });
      }
      await use(player);
      await player.context.close();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  storageState: async ({ player }, use) => {
    await use(player.storageStatePath);
  },
});

async function expectEveryPatientInSight(page: Page) {
  const bar = page.getByRole('region', { name: 'Suggested next actions' });
  const lines = bar.locator('a[href^="/vet?horseId="]');
  await expect(lines).toHaveCount(patients.length);
  for (const name of patients) {
    await expect(bar.getByRole('link', { name: `${name} is in bad health` })).toBeVisible();
  }

  const problems = await lines.evaluateAll((links) =>
    links.flatMap((link) => {
      const box = link.getBoundingClientRect();
      const found: string[] = [];
      if (box.left < 0 || box.right > document.documentElement.clientWidth) found.push('off side');
      if (box.height < 44 || box.width < 44) found.push(`${box.width}x${box.height} px`);
      for (let node = link.parentElement; node; node = node.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(node).overflowX)) {
          if (node.scrollWidth > node.clientWidth) found.push('inside a sideways scroller');
        }
      }
      return found.length > 0 ? [`${link.textContent}: ${found.join(', ')}`] : [];
    })
  );
  expect(problems).toEqual([]);
}

const screens = [
  { width: 1440, height: 900, tallest: 260 },
  { width: 390, height: 844, tallest: 800 },
  { width: 320, height: 568, tallest: 1000 },
];

for (const { width, height, tallest } of screens) {
  test(`at ${width} px a player on the first day sees every horse that needs the vet, without swiping`, async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem('equoria-day1', '1'));
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Getting Started' })).toBeVisible();
    await expectEveryPatientInSight(page);

    // Compact: the names share rows, so the horses are not pushed far down.
    const tops = await page
      .getByRole('region', { name: 'Suggested next actions' })
      .locator('a[href^="/vet?horseId="]')
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect()))
      .then((boxes) => boxes.map((box) => [box.top, box.bottom]).flat());
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(tallest);
  });

  test(`at ${width} px Tonight's Care names every one to everyone else`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByTestId('horse-card').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Suggested next actions' })).toHaveCount(0);
    if (width < 1200) await page.getByRole('button', { name: /Fed/ }).click();
    const care =
      width < 1200
        ? page.getByRole('dialog', { name: "Tonight's Care" })
        : page.getByRole('complementary', { name: "Tonight's Care" });
    for (const name of patients) {
      await expect(care.locator('.care-row').getByText(name, { exact: true })).toBeAttached();
    }
    const sideways = await care.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(sideways).toBeLessThanOrEqual(0);
  });
}
