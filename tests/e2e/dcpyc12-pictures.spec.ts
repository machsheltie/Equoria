/** Throwaway (probe branch only): pictures of the Training Grounds from the real game. */
import { test, expect, type Page } from '@playwright/test';
import { createAuthedSession } from './helpers/api';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const isToday = process.env.LOOK === 'today';
const barn: [string, string, 'mare' | 'stallion', number, number][] = [
  // name, breed, sex, age, first standing
  ['Copper Lantern', 'American Saddlebred', 'mare', 7, 147],
  ['Winter Wren', 'Arabian', 'mare', 5, 62],
  ['Harbor Light', 'Thoroughbred', 'stallion', 6, 113],
  ['Juniper Lane', 'Morgan', 'mare', 9, 88],
  ['Midnight Ferry', 'Friesian', 'stallion', 4, 24],
  ['Sweet Clover', 'American Quarter Horse', 'mare', 11, 205],
];
const others = ['Marigold', 'Old Tobias', 'Pebble Creek', 'Sunday Best', 'Tansy', 'Little Owl'];
const trainers = [
  ['Owen', 'Hale'],
  ['Mara', 'Whitlock'],
];

// One go: a second would meet the rows the first one left in the database.
test.describe.configure({ retries: 0 });
test.setTimeout(240_000);

