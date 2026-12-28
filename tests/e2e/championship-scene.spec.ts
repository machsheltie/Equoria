/**
 * The scene of a horse's first Championship win (Equoria-km1aw; Q-DESK-1165 A).
 *
 * A real player, page, backend and database. No Championship can be run from the browser yet, so
 * the settled show and its title are written to the test database as settlement leaves them; how
 * a title comes to be, and who sees its scene, is proved in
 * backend/modules/competition/__tests__/championshipScene.integration.test.mjs.
 *
 * Checked at computer width (1366), 390 and 320 px, and 320 px with double text: nothing runs off the
 * side and the one button can be reached. Then two wins, two tabs, a refused save and a new visit.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const dayMs = 24 * 60 * 60 * 1000;

type Player = SeededPlayerSession & { showIds: number[] };

const test = base.extend<{ player: Player }>({
  player: async ({ browser }, use) => {
    const player = { ...(await createSeededPlayerSession(browser)), showIds: [] as number[] };
    await use(player);
    const prisma = await loadE2ePrisma();
    await prisma.show.deleteMany({ where: { id: { in: player.showIds } } });
    await player.context.close();
  },
});

interface Win {
  name: string;
  imageUrl: string;
  discipline: string;
  daysAgo: number;
}

/**
 * A finished Championship show under the name a real one carries. Show names are unique, so a
 * week another run already holds is passed over for the one before it.
 */
async function createShow(discipline: string, settledAt: Date) {
  const prisma = await loadE2ePrisma();
  const monday = new Date(settledAt);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  for (let weeksBack = 0; ; weeksBack += 1) {
    const week = new Date(monday.getTime() - weeksBack * 7 * dayMs).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    try {
      return await prisma.show.create({
        data: {
          name: `${discipline} Championship, week of ${week}`,
          showType: 'ridden',
          discipline,
          entryFee: 250,
          prize: 0,
          levelMin: 1,
          levelMax: 999,
          openDate: new Date(settledAt.getTime() - 7 * dayMs),
          closeDate: settledAt,
          runDate: settledAt,
          status: 'completed',
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002' || weeksBack >= 50) throw error;
    }
  }
}

/** Name the horse and give it a settled Championship title won by this player. */
async function winChampionship(player: Player, horseId: number, win: Win) {
  const prisma = await loadE2ePrisma();
  const { discipline } = win;
  const settledAt = new Date(Date.now() - win.daysAgo * dayMs);
  await prisma.horse.update({
    where: { id: horseId },
    data: { name: win.name, imageUrl: win.imageUrl },
  });
  const show = await createShow(discipline, settledAt);
  player.showIds.push(show.id);
  const event = await prisma.horsePrestigeEvent.create({
    data: {
      horseId,
      showId: show.id,
      discipline,
      showType: 'ridden',
      eventClass: 'championship',
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      placement: 1,
      prestigeValid: true,
      placementBase: 10,
      fieldWeight: 1,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: 10,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 1,
      prestigeAwarded: 10,
      rulesVersion: 'e2e',
      settledAt,
      runOwnerId: player.userId,
      ranAt: settledAt,
    },
  });
  await prisma.horsePrestigeAward.create({
    data: {
      horseId,
      kind: 'title',
      awardKey: `championship/ridden/${discipline}`,
      showType: 'ridden',
      discipline,
      prestigeEventId: event.id,
      prestigeAwarded: 10,
      rulesVersion: 'e2e',
      awardedAt: settledAt,
    },
  });
}

const moonflower: Win = {
  name: 'Moonflower',
  imageUrl: '/images/breeds/abacoBarb/bloodbay.webp',
  discipline: 'Dressage',
  daysAgo: 2,
};

async function visit(page: Page, width: number, height: number, text = 16) {
  await page.setViewportSize({ width, height });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: text } });
  // The stable page, where a returning player lands.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
}

const sceneOf = (page: Page) => page.getByTestId('championship-scene');

/** Let the scene's short reveal finish, so a picture of it shows the finished scene. */
const revealed = (page: Page) =>
  sceneOf(page).evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished)
    )
  );

