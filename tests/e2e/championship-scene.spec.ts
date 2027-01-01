/**
 * The scene of a horse's first Championship win (Equoria-km1aw; Q-DESK-1165 A).
 *
 * A real player, page, backend and database. No Championship can be run from the browser yet, so
 * the settled show and its title are written to the test database as settlement leaves them; how
 * a title comes to be, and who sees its scene, is proved in
 * backend/modules/competition/__tests__/championshipScene.integration.test.mjs.
 *
 * Checked at computer width (1366, also 650 px high), 390 and 320 px, 320 px with double text and
 * a phone held sideways (844 x 390): nothing runs off the side, the scene opens at its top, and
 * the one button has the keyboard and can be reached. A horse with its own picture, one its
 * breed's picture stands in for, and one of a breed not painted yet. The drawn yard is never cut
 * at its top, at any height of a laptop window. Then two wins, two tabs, a refused save and a new
 * visit.
 */
import { test as base, expect, type Page, type Request } from '@playwright/test';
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
  imageUrl: string | null;
  /** Make the horse this breed, when the picture depends on it. */
  breedName?: string;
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
  const breed = win.breedName
    ? await prisma.breed.findFirstOrThrow({ where: { name: win.breedName } })
    : null;
  await prisma.horse.update({
    where: { id: horseId },
    data: { name: win.name, imageUrl: win.imageUrl, ...(breed && { breedId: breed.id }) },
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

/** Counts, from now on, how often the page asks for the scenes. */
function countSceneRequests(page: Page) {
  let count = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/championship-scenes') count += 1;
  });
  return () => count;
}

/**
 * Watches the page's requests to the server from now on. The function returned waits until none
 * has been under way for half a second, so that a request which follows a load late is counted
 * too. The live stream stays open for good and is left out.
 */
function watchLoading(page: Page) {
  const underWay = new Set<Request>();
  let changedAt = Date.now();
  page.on('request', (request) => {
    if (!new URL(request.url()).pathname.startsWith('/api/')) return;
    if (request.resourceType() === 'eventsource') return;
    underWay.add(request);
    changedAt = Date.now();
  });
  const ended = (request: Request) => {
    if (underWay.delete(request)) changedAt = Date.now();
  };
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
  return () =>
    expect
      .poll(() => underWay.size === 0 && Date.now() - changedAt >= 500, { timeout: 20_000 })
      .toBe(true);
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

/** How far down the scene stands, and how far it could. */
const scrolled = (page: Page) =>
  sceneOf(page).evaluate((el) => ({ top: el.scrollTop, room: el.scrollHeight - el.clientHeight }));

const computer = { width: 1366, height: 768, text: 16 };
// What a 1366 x 768 laptop leaves a page once the browser has its tabs and bars.
const laptopWindow = { width: 1366, height: 650, text: 16 };
const phone = { width: 390, height: 844, text: 16 };
const smallPhone = { width: 320, height: 640, text: 16 };
const doubleText = { width: 320, height: 640, text: 32 };
const sideways = { width: 844, height: 390, text: 16 };

const ownPicture = { horse: {}, src: moonflower.imageUrl, note: null };
const standIn = {
  horse: { imageUrl: null, breedName: 'Thoroughbred' },
  src: '/images/breeds/cutout/thoroughbred.webp',
  note: "This picture stands in until this horse's own portrait is painted.",
};
const unpainted = {
  horse: { imageUrl: null, breedName: 'Shire horse' },
  src: null,
  note: "This horse's portrait is still being painted.",
};

for (const { label, size, kind, name = 'Moonflower' } of [
  { label: 'computer', size: computer, kind: ownPicture },
  { label: 'computer-650', size: laptopWindow, kind: ownPicture },
  { label: '390', size: phone, kind: ownPicture },
  { label: '320', size: smallPhone, kind: ownPicture },
  { label: '320-double', size: doubleText, kind: ownPicture, name: 'Starlight Meadows Moonflower' },
  { label: 'sideways', size: sideways, kind: ownPicture },
  { label: 'standin-computer', size: computer, kind: standIn },
  { label: 'standin-390', size: phone, kind: standIn },
  { label: 'unpainted-computer', size: computer, kind: unpainted },
  { label: 'unpainted-390', size: phone, kind: unpainted },
  { label: 'unpainted-320-double', size: doubleText, kind: unpainted },
  { label: 'unpainted-sideways', size: sideways, kind: unpainted },
]) {
  test(`the scene opens at its top and its button is reached: ${label}`, async ({
    player,
  }, testInfo) => {
    const { width, height, text } = size;
    await winChampionship(player, player.starterHorseId, { ...moonflower, ...kind.horse, name });
    const page = await player.context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visit(page, width, height, text);

    const scene = sceneOf(page);
    await expect(scene).toBeVisible({ timeout: 20_000 });
    await expect(scene).toHaveAccessibleName(name);
    await expect(scene.getByRole('img', { name: 'Gold ribbon' })).toBeVisible();
    const picture = scene.locator('.championship-scene__horse');
    if (kind.src) {
      await expect(picture).toHaveAttribute('src', kind.src);
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBeGreaterThan(0);
    } else {
      await expect(picture).toHaveCount(0);
    }
    if (kind.note) await expect(scene).toContainText(kind.note);

    const box = await scene.boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width, height });
    expect(await scene.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const button = scene.getByRole('button', { name: 'Continue' });
    await expect(scene.getByRole('button')).toHaveCount(1);
    await expect(button).toBeFocused();

    // The first view, as the player gets it: nothing is scrolled before the picture.
    await revealed(page);
    const first = await scrolled(page);
    console.log(`first view ${label}: scrolled ${first.top} of ${first.room} px`);
    await page.screenshot({ path: testInfo.outputPath(`scene-${label}.png`) });
    expect(first.top).toBe(0);
    if (size === sideways) {
      await expect(scene.locator('.championship-scene__plaque')).toBeInViewport({ ratio: 1 });
    }

    // The keyboard has the button from the start; Tab brings it into sight.
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (first.room > 0) {
      await page.screenshot({ path: testInfo.outputPath(`scene-${label}-button.png`) });
    }
  });
}