test('pictures', async ({ browser, page }) => {
  const session = await createAuthedSession(browser);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma = (await loadE2ePrisma()) as any;
  const ids: number[] = [];
  let userId = '';
  const trainerIds: number[] = [];
  for (const [name, breedName, sex, age, standing] of barn) {
    const breed =
      (await prisma.breed.findFirst({ where: { name: breedName } })) ??
      (await prisma.breed.findFirst({ where: { name: { contains: breedName } } }));
    const horse = await seedOwnedHorse(
      session,
      { breedId: breed.id, name, sex, age },
      { requireHorseListVisibility: false }
    );
    ids.push(horse.id);
    await markHorseFedTwoDaysAgo(horse.id);
    await prisma.horse.update({
      where: { id: horse.id },
      data: {
        lastVettedDate: new Date(),
        lastShod: new Date(),
        lastFedDate: new Date(),
        disciplineScores: {
          saddleseat: standing,
          fineHarness: Math.round(standing * 0.8),
          dressage: Math.round(standing * 0.5),
          westernPleasure: 20,
        },
      },
    });
    userId ||= (await prisma.horse.findUnique({ where: { id: horse.id } })).userId;
  }
  for (const [firstName, lastName] of trainers) {
    const trainer = await prisma.trainer.create({
      data: {
        firstName,
        lastName,
        personality: 'focused',
        speciality: 'Saddleseat',
        starLevel: 'novice',
        userId,
      },
    });
    trainerIds.push(trainer.id);
  }
  // The last horse has no trainer.
  for (const [index, horseId] of ids.slice(0, -1).entries()) {
    await prisma.trainerAssignment.create({
      data: { trainerId: trainerIds[index === 0 ? 0 : 1], horseId, userId },
    });
  }
  // Horses other specs left behind get ordinary names, or go.
  const left = await prisma.horse.findMany({
    where: { userId, id: { notIn: ids } },
    orderBy: { id: 'asc' },
  });
  for (const [index, horse] of left.entries()) {
    await prisma.horse.update({
      where: { id: horse.id },
      data: others[index] ? { name: others[index] } : { userId: null },
    });
  }
  // Shows the first three horses are entered in, over the next days.
  const day = 86_400_000;
  const enter = async (horse: number, discipline: string, level: number, days: number) => {
    const show = await prisma.show.create({
      data: {
        name: `${discipline} Evening ${horse}-${level}-${days}`,
        discipline,
        levelMin: level,
        levelMax: level,
        entryFee: 50,
        prize: 500,
        runDate: new Date(Date.now() + days * day),
        status: 'open',
        openDate: new Date(),
        closeDate: new Date(Date.now() + days * day),
      },
    });
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: ids[horse], userId, feePaid: 50 },
    });
  };
  await enter(0, 'Saddleseat', 3, 2);
  await enter(0, 'Saddleseat', 3, 4);
  await enter(0, 'Fine Harness', 3, 3);
  await enter(1, 'Dressage', 1, 3);
  await enter(2, 'Saddleseat', 3, 5);
  await prisma.user.update({ where: { id: userId }, data: { money: 12_480 } });

  const look = isToday ? 'today' : 'new';
  // The page keeps reading, so the network is never idle: wait for what is drawn instead.
  const shot = async (at: Page, name: string) => {
    await expect(at.locator('.animate-spin')).toHaveCount(0, { timeout: 20000 });
    const missing = await at.evaluate(async () => {
      await document.fonts.ready;
      // Every picture drawn, the painted backgrounds included, has arrived.
      const sources = new Set<string>();
      for (const element of document.querySelectorAll('*')) {
        const painted = getComputedStyle(element).backgroundImage;
        for (const found of painted.matchAll(/url\("([^"]+)"\)/g)) sources.add(found[1]);
      }
      for (const image of document.images) sources.add(image.currentSrc || image.src);
      const lost: string[] = [];
      await Promise.all(
        [...sources].filter(Boolean).map((source) => {
          const image = new Image();
          image.src = source;
          return image.decode().catch(() => lost.push(source));
        })
      );
      return lost;
    });
    if (missing.length) console.log(`${name}: pictures not drawn: ${missing.join(' ')}`);
    await at.waitForTimeout(900);
    await at.screenshot({ path: `shots/${look}-${name}.png`, animations: 'disabled' });
  };
  /** The foot of the page, where the game's mark stands. */
  const foot = async (at: Page, name: string) => {
    await at.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot(at, name);
    await at.evaluate(() => window.scrollTo(0, 0));
  };
  const sizes = [
    ['computer', 1366, 768],
    ['phone', 390, 844],
  ] as const;

  for (const [index, [size, width, height]] of sizes.entries()) {
    await page.setViewportSize({ width, height });
    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('training-page')).toBeVisible({ timeout: 20000 });
    // The rows: the first of the barn may have trained in the first round.
    await expect(page.getByText('Winter Wren').first()).toBeVisible({ timeout: 20000 });
    if (!isToday && size === 'computer') {
      await expect(page.getByRole('button', { name: /^Train .+ for \d/ }).first()).toBeEnabled({
        timeout: 20000,
      });
    }
    await shot(page, `${size}-ready`);
    await foot(page, `${size}-foot`);
    if (isToday) continue;

    const open = async (name: string) => {
      const row = page
        .getByRole('list', { name: 'Horses' })
        .getByRole('button', { name: new RegExp(name) });
      await row.click();
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    };
    // The refusal: the trainer has gained a star since the page was read.
    await open('Copper Lantern');
    await expect(
      page.getByRole('button', { name: /^Train Copper Lantern in Saddleseat for \d/ })
    ).toBeEnabled({ timeout: 20000 });
    await shot(page, `${size}-horse`);
    const saddleseat = page.getByRole('button', { name: /^Train Copper Lantern in Saddleseat/ });
    await expect(saddleseat).toBeEnabled();
    await prisma.trainer.update({
      where: { id: trainerIds[0] },
      data: { starLevel: index === 0 ? 'intermediate' : 'advanced' },
    });
    await saddleseat.click();
    await expect(
      page.getByText('The price changed. The button shows the new price.')
    ).toBeVisible();
    await shot(page, `${size}-refused`);

    // One trained, with its result.
    const trained = index === 0 ? 'Harbor Light' : 'Juniper Lane';
    if (size === 'phone') await page.getByRole('button', { name: /Back to horses/ }).click();
    await open(trained);
    const lesson = page.getByRole('button', {
      name: new RegExp(`^Train ${trained} in Saddleseat for \\d`),
    });
    await expect(lesson).toBeEnabled({ timeout: 20000 });
    await page.waitForTimeout(700);
    await lesson.click();
    await expect(page.getByText(new RegExp(`^${trained} · Saddleseat · `))).toBeVisible();
    await shot(page, `${size}-trained`);
    if (size === 'computer') {
      // The keyboard's way back to the list, seen only while it has focus.
      await page.keyboard.press('Shift+Tab');
      await expect(page.getByRole('button', { name: /Back to horses/ })).toBeFocused();
      await shot(page, `${size}-way-back`);
      // A pick takes the last line's words away: the list must not move under the pointer.
      const list = page.getByRole('list', { name: 'Horses' });
      const before = (await list.boundingBox())!.y;
      await open('Winter Wren');
      expect((await list.boundingBox())!.y).toBe(before);
      await shot(page, `${size}-after-pick`);
    }
    await page.getByRole('button', { name: /^Trained \d+$/ }).click();
    await expect(
      page.getByRole('list', { name: 'Horses' }).getByRole('button').first()
    ).toBeVisible();
    // Trained today: each row carries the date, so none reads as ready today.
    await expect(
      page.getByRole('list', { name: 'Horses' }).getByRole('button', { name: new RegExp(trained) })
    ).toContainText(/Ready \w{3}, \w{3} \d{1,2} · /);
    await shot(page, `${size}-trained-list`);
    if (size === 'phone') {
      await open(trained);
      await shot(page, `${size}-trained-horse`);
    }
  }
  await session.context.close();
});
