/**
 * The scene of a horse's first Championship win (Equoria-km1aw; Q-DESK-1165 A).
 *
 * A real player, page, backend and database. No Championship can be run from the browser yet, so
 * the settled show and its title are written to the test database as settlement leaves them; how
 * a title comes to be, and who sees its scene, is proved in
 * backend/modules/competition/__tests__/championshipScene.integration.test.mjs.
 *
 * Checked at computer width, 390 and 320 px, and 320 px with double text: nothing runs off the
 * side and the one button can be reached. Then two wins, two tabs, a refused save and a new visit.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

const dayMs = 24 * 60 * 60 * 1000;

const test = base.extend<{ player: SeededPlayerSession }>({
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    const prisma = await loadE2ePrisma();
    await prisma.show.deleteMany({ where: { name: { endsWith: player.username } } });
    await player.context.close();
  },
});

interface Win {
  name: string;
  imageUrl: string;
  discipline: string;
  daysAgo: number;
}

/** Name the horse and give it a settled Championship title won by this player. */
async function winChampionship(player: SeededPlayerSession, horseId: number, win: Win) {
  const prisma = await loadE2ePrisma();
  const { discipline } = win;
  const settledAt = new Date(Date.now() - win.daysAgo * dayMs);
  await prisma.horse.update({
    where: { id: horseId },
    data: { name: win.name, imageUrl: win.imageUrl },
  });
  const show = await prisma.show.create({
    data: {
      name: `${discipline} Championship, week of February 1 ${player.username}`,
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
  await page.goto('/stable', { waitUntil: 'domcontentloaded' });
}

const sceneOf = (page: Page) => page.getByTestId('championship-scene');

for (const { label, width, height, text, name } of [
  { label: 'computer', width: 1280, height: 800, text: 16, name: 'Moonflower' },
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
  const second = await prisma.horse.create({
    data: {
      name: 'Juniper',
      sex: 'Mare',
      dateOfBirth: starter.dateOfBirth,
      age: starter.age,
      breedId: starter.breedId,
      userId: player.userId,
    },
  });
  await winChampionship(player, starter.id, moonflower);
  await winChampionship(player, second.id, {
    name: 'Juniper',
    imageUrl: '/images/breeds/abacoBarb/bloodbay.webp',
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
  await page.screenshot({ path: testInfo.outputPath('scene-save-failed.png') });
  await page.unroute(seenPath);

  await page.keyboard.press('Enter');
  await expect(sceneOf(page)).toHaveAccessibleName('Juniper', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(sceneOf(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(page).toHaveURL(/\/stable$/);
  await page.screenshot({ path: testInfo.outputPath('stable-afterwards.png') });

  // The other tab may still press: nothing breaks and nothing is shown twice.
  await otherTab.bringToFront();
  await otherTab.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(sceneOf(otherTab)).toHaveCount(0, { timeout: 20_000 });

  const answered = page.waitForResponse('**/api/v1/championship-scenes');
  await page.reload();
  expect((await (await answered).json()).data.scenes).toEqual([]);
  await expect(sceneOf(page)).toHaveCount(0);
});