/**
 * The parts of the drawn yard the player cannot see: the lantern tips, glows and fence rails must
 * lie inside the drawing and inside the frame's arched opening, and the fence and grass must
 * reach both sides without the drawing being stretched.
 */
const hiddenYardParts = (page: Page) =>
  sceneOf(page).evaluate((el) => {
    const one = (selector: string) => el.querySelector<SVGGraphicsElement>(selector)!;
    const boxOf = (selector: string) => one(selector).getBoundingClientRect();
    const opening = el.querySelector('.championship-scene__window')!.getBoundingClientRect();
    const winner = el.querySelector('.championship-scene__winner')!.getBoundingClientRect();
    const drawing = boxOf('.championship-ground');
    // The frame's moulding covers this much of the window's edge, and its top is an ellipse.
    const frame = opening.left - winner.left;
    const middle = opening.left + opening.width / 2;
    const spring = opening.top + opening.height * 0.36;
    const across = opening.width / 2 - frame;
    const rise = opening.height * 0.36 - frame;
    const shown = (x: number, y: number) =>
      y >= drawing.top - 0.5 &&
      y <= drawing.bottom + 0.5 &&
      x >= opening.left + frame &&
      x <= opening.right - frame &&
      (y >= spring || ((x - middle) / across) ** 2 + ((spring - y) / rise) ** 2 <= 1);

    const hidden: string[] = [];
    const check = (name: string, x: number, y: number) => {
      if (!shown(x, y)) hidden.push(name);
    };
    const all = (selector: string) => [...el.querySelectorAll<SVGGraphicsElement>(selector)];
    const lamps = all('.championship-ground__lamp-iron');
    const glows = all('circle[fill="url(#championship-lamplight)"]');
    if (lamps.length !== 2 || glows.length !== 2) hidden.push('a lantern is missing');
    lamps.forEach((lamp, index) => {
      const box = lamp.getBoundingClientRect();
      check(`lantern ${index + 1} tip`, box.x + box.width / 2, box.top);
      check(`lantern ${index + 1} foot`, box.x + box.width / 2, box.bottom);
    });
    glows.forEach((glow, index) => {
      const box = glow.getBoundingClientRect();
      check(`lantern ${index + 1} glow`, box.x + box.width / 2, box.top);
    });
    const rails = boxOf('.championship-ground__rail');
    check('top fence rail', middle, rails.top);
    check('lower fence rail', middle, rails.bottom);

    const meadow = boxOf('path[fill="url(#championship-meadow)"]');
    for (const [name, part] of [
      ['fence', rails],
      ['grass', meadow],
    ] as const) {
      if (part.left > opening.left + 0.5 || part.right < opening.right - 0.5) {
        hidden.push(`${name} stops short of a side`);
      }
    }
    const scale = one('.championship-ground').getScreenCTM()!;
    if (Math.abs(scale.a - scale.d) > 0.001) hidden.push('the drawing is stretched');
    return hidden;
  });

