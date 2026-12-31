/**
 * One press on a Train button pays, with no confirm page, so the button must not take the second
 * tap of a double tap that was meant for what stood there before (Equoria-dcpyc.12). On a phone
 * the horse opens where its row was, and a Train button comes under the finger. WebKit and
 * Firefox call that second tap a first one; Chromium calls it the second of a double click.
 *
 * Real taps on one spot of the glass, in a real browser. The server's answers are given here.
 */
import { test, expect, type Page, type Route } from '@playwright/test';
import { horsePageApp, refuse, usualAnswers, type HorseAnswers } from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  hasTouch: true,
  // Firefox has no phone of its own.
  isMobile: async ({ browserName }, give) => give(browserName !== 'firefox'),
});

const names = ['Barrel Racing', 'Cutting', 'Dressage', 'Endurance', 'Eventing', 'Hunter', 'Polo'];
const status = { reason: null, reasonKind: null, nextEligibleAt: null };
const ids = [1, 2, 3, 4, 5, 6];
const horseOf = (id: number) => ({
  id,
  name: `Bold Heritage ${id}`,
  breed: 'Arabian',
  ageYears: 5,
  imageUrl: null,
});
const sheetOf = (id: number) => ({
  ...status,
  horse: horseOf(id),
  group: 'ready',
  trainer: { name: 'Owen Hale' },
  gain: 5,
  care: { fedToday: true, shodThisWeek: true, hasTack: true },
  shows: [],
  disciplines: names.map((name) => ({ name, standing: 15, level: 1 })),
});

/** The Training Grounds on a phone, each answer `waitMs` late. Records the sessions sent. */
async function serve(page: Page, waitMs: number, own: HorseAnswers = {}) {
  const sent: string[] = [];
  const later = (data: object) => async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    await route.fulfill({ json: { success: true, data } });
  };
  await page.setViewportSize({ width: 390, height: 844 });
  await horsePageApp(
    page,
    {
      ...usualAnswers(),
      '/training-grounds': {
        counts: { ready: 6, trained: 0, noTrainer: 0, ineligible: 0 },
        total: 6,
        page: 1,
        totalPages: 1,
        horses: ids.map((id) => ({ ...horseOf(id), ...status, entered: [] })),
      },
      ...Object.fromEntries(ids.map((id) => [`/training-grounds/${id}`, later(sheetOf(id))])),
      '/trainers/assignments': later(
        ids.map((id) => ({ id, horseId: id, isActive: true, trainerSessionRate: 400 }))
      ),
      'POST /training/train': async (route: Route) => {
        sent.push(route.request().postData() ?? '');
        await route.fulfill({ json: { success: true, message: 'server words' } });
      },
      ...own,
    },
    'today'
  );
  return sent;
}

const buttons = (page: Page) => page.getByRole('button', { name: /^Train Bold Heritage/ });
const rows = (page: Page) => page.getByRole('button', { name: /^Bold Heritage/ });
const boxes = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) =>
    all.map((one) => {
      const { left, right, top, bottom } = one.getBoundingClientRect();
      return { left, right, top, bottom };
    })
  );

type Spot = { x: number; y: number };

/** A spot of the glass where a row stands on the list, and a Train button on the open horse. */
async function spotOfBoth(page: Page): Promise<Spot> {
  await page.goto('/training?horseId=2');
  await expect(buttons(page).first()).toBeEnabled();
  const trains = await boxes(page, '.tg-train');
  await page.goto('/training');
  await expect(rows(page).last()).toBeVisible();
  const lines = await boxes(page, '.tg-line');
  const spots = trains.flatMap((train) =>
    lines.flatMap((line) => {
      const top = Math.max(train.top, line.top);
      const bottom = Math.min(train.bottom, line.bottom, 740);
      return bottom - top > 12
        ? [{ x: (train.left + train.right) / 2, y: (top + bottom) / 2 }]
        : [];
    })
  );
  expect(spots.length, 'a Train button comes where a row was').toBeGreaterThan(0);
  return spots[0];
}

const isOverTrain = (page: Page, { x, y }: Spot) =>
  page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.tg-train'), [x, y]);

