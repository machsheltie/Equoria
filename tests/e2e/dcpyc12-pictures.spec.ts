/** Throwaway (probe branch only): pictures of the Training Grounds from the real game. */
import { test, expect, type Page } from '@playwright/test';
import { createAuthedSession, csrfMutate } from './helpers/api';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { markHorseFedTwoDaysAgo } from './fixtures/feedHistory';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const isToday = process.env.LOOK === 'today';
// The ten stats, in this order; then the trained points, keyed by the discipline's own name
// ('Saddleseat', 'Fine Harness'), which is what training writes and the server reads.
const statNames = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];
type Horse = [string, string, 'mare' | 'stallion', number, number[], Record<string, number>];
const barn: Horse[] = [
  [
    'Copper Lantern',
    'American Saddlebred',
    'mare',
    18,
    [52, 44, 38, 47, 55, 36, 58, 61, 53, 49],
    { Saddleseat: 90, 'Fine Harness': 25 },
  ],
  [
    'Winter Wren',
    'Arabian',
    'mare',
    5,
    [13, 11, 18, 16, 17, 20, 14, 15, 15, 17],
    { Dressage: 5, Endurance: 10 },
  ],
  [
    'Harbor Light',
    'Thoroughbred',
    'stallion',
    11,
    [24, 29, 42, 31, 33, 39, 30, 27, 28, 26],
    { Racing: 44 },
  ],
  [
    'Juniper Lane',
    'Morgan',
    'mare',
    13,
    [34, 37, 29, 33, 39, 35, 36, 32, 41, 30],
    { 'Western Pleasure': 30 },
  ],
  [
    'Midnight Ferry',
    'Friesian',
    'stallion',
    4,
    [15, 17, 12, 16, 18, 15, 19, 16, 17, 11],
    { Dressage: 5 },
  ],
  [
    'Sweet Clover',
    'American Quarter Horse',
    'mare',
    14,
    [38, 46, 51, 47, 36, 39, 41, 40, 37, 42],
    { Reining: 75, 'Western Pleasure': 50 },
  ],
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
  type Sheet = {
    disciplines: { name: string; standing: number; level: number }[];
    shows: {
      discipline: string;
      standing: number;
      level: number;
      levelMin: number | null;
      levelMax: number | null;
    }[];
  };
  const sheetOf = async (id: number): Promise<Sheet> => {
    const answer = await session.request.get(`/api/v1/training-grounds/${id}`);
    expect(answer.ok()).toBe(true);
    return (await answer.json()).data;
  };
  const say = async (what: string, id: number) => {
    const sheet = await sheetOf(id);
    const some = ['Saddleseat', 'Fine Harness', 'Dressage', 'Western Pleasure', 'Racing'];
    const told = sheet.disciplines
      .filter((one) => some.includes(one.name))
      .map((one) => `${one.name} ${one.standing} (Level ${one.level})`);
    console.log(`EVIDENCE ${what}: ${told.join(', ')}`);
  };
  for (const [name, breedName, sex, age, stats, trained] of barn) {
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
    if (ids.length === 1) {
      const row = await prisma.horse.findUnique({ where: { id: horse.id } });
      console.log(`EVIDENCE as seeded: ${statNames.map((stat) => `${stat} ${row[stat]}`)}`);
      const oldKeys = { saddleseat: 147, fineHarness: 118, dressage: 74, westernPleasure: 20 };
      await prisma.horse.update({ where: { id: horse.id }, data: { disciplineScores: oldKeys } });
      await say(`old script keys ${JSON.stringify(oldKeys)}`, horse.id);
      const ownNames = { Saddleseat: 147, 'Fine Harness': 118, Dressage: 74, Racing: 20 };
      await prisma.horse.update({ where: { id: horse.id }, data: { disciplineScores: ownNames } });
      await say(`the server's own names ${JSON.stringify(ownNames)}, stats still 0`, horse.id);
    }
    await prisma.horse.update({
      where: { id: horse.id },
      data: {
        lastVettedDate: new Date(),
        lastShod: new Date(),
        lastFedDate: new Date(),
        ...Object.fromEntries(statNames.map((stat, at) => [stat, stats[at]])),
        disciplineScores: trained,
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
  const enter = async (
    horse: number,
    discipline: string,
    levelMin: number,
    levelMax: number,
    days: number
  ) => {
    const show = await prisma.show.create({
      data: {
        name: `${discipline} Evening ${horse}-${days}`,
        discipline,
        levelMin,
        levelMax,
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
  await enter(0, 'Saddleseat', 3, 3, 2);
  await enter(0, 'Saddleseat', 3, 3, 4);
  await enter(0, 'Fine Harness', 2, 2, 3);
  await enter(1, 'Dressage', 1, 1, 3);
  await enter(2, 'Racing', 2, 2, 5);
  await enter(3, 'Western Pleasure', 1, 5, 6);
  // Every entry is one the horse's level allows, by the server's own figures.
  const expected: [number, string, number][] = [
    [0, 'Saddleseat', 147],
    [0, 'Fine Harness', 82],
    [1, 'Dressage', 19],
    [2, 'Racing', 83],
    [3, 'Western Pleasure', 64],
  ];
  for (const [horse, discipline, standing] of expected) {
    const sheet = await sheetOf(ids[horse]);
    const show = sheet.shows.find((one) => one.discipline === discipline)!;
    console.log(`EVIDENCE ${barn[horse][0]} ${JSON.stringify(show)}`);
    expect(show.standing).toBe(standing);
    expect(show.level).toBeGreaterThanOrEqual(show.levelMin!);
    expect(show.level).toBeLessThanOrEqual(show.levelMax!);
  }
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
    await at.screenshot({ path: `shots/${look}-${name}.png`, animations: name.includes('tour') ? 'allow' : 'disabled' });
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
    const [trained, inWhat] =
      index === 0 ? ['Harbor Light', 'Racing'] : ['Juniper Lane', 'Western Pleasure'];
    if (size === 'phone') await page.getByRole('button', { name: /Back to horses/ }).click();
    await open(trained);
    const lesson = page.getByRole('button', {
      name: new RegExp(`^Train ${trained} in ${inWhat} for \\d`),
    });
    await expect(lesson).toBeEnabled({ timeout: 20000 });
    await page.waitForTimeout(700);
    await lesson.click();
    await expect(page.getByText(new RegExp(`^${trained} · ${inWhat} · \\d+ → \\d+`))).toBeVisible();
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
  const openAt = async (id: number, name: string, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/training?horseId=${id}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible({ timeout: 20000 });
  };
  if (!isToday) {
    // Horses that are not the usual ones.
    const longName = 'Moonflower of the Quiet Silver River Bay';
    const wren = { id: ids[1] };
    for (const [size, width, height] of sizes) {
      await openAt(ids[5], 'Sweet Clover', width, height);
      await expect(page.getByRole('link', { name: 'Assign Trainer' })).toBeVisible();
      await shot(page, `${size}-no-trainer`);
      await prisma.horse.update({ where: wren, data: { lastVettedDate: null } });
      await openAt(ids[1], 'Winter Wren', width, height);
      await expect(page.getByRole('link', { name: 'See the Vet' })).toBeVisible();
      await shot(page, `${size}-bad-health`);
      await prisma.horse.update({
        where: wren,
        data: { lastVettedDate: new Date(), name: longName },
      });
      await openAt(ids[1], longName, width, height);
      await expect(page.getByRole('button', { name: /^Train .+ for \d/ }).first()).toBeEnabled({
        timeout: 20000,
      });
      await shot(page, `${size}-long-name`);
      await prisma.horse.update({ where: wren, data: { name: 'Winter Wren' } });
    }
    // The welcome tour at its Training step, on a new visit: doing what it asks ends nothing.
    const player = await prisma.user.findUnique({ where: { id: userId } });
    await prisma.user.update({
      where: { id: userId },
      data: {
        settings: {
          ...player.settings,
          completedOnboarding: false,
          onboardingStep: 8,
          welcomeSeen: true,
        },
      },
    });
    let skips = 0;
    page.on('request', (sent) => {
      if (sent.url().includes('complete-onboarding')) skips += 1;
    });
    const popUp = page.getByRole('dialog', { name: 'Onboarding step 8 of 10' });
    const plainCard = page.getByRole('region', { name: 'Onboarding step 8 of 10' });
    const card = plainCard.or(popUp);
    const priceChanged = page.getByText('The price changed. The button shows the new price.');
    /** What of the ring is drawn, as the browser computes it. */
    const ringSeen = async (when: string) => {
      const ring = page.locator('[style*="onboarding-ring-pulse"]');
      await expect(ring).toHaveCount(1);
      const drawn = await ring.evaluate((element) => {
        const { boxShadow, outlineStyle, borderTopWidth, backgroundColor, animationName } =
          getComputedStyle(element);
        return JSON.stringify({
          boxShadow,
          outlineStyle,
          borderTopWidth,
          backgroundColor,
          animationName,
        });
      });
      console.log(`EVIDENCE ring, ${when}: ${drawn}`);
    };
    const ringedAt = async (what: string) => {
      // The tour looks once on arrival; a scroll or a new size makes it look again.
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await expect(popUp, what).toBeVisible({ timeout: 10000 });
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    const rows = page.getByRole('list', { name: 'Horses' }).getByRole('button');
    await expect(rows.first()).toBeVisible({ timeout: 20000 });
    await expect(card).toBeVisible();
    await shot(page, 'phone-tour-first');
    await ringedAt('the first row is ringed');
    await shot(page, 'phone-tour-list');
    await rows.first().click();
    const buttons = page.getByRole('button', { name: /^Train .+ for \d/ });
    await expect(buttons.first()).toBeEnabled({ timeout: 20000 });
    await expect(popUp).toHaveCount(0);
    await shot(page, 'phone-tour-horse');
    await prisma.trainer.update({ where: { id: trainerIds[0] }, data: { starLevel: 'expert' } });
    await buttons.first().click();
    await expect(priceChanged).toBeVisible();
    await shot(page, 'phone-tour-refused');
    await page.getByRole('button', { name: /Back to horses/ }).click();
    await expect(page.getByRole('searchbox')).toBeVisible();
    await expect(popUp, 'back on the list, the tour goes on').toBeVisible({ timeout: 10000 });
    await rows.first().click();
    await expect(buttons.first()).toBeEnabled({ timeout: 20000 });
    await page.waitForTimeout(700);
    await buttons.first().click();
    await expect(page.getByRole('searchbox')).toBeVisible({ timeout: 10000 });
    await expect(popUp, 'after a session the tour goes on').toBeVisible({ timeout: 10000 });
    await shot(page, 'phone-tour-trained');
    expect(skips, 'the tour was not skipped').toBe(0);

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/training', { waitUntil: 'domcontentloaded' });
    await expect(buttons.first()).toBeEnabled({ timeout: 20000 });
    await expect(card).toBeVisible();
    await shot(page, 'computer-tour-first');
    await ringedAt('the first Train button is ringed');
    await shot(page, 'computer-tour');
    await ringSeen('Training, usual');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await ringSeen('Training, less motion asked for in the computer');
    await shot(page, 'computer-lessmotion-tour');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await prisma.trainer.update({ where: { id: trainerIds[1] }, data: { starLevel: 'expert' } });
    await page.waitForTimeout(700);
    await buttons.first().click();
    await expect(priceChanged).toBeVisible();
    await shot(page, 'computer-tour-refused');
    await page.waitForTimeout(700);
    await expect(buttons.first()).toBeEnabled({ timeout: 20000 });
    await buttons.first().click();
    await expect(page.getByText(/^.+ · .+ · \d+ → \d+$/)).toBeVisible({ timeout: 10000 });
    await shot(page, 'computer-tour-trained');
    await rows.first().click();
    await expect(buttons.first()).toBeEnabled({ timeout: 20000 });
    await ringedAt('the next horse is ringed');
    expect(skips, 'the tour was not skipped').toBe(0);

    // The player's own Back over the pop-up skips the tour, and the page stays.
    await expect
      .poll(() => page.evaluate(() => 'equoriaDialogEntry' in (window.history.state ?? {})))
      .toBe(true);
    await page.goBack();
    await expect.poll(() => skips).toBe(1);
    await expect(page.getByTestId('training-page')).toBeVisible();
    console.log('EVIDENCE the tour: 0 skips by the page, 1 by the player’s own Back');

    // Another page of the tour, with the player's own switch really on.
    const now = await prisma.user.findUnique({ where: { id: userId } });
    for (const reducedMotion of [false, true]) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          settings: {
            ...now.settings,
            completedOnboarding: false,
            onboardingStep: 1,
            welcomeSeen: true,
            preferences: { ...now.settings?.preferences, reducedMotion },
          },
        },
      });
      await page.goto('/bank', { waitUntil: 'domcontentloaded' });
      await expect(
        page.locator('[data-onboarding-target="bank-claim-button"]').first()
      ).toBeVisible({ timeout: 20000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await expect(page.getByRole('dialog', { name: /Onboarding step 1/ })).toBeVisible({
        timeout: 10000,
      });
      const root = await page.evaluate(
        () => document.documentElement.dataset.reducedMotion ?? 'not set'
      );
      await ringSeen(`Bank, Settings Reduced Motion ${reducedMotion} (page mark ${root})`);
      await shot(page, `computer-bank-tour-${reducedMotion ? 'lessmotion' : 'usual'}`);
    }
    await prisma.user.update({ where: { id: userId }, data: { settings: now.settings } });
  }
  if (!isToday) {
    // A stable with no horses, for as long as the pictures take.
    const mine = await prisma.horse.findMany({ where: { userId }, select: { id: true } });
    const all = { where: { id: { in: mine.map((horse: { id: number }) => horse.id) } } };
    await prisma.horse.updateMany({ ...all, data: { userId: null } });
    for (const [size, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto('/training', { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('You have no horses to train yet.')).toBeVisible({
        timeout: 20000,
      });
      await expect(page.getByRole('link', { name: 'Horse Trader' })).toBeVisible();
      await shot(page, `${size}-empty`);
    }
    await prisma.horse.updateMany({ ...all, data: { userId } });
  }
  const breed = await prisma.breed.findFirst({ where: { name: 'Morgan' } });
  const bought = await csrfMutate(session, 'POST', '/api/v1/marketplace/store/buy', {
    breedId: breed.id,
    sex: 'mare',
  });
  expect(bought.ok()).toBe(true);
  const boughtId = Number((await bought.json()).data.horse.id);
  const row = await prisma.horse.findUnique({ where: { id: boughtId } });
  console.log(
    `EVIDENCE bought at the Horse Trader: ${statNames.map((stat) => `${stat} ${row[stat]}`)}; ` +
      `disciplineScores ${JSON.stringify(row.disciplineScores)}`
  );
  await say('the bought horse, as the server tells it', boughtId);
  await session.context.close();
});
