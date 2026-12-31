/**
 * The Train buttons stand still on the Training Grounds (Equoria-dcpyc.12). One press pays,
 * with no confirm page, so nothing the sheet says may move a button under a finger that was
 * meant for another, or lie over one for good. The refusal is said at the foot of the sheet,
 * above the bottom menu; its coming and going is checked where it can do harm: with the list
 * scrolled to its end, where a shorter list would slide down.
 *
 * Only a real browser lays the page out. The server's answers are given here.
 */
import { test, expect, type Page, type Route } from '@playwright/test';
import { horsePageApp, usualAnswers } from './helpers/horsePageApp';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const screens: Screen[] = [
  { width: 1366, height: 768 },
  { width: 390, height: 844 },
];

const disciplines = [
  'Barrel Racing',
  'Combined Driving',
  'Cross Country',
  'Cutting',
  'Dressage',
  'Endurance',
  'Eventing',
  'Fine Harness',
  'Gymkhana',
  'Harness Racing',
  'Hunter',
  'Pleasure Driving',
  'Polo',
  'Racing',
  'Reining',
  'Rodeo',
  'Roping',
  'Saddleseat',
  'Show Jumping',
  'Steeplechase',
  'Team Penning',
  'Vaulting',
  'Western Pleasure',
];

const horse = {
  id: 1,
  name: 'Elegant Beauty',
  breed: 'American Saddlebred',
  ageYears: 15,
  imageUrl: null,
};
const status = { reason: null, reasonKind: null, nextEligibleAt: null };

const show = (discipline: string) => ({
  discipline,
  count: 3,
  levelMin: 3,
  levelMax: 3,
  nextRunDay: '2031-03-04',
  standing: 147,
  level: 3,
  standingAfter: 152,
  levelAfter: 4,
  standingAfterHighest: 152,
  levelAfterHighest: 4,
  staysInLevel: true,
});

/** The Training Grounds at one screen's size; `answer` refuses the session being held. */
async function openGrounds(page: Page, screen: Screen) {
  const server = { answer: undefined as (() => void) | undefined };
  await page.setViewportSize({ width: screen.width, height: screen.height });
  await horsePageApp(
    page,
    {
      ...usualAnswers(),
      '/training-grounds': {
        counts: { ready: 1, trained: 0, noTrainer: 0, ineligible: 0 },
        total: 1,
        page: 1,
        totalPages: 1,
        horses: [{ ...horse, ...status, entered: ['Saddleseat', 'Fine Harness'] }],
      },
      '/training-grounds/1': {
        ...status,
        horse,
        group: 'ready',
        trainer: { name: 'Owen Hale' },
        gain: 5,
        care: { fedToday: true, shodThisWeek: false, hasTack: false },
        shows: [show('Saddleseat'), show('Fine Harness')],
        disciplines: disciplines.map((name) => ({ name, standing: 15, level: 1 })),
      },
      '/trainers/assignments': [{ id: 7, horseId: 1, isActive: true, trainerSessionRate: 400 }],
      'POST /training/train': async (route: Route) => {
        await new Promise<void>((resolve) => {
          server.answer = resolve;
        });
        await route.fulfill({ status: 400, json: { success: false, message: 'server words' } });
      },
    },
    'today'
  );
  await page.goto('/training?horseId=1');
  await expect(buttons(page).first()).toBeEnabled();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return server;
}

const buttons = (page: Page) => page.getByRole('button', { name: /^Train Elegant Beauty in / });
const lessons = (page: Page) => page.locator('.tg-sheet__lessons');

/** Where every Train button stands on the glass, to half a pixel. */
async function places(page: Page) {
  // Two frames, so that everything which follows a new size has run.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      })
  );
  return buttons(page).evaluateAll((all) =>
    all.map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return [x, y, width, height].map((at) => Math.round(at * 2) / 2).join(' ');
    })
  );
}

/** Nothing lies over an element: not at its middle, nor just inside its top and bottom. */
const isOnTop = (element: Element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return [2, height / 2, height - 2].every((down) =>
    element.contains(document.elementFromPoint(x + width / 2, y + down))
  );
};

for (const screen of screens) {
  test.describe(`the Training Grounds at ${screenName(screen)}`, () => {
    for (const where of ['end', 'start'] as const) {
      test(`dcpyc.12: no Train button moves for a refusal, list at its ${where}`, async ({
        page,
      }) => {
        const server = await openGrounds(page, screen);
        const scroll = () =>
          lessons(page).evaluate((box, end) => {
            box.scrollTop = end ? box.scrollHeight : 0;
          }, where === 'end');
        await scroll();
        let start = await places(page);
        const pressed = where === 'end' ? buttons(page).last() : buttons(page).first();
        const stand = async (when: string) => {
          expect.soft(await places(page), when).toEqual(start);
        };

        await pressed.click();
        await stand('the session is being sent');
        await expect.poll(() => server.answer).toBeDefined();
        server.answer!();
        const refusal = page.getByRole('alert');
        await expect(refusal).toBeVisible();
        await stand('the session was refused');
        // Above the bottom menu, and on the screen.
        expect(await refusal.evaluate(isOnTop), 'the refusal can be read').toBe(true);
        if (where === 'end') {
          expect(await pressed.evaluate(isOnTop), 'the last button is not covered').toBe(true);
        }

        // The next press takes the line away: the list must not slide, also when the player
        // has scrolled it to its end with the line there. It is a press on the
        // same spot of the glass, as a finger's is: `click()` would first scroll the list.
        await scroll();
        start = await places(page);
        server.answer = undefined;
        await page.waitForTimeout(600);
        const [x, y, width, height] = start[where === 'end' ? start.length - 1 : 0]
          .split(' ')
          .map(Number);
        await page.mouse.click(x + width / 2, y + height / 2);
        await expect(refusal).toHaveCount(0);
        await stand('the line is gone again');
        await expect.poll(() => server.answer).toBeDefined();
        server.answer!();
        await expect(refusal).toBeVisible();
        await stand('refused a second time');
      });
    }

    test('dcpyc.12: the bottom menu covers no button at the end of the list', async ({ page }) => {
      await openGrounds(page, screen);
      await lessons(page).evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      expect(await buttons(page).last().evaluate(isOnTop)).toBe(true);
    });
  });
}

for (const screen of [screens[0], { width: 768, height: 1024 }]) {
  test(`dcpyc.12: the keyboard's way back is one line, clear of the horse, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openGrounds(page, screen);
    const start = await places(page);
    const name = page.getByRole('heading', { level: 2, name: horse.name });
    await name.focus();
    await page.keyboard.press('Shift+Tab');
    const wayBack = page.getByRole('button', { name: /Back to horses/ });
    await expect(wayBack).toBeFocused();
    expect(await wayBack.evaluate(isOnTop), 'it can be read').toBe(true);

    const lines = await wayBack.evaluate((button) => {
      const words = document.createRange();
      words.selectNodeContents(button);
      return new Set([...words.getClientRects()].map(({ top }) => Math.round(top))).size;
    });
    expect(lines).toBe(1);

    const box = (await wayBack.boundingBox())!;
    for (const [what, part] of [
      ['the portrait', page.locator('.tg-sheet__arch')],
      ['the name', name],
    ] as const) {
      const other = (await part.boundingBox())!;
      const isApart =
        box.x >= other.x + other.width ||
        other.x >= box.x + box.width ||
        box.y >= other.y + other.height ||
        other.y >= box.y + box.height;
      expect(isApart, `it does not cover ${what}`).toBe(true);
    }
    expect(await places(page), 'no Train button moves for it').toEqual(start);
  });
}