for (const waitMs of [30, 80]) {
  for (const gapMs of [200, 280]) {
    test(`dcpyc.12: a double tap on a row trains nothing: answers in ${waitMs} ms, taps ${gapMs} ms apart`, async ({
      page,
    }) => {
      const sent = await serve(page, waitMs);
      const { x, y } = await spotOfBoth(page);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(gapMs);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(1500);
      expect(await isOverTrain(page, { x, y }), 'the horse is open under the finger').toBe(true);
      expect(sent).toEqual([]);
      // A tap the player means is taken at once.
      await page.touchscreen.tap(x, y);
      await expect.poll(() => sent.length).toBe(1);
    });
  }
}

test('dcpyc.12: a tap just as a slow answer brings the button trains nothing; the next one does', async ({
  page,
}) => {
  const sent = await serve(page, 900);
  const { x, y } = await spotOfBoth(page);
  await page.touchscreen.tap(x, y);
  await expect(buttons(page).first()).toBeEnabled();
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(520);
  expect(sent).toEqual([]);
  await page.touchscreen.tap(x, y);
  await expect.poll(() => sent.length).toBe(1);
});

test('dcpyc.12: a mouse’s double click on a row trains nothing in a narrow window', async ({
  page,
}) => {
  const sent = await serve(page, 30);
  const { x, y } = await spotOfBoth(page);
  await page.mouse.click(x, y, { clickCount: 2, delay: 120 });
  await page.waitForTimeout(1500);
  expect(await isOverTrain(page, { x, y }), 'the horse is open under the pointer').toBe(true);
  expect(sent).toEqual([]);
  await page.mouse.click(x, y);
  await expect.poll(() => sent.length).toBe(1);
});

test('dcpyc.12: the keyboard trains at once', async ({ page }) => {
  const sent = await serve(page, 30);
  await page.goto('/training?horseId=2');
  await expect(buttons(page).first()).toBeEnabled();
  await buttons(page).first().focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => sent.length).toBe(1);
});

test('dcpyc.12: two quick taps on Back to horses lead to the list, not off the page', async ({
  page,
}) => {
  await serve(page, 30);
  await page.goto('/training?group=ready');
  await rows(page).first().tap();
  await expect(buttons(page).first()).toBeEnabled();
  await page.getByRole('button', { name: /Back to horses/ }).evaluate((back: HTMLElement) => {
    back.click();
    back.click();
  });
  await expect(rows(page).first()).toBeVisible();
  // Long enough for a second step back to have been taken.
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/training/);
  await expect(rows(page).first()).toBeVisible();
});

/** How far a control answers a finger, up and down from its middle. */
const touchHeight = (control: Element) => {
  const { x, y, width, height } = control.getBoundingClientRect();
  const isIt = (at: number) =>
    control.contains(document.elementFromPoint(x + width / 2, y + height / 2 + at));
  let tall = 0;
  for (let at = 0; at < 40 && isIt(at); at += 0.5) tall += 0.5;
  for (let at = 0; at < 40 && isIt(-at); at += 0.5) tall += 0.5;
  return tall;
};

const unready = (group: string, reasonKind: string) => ({
  ...sheetOf(2),
  group,
  reason: 'Bad health',
  reasonKind,
  trainer: null,
});
for (const [name, own] of [
  ['Try Again', { '/trainers/assignments': refuse(500) }],
  ['Assign Trainer', { '/training-grounds/2': unready('noTrainer', 'noTrainer') }],
  ['See the Vet', { '/training-grounds/2': unready('ineligible', 'badHealth') }],
] as [string, HorseAnswers][]) {
  test(`dcpyc.12: ${name} is as tall as a finger needs`, async ({ page }) => {
    await serve(page, 30, own);
    await page.goto('/training?horseId=2');
    const control = page.locator('.tg-link', { hasText: name });
    // The game asks several times before it says that a read failed.
    await expect(control).toBeVisible({ timeout: 20_000 });
    expect(await control.evaluate(touchHeight)).toBeGreaterThanOrEqual(43);
  });
}