test("the winners' yard is whole at laptop window heights and sideways", async ({ player }) => {
  await winChampionship(player, player.starterHorseId, moonflower);
  const page = await player.context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, laptopWindow.width, laptopWindow.height);
  await expect(sceneOf(page)).toBeVisible({ timeout: 20_000 });

  for (const { width, height } of [
    { width: 1366, height: 600 },
    laptopWindow,
    { width: 1366, height: 730 },
    computer,
    sideways,
  ]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await sceneOf(page).boundingBox())?.height).toBe(height);
    expect.soft(await hiddenYardParts(page), `${width} x ${height}`).toEqual([]);
  }
});

test('on a sideways phone the next horse opens at its top too', async ({ player }) => {
  const prisma = await loadE2ePrisma();
  const starter = await prisma.horse.findUniqueOrThrow({ where: { id: player.starterHorseId } });
  await winChampionship(player, starter.id, moonflower);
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
  await visit(page, sideways.width, sideways.height);
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower', { timeout: 20_000 });
  const goOn = sceneOf(page).getByRole('button', { name: 'Continue' });
  // Reaching the button scrolls down to it.
  await goOn.click();
  await expect(sceneOf(page)).toHaveAccessibleName('Juniper', { timeout: 20_000 });
  await expect(goOn).toBeFocused();
  await expect(goOn).toBeEnabled();
  expect((await scrolled(page)).top).toBe(0);
});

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

  const asked = countSceneRequests(page);
  const settled = watchLoading(page);
  const answered = page.waitForResponse('**/api/v1/auth/profile');
  await page.reload();
  expect((await (await answered).json()).data.user.championshipSceneWaiting).toBe(false);
  await expect(page.getByRole('main')).toBeVisible();
  await settled();
  await expect(sceneOf(page)).toHaveCount(0);
  expect(asked()).toBe(0);
});

test('an Enter as the scene opens over a page in use does not mark the win seen', async ({
  player,
}) => {
  await winChampionship(player, player.starterHorseId, moonflower);
  const page = await player.context.newPage();
  // The list of waiting wins is held back until the player has used the page.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let listAsked = () => {};
  const asking = new Promise<void>((resolve) => {
    listAsked = resolve;
  });
  await page.route('**/api/v1/championship-scenes', async (route) => {
    listAsked();
    await held;
    await route.continue();
  });
  let saves = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/seen')) saves += 1;
  });
  const settled = watchLoading(page);
  await visit(page, computer.width, computer.height);
  await asking;
  await expect(page.getByRole('main')).toBeVisible();
  await page.keyboard.press('Tab');
  release();

  // Looked for at every frame: the Enter has to land in the scene's first moment.
  await page.waitForFunction(
    () =>
      document.activeElement?.textContent === 'Continue' &&
      document.activeElement.closest('[data-testid="championship-scene"]') !== null,
    undefined,
    { polling: 'raf' }
  );
  await page.keyboard.press('Enter');
  await settled();
  expect(saves).toBe(0);
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower');

  // A moment later the same key goes on.
  await expect(async () => {
    await page.keyboard.press('Enter');
    await expect(sceneOf(page)).toHaveCount(0, { timeout: 2_000 });
  }).toPass();
  expect(saves).toBe(1);
});

test('with no win waiting, loading and moving about ask for no scene; a win asks once', async ({
  player,
}) => {
  const page = await player.context.newPage();
  const asked = countSceneRequests(page);
  const settled = watchLoading(page);
  for (const path of ['/', '/news', '/']) {
    const answered = page.waitForResponse('**/api/v1/auth/profile');
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect((await (await answered).json()).data.user.championshipSceneWaiting).toBe(false);
    await expect(page.getByRole('main')).toBeVisible();
    await settled();
  }
  // Inside the game, without a page load.
  for (const path of ['/news', '/']) {
    await page.evaluate((to) => {
      window.history.pushState({}, '', to);
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    }, path);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('main')).toBeVisible();
    await settled();
  }
  expect(asked()).toBe(0);

  // The night's win arrives while the player is on the page; they come back to the tab.
  await winChampionship(player, player.starterHorseId, moonflower);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower', { timeout: 20_000 });
  expect(asked()).toBe(1);

  // Another page load with the scene still waiting: once more, and no oftener.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(sceneOf(page)).toHaveAccessibleName('Moonflower', { timeout: 20_000 });
  expect(asked()).toBe(2);
});