for (const { label, width, height, text, name } of [
  { label: 'computer', width: 1366, height: 768, text: 16, name: 'Moonflower' },
  { label: '390', width: 390, height: 844, text: 16, name: 'Moonflower' },
  { label: '320', width: 320, height: 640, text: 16, name: 'Moonflower' },
  { label: '320-double', width: 320, height: 640, text: 32, name: 'Starlight Meadows Moonflower' },
]) {
  test(`the scene fits and its button is reached: ${label}`, async ({ player }, testInfo) => {
    await winChampionship(player, player.starterHorseId, { ...moonflower, name });
    const page = await player.context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visit(page, width, height, text);

    const scene = sceneOf(page);
    await expect(scene).toBeVisible({ timeout: 20_000 });
    await expect(scene).toHaveAccessibleName(name);
    await expect(scene.getByRole('img', { name: 'Gold ribbon' })).toBeVisible();
    const picture = scene.locator('.championship-scene__horse');
    await expect(picture).toBeVisible();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);

    const box = await scene.boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width, height });
    expect(await scene.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await scene.evaluate((el) => el.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`scene-${label}.png`) });

    const button = scene.getByRole('button', { name: 'Continue' });
    await expect(scene.getByRole('button')).toHaveCount(1);
    await expect(button).toBeFocused();
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (label === '320-double') {
      await page.screenshot({ path: testInfo.outputPath(`scene-${label}-button.png`) });
    }
  });
}

test('two wins, two tabs, a refused save and a new visit', async ({ player }, testInfo) => {
  const prisma = await loadE2ePrisma();
  const starter = await prisma.horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  await winChampionship(player, starter.id, moonflower);
  // Through the real creation pipeline, after the rename so the horse list is read with it.
  const second = await seedOwnedHorse(player, {
    breedId: starter.breedId!,
    name: 'Juniper',
    sex: 'Mare',
    age: 4,
  });
  await winChampionship(player, second.id, {
    name: 'Juniper',
    imageUrl: '/images/breeds/abacoBarb/blueroan.webp',
    discipline: 'Racing',
    daysAgo: 1,
  });

  const page = await player.context.newPage();
  await visit(page, 1280, 800);
  const otherTab = await player.context.newPage();
  await visit(otherTab, 1280, 800);
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower', { timeout: 20_000 });
  await expect(sceneOf(otherTab)).toHaveAccessibleName('Moonflower', { timeout: 20_000 });

  // The connection drops: the scene stays and says so.
  await page.bringToFront();
  const seenPath = '**/api/v1/championship-scenes/*/seen';
  await page.route(seenPath, (route) => route.abort());
  await page.keyboard.press('Enter');
  await expect(sceneOf(page)).toContainText('Press Continue to try again', { timeout: 20_000 });
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower');
  const goOn = sceneOf(page).getByRole('button', { name: 'Continue' });
  await expect(goOn).toBeFocused();
  await revealed(page);
  await page.screenshot({ path: testInfo.outputPath('scene-save-failed.png') });
  await page.unroute(seenPath);

  await page.keyboard.press('Enter');
  await expect(sceneOf(page)).toHaveAccessibleName('Juniper', { timeout: 20_000 });
  await expect(goOn).toBeFocused();
  // The second horse, of another color.
  const picture = sceneOf(page).locator('.championship-scene__horse');
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  await revealed(page);
  await page.screenshot({ path: testInfo.outputPath('scene-second-horse.png') });
  await page.keyboard.press('Escape');
  await expect(sceneOf(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(page).toHaveURL('/');
  await page.screenshot({ path: testInfo.outputPath('stable-afterwards.png') });

  // The other tab may still press: nothing breaks and nothing is shown twice.
  await otherTab.bringToFront();
  // As a browser sends it: the event bubbles from the document to the window.
  await otherTab.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );
  await expect(sceneOf(otherTab)).toHaveCount(0, { timeout: 20_000 });

  const answered = page.waitForResponse('**/api/v1/championship-scenes');
  await page.reload();
  expect((await (await answered).json()).data.scenes).toEqual([]);
  await expect(sceneOf(page)).toHaveCount(0);
});
