/**
 * The Train buttons stand still on the Training Grounds (Equoria-dcpyc.12). One press pays,
 * with no confirm page, so nothing the sheet says may move a button under a finger that was
 * meant for another, or lie over one for good. The refusal is said at the foot of the sheet,
 * above the bottom menu; its coming and going is checked where it can do harm: with the list
 * scrolled to its end, where a shorter list would slide down.
 *
 * The welcome tour's card and its ring lie over none of it either: not over a button, a
 * refusal, a result or a Try Again, with or without a ring. And the page stays where the player
 * scrolls it: the ring's coming and going does not send it back, and a list under the pointer
 * does not hold it.
 *
 * Only a real browser lays the page out. The server's answers are given here.
 */
import { test, expect, type Page, type Route } from '@playwright/test';
import { horsePageApp, refuse, usualAnswers, type HorseAnswers } from './helpers/horsePageApp';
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

/** The Training Grounds' own answers; `answer` refuses the session being held. */
async function serveGrounds(page: Page, screen: Screen, own: HorseAnswers = {}) {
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
      ...own,
    },
    'today'
  );
  return server;
}

/** The page on its horse, at one screen's size. */
async function openGrounds(page: Page, screen: Screen, own?: HorseAnswers) {
  const server = await serveGrounds(page, screen, own);
  await page.goto('/training?horseId=1');
  await expect(buttons(page).first()).toBeEnabled();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // A button that has only just come takes no press (training-double-tap.spec.ts).
  await page.waitForTimeout(600);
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

/** Where the page stands, and the furthest it goes. */
const scrolled = (page: Page) =>
  page.evaluate(() => {
    const whole = document.documentElement;
    return { at: Math.round(window.scrollY), most: whole.scrollHeight - whole.clientHeight };
  });

/** The page is at its end, or its start, and is still there once all that follows has run. */
async function staysAt(page: Page, end: boolean, when: string) {
  const away = async () => {
    const { at, most } = await scrolled(page);
    return end ? most - at : at;
  };
  await expect.poll(away, `it arrives: ${when}`).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(await away(), `it stays: ${when}`).toBeLessThanOrEqual(1);
}

/** Turns the wheel over one part of the page until the page is at its end, or its start. */
async function wheelTo(page: Page, part: string, end: boolean) {
  const when = `the wheel over ${part}, to the page's ${end ? 'end' : 'start'}`;
  await expect
    .poll(
      async () => {
        // The middle of what the glass shows of it, between the game's two bars.
        const spot = await page.locator(part).evaluate((box) => {
          const { left, width, top, bottom } = box.getBoundingClientRect();
          const bars = getComputedStyle(document.documentElement);
          const head = Math.max(top, parseFloat(bars.scrollPaddingTop) || 0);
          const room = window.innerHeight - (parseFloat(bars.scrollPaddingBottom) || 0);
          const y = (head + Math.min(bottom, room)) / 2;
          const x = left + width / 2;
          return { x, y, isOver: box.contains(document.elementFromPoint(x, y)) };
        });
        expect(spot.isOver, `the pointer is over ${part}`).toBe(true);
        await page.mouse.move(spot.x, spot.y);
        await page.mouse.wheel(0, end ? 5000 : -5000);
        await page.waitForTimeout(400);
        const { at, most } = await scrolled(page);
        return end ? most - at : at;
      },
      // A list scrolls to its own end first; the browser gives the page the next turn.
      { message: when, intervals: [600], timeout: 12_000 }
    )
    .toBeLessThanOrEqual(1);
  await staysAt(page, end, when);
}

for (const screen of screens) {
  test.describe(`the Training Grounds at ${screenName(screen)}`, () => {
    for (const [part, path] of [
      ['.tg-finder__herd', '/training'],
      ['.tg-sheet__lessons', '/training?horseId=1'],
    ]) {
      test(`dcpyc.12: the page scrolls on, down and up, with the pointer over ${part}`, async ({
        page,
      }) => {
        await serveGrounds(page, screen);
        await page.goto(path);
        await expect(page.locator(part).getByRole('button').first()).toBeEnabled();
        expect((await scrolled(page)).most, 'there is a foot to scroll to').toBeGreaterThan(20);
        await wheelTo(page, part, true);
        await wheelTo(page, part, false);
      });
    }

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

// ── The welcome tour ────────────────────────────────────────────────────────

const tourScreens: Screen[] = [
  ...screens,
  { width: 1366, height: 650 },
  { width: 390, height: 667 },
];

/** A new player, at the tour's Training step. */
const onTour = (): HorseAnswers => {
  const { user } = usualAnswers()['/auth/profile'] as { user: object };
  return {
    '/auth/profile': { user: { ...user, completedOnboarding: false, onboardingStep: 8 } },
  };
};

/** The tour's words, wherever and in whichever form they are drawn. */
const tourCard = (page: Page) => page.getByText(/^Step 8 (of|\/) 10$/i).locator('..');
const ringed = (page: Page) => page.locator('[style*="onboarding-ring-pulse"]');
/** The tour looks for its target once on arrival; a new size makes it look again. */
const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('resize')));

/**
 * The tour's card and the glass, by the browser's own account: at each point of the card, what
 * is drawn over it and what it hides. The browser gives a point's elements from the top down, so
 * only those after the card are beneath it. (The game's top bar, once the page is scrolled, is
 * over the card and hidden by nothing of the card's.)
 */
const aroundTheCard = (page: Page) =>
  tourCard(page).evaluate((card) => {
    const { left, top, right, bottom } = card.getBoundingClientRect();
    const said = 'button, a, input, label, [role="alert"], [role="status"], .tg-sheet__refusal';
    const over = new Set<string>();
    const beneath = new Set<string>();
    const name = (element: Element) =>
      (element.getAttribute('aria-label') ?? element.textContent ?? '').trim();
    for (let x = left + 1; x < right; x += 6) {
      for (let y = top + 1; y < bottom; y += 6) {
        const stack = document.elementsFromPoint(x, y);
        const at = stack.findIndex((element) => card.contains(element));
        if (at < 0) continue;
        for (const element of stack.slice(0, at)) over.add(name(element).slice(0, 60));
        for (const element of stack.slice(at + 1)) {
          const part = card.contains(element) ? null : element.closest(said);
          if (part) beneath.add(name(part));
        }
      }
    }
    return { over: [...over], beneath: [...beneath] };
  });

/** Every control of the page that the player cannot bring out into the open by scrolling. */
const outOfReach = (page: Page) =>
  page.getByTestId('training-page').evaluate((grounds) => {
    const lost: string[] = [];
    for (const control of grounds.querySelectorAll<HTMLElement>('button, a, input')) {
      // The keyboard's way back is drawn only while it has focus; the list behind a phone's
      // open horse is away.
      const isSeen = control.checkVisibility({ visibilityProperty: true });
      if (!isSeen || control.matches('.tg-sheet__tolist')) continue;
      const canPress = (['center', 'start', 'end'] as const).some((block) => {
        control.scrollIntoView({ block, behavior: 'instant' });
        const { x, y, width, height } = control.getBoundingClientRect();
        return [2, height / 2, height - 2].every((down) => {
          const top = document.elementFromPoint(x + width / 2, y + down);
          return top !== null && (control.contains(top) || top.closest('label')?.contains(control));
        });
      });
      if (!canPress) lost.push(control.getAttribute('aria-label') ?? control.textContent ?? '');
    }
    window.scrollTo(0, 0);
    grounds.querySelectorAll('.tg-finder__herd, .tg-sheet__lessons').forEach((box) => {
      box.scrollTop = 0;
    });
    return lost;
  });

async function isClear(page: Page, when: string) {
  await places(page); // two frames
  expect((await aroundTheCard(page)).beneath, `the card covers nothing: ${when}`).toEqual([]);
}
/** As `isClear`, with the page scrolled either way too, and every control within reach. */
async function isClearThroughout(page: Page, when: string) {
  await isClear(page, when);
  for (const end of [true, false]) {
    await page.locator('.tg-finder__herd, .tg-sheet__lessons').evaluateAll((boxes, toEnd) => {
      for (const box of boxes) box.scrollTop = toEnd ? box.scrollHeight : 0;
      const whole = document.documentElement;
      window.scrollTo(0, toEnd ? whole.scrollHeight : 0);
    }, end);
    const where = `${when}, scrolled to its ${end ? 'end' : 'start'}`;
    await staysAt(page, end, where);
    await isClear(page, where);
    // At its start the page has the whole card in the open, to be read and pressed.
    if (!end) {
      expect((await aroundTheCard(page)).over, `nothing lies over the card: ${when}`).toEqual([]);
    }
  }
  expect(await outOfReach(page), `every control can be reached: ${when}`).toEqual([]);
}

for (const screen of tourScreens) {
  const isPhone = screen.width < 731;
  test.describe(`the welcome tour at ${screen.width} x ${screen.height}`, () => {
    for (const how of ['script', 'wheel'] as const) {
      test(`dcpyc.12: with its ring, the page stays where it is scrolled, by ${how}`, async ({
        page,
      }) => {
        await serveGrounds(page, screen, onTour());
        await page.goto('/training');
        const part = isPhone ? '.tg-finder__herd' : '.tg-sheet__lessons';
        await expect(page.locator(part).getByRole('button').first()).toBeEnabled();
        await lookAgain(page);
        await expect(ringed(page)).toBeVisible();
        // Twice: the ring has gone and come again by the second time.
        for (const end of [true, false, true, false]) {
          if (how === 'wheel') {
            await wheelTo(page, part, end);
            continue;
          }
          await page.evaluate((toEnd) => {
            window.scrollTo(0, toEnd ? document.documentElement.scrollHeight : 0);
          }, end);
          await staysAt(page, end, `sent to its ${end ? 'end' : 'start'}`);
        }
        // Firefox turns the page back before the list: a button still scrolled away has no ring.
        await page.locator(part).evaluate((box) => {
          box.scrollTop = 0;
        });
        await expect(ringed(page), 'the ring is back').toBeVisible();
      });
    }

    test('dcpyc.12: its card covers nothing on arrival, ringed or not', async ({ page }) => {
      let skips = 0;
      page.on('request', (sent) => {
        if (sent.url().includes('complete-onboarding')) skips += 1;
      });
      await serveGrounds(page, screen, onTour());
      await page.goto('/training');
      await expect(
        isPhone ? page.getByRole('button', { name: /^Elegant Beauty/ }) : buttons(page).first()
      ).toBeVisible();
      await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
      await isClearThroughout(page, 'as it arrives');
      await lookAgain(page);
      await expect(ringed(page)).toBeVisible();
      await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
      await isClearThroughout(page, 'with a ring');

      if (isPhone) {
        // A row as wide as the glass is ringed inside itself, at the pulse's widest (6 px) too:
        // the ring touches neither the search box above nor the horse below, and has its sides.
        const ring = (await ringed(page).boundingBox())!;
        const row = (await page.locator('.tg-line[data-onboarding-target]').boundingBox())!;
        expect(ring.x - 6).toBeGreaterThanOrEqual(row.x);
        expect(ring.y - 6).toBeGreaterThanOrEqual(row.y);
        expect(ring.x + ring.width + 6).toBeLessThanOrEqual(row.x + row.width);
        expect(ring.y + ring.height + 6).toBeLessThanOrEqual(row.y + row.height);
        return;
      }
      // Its button scrolled away under the horse's name: no ring is left over the name.
      await lookAgain(page);
      await expect(ringed(page)).toBeVisible();
      await lessons(page).evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      await expect(ringed(page)).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(skips).toBe(0);
    });

    test('dcpyc.12: its card covers no refusal and no Train button', async ({ page }) => {
      const server = await openGrounds(page, screen, onTour());
      await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
      await isClearThroughout(page, 'over an open horse');
      await buttons(page).first().click();
      await expect.poll(() => server.answer).toBeDefined();
      server.answer!();
      const refusal = page.getByRole('alert');
      await expect(refusal).toBeVisible();
      expect(await refusal.evaluate(isOnTop), 'the refusal can be read').toBe(true);
      await isClearThroughout(page, 'refused');
      await lookAgain(page);
      await isClearThroughout(page, 'refused, and looked for its target again');
      expect(await refusal.evaluate(isOnTop), 'the refusal can still be read').toBe(true);
    });

    for (const [what, own] of [
      ['the horse', { '/training-grounds/1': refuse(500) }],
      ['the fee', { '/trainers/assignments': refuse(500) }],
      ['the list', { '/training-grounds': refuse(500) }],
    ] as [string, HorseAnswers][]) {
      test(`dcpyc.12: its card covers no Try Again when ${what} cannot be read`, async ({
        page,
      }) => {
        await serveGrounds(page, screen, { ...onTour(), ...own });
        await page.goto(what === 'the list' ? '/training' : '/training?horseId=1');
        const again = page.getByRole('button', { name: 'Try Again' });
        // The game asks several times before it says so.
        await expect(again).toBeVisible({ timeout: 20_000 });
        await expect(tourCard(page)).toBeVisible();
        if (what === 'the fee') {
          expect(await again.evaluate(isOnTop), 'Try Again is there to press').toBe(true);
        }
        await isClearThroughout(page, `${what} cannot be read`);
      });
    }

    test('dcpyc.12: its card and ring cover no result', async ({ page }) => {
      let done = false;
      const trained = {
        reason: null,
        reasonKind: 'trained',
        nextEligibleAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      };
      const others = [2, 3, 4, 5, 6, 7, 8].map((id) => ({
        ...horse,
        id,
        name: `Bold Heritage ${id}`,
        ...status,
        entered: [],
      }));
      const list = (route: Route) => {
        const horses = done ? others : [{ ...horse, ...status, entered: [] }, ...others];
        const counts = { ready: horses.length, trained: done ? 1 : 0, noTrainer: 0, ineligible: 0 };
        return route.fulfill({
          json: { success: true, data: { counts, total: 8, page: 1, totalPages: 1, horses } },
        });
      };
      const sheet = (route: Route) =>
        route.fulfill({
          json: {
            success: true,
            data: {
              ...(done ? trained : status),
              horse,
              group: done ? 'trained' : 'ready',
              trainer: { name: 'Owen Hale' },
              gain: done ? null : 5,
              care: { fedToday: true, shodThisWeek: false, hasTack: false },
              shows: [],
              disciplines: disciplines.map((name) => ({
                name,
                standing: done && name === disciplines[0] ? 20 : 15,
                level: 1,
              })),
            },
          },
        });
      await openGrounds(page, screen, {
        ...onTour(),
        '/training-grounds': list,
        '/training-grounds/1': sheet,
        'POST /training/train': (route: Route) => {
          done = true;
          return route.fulfill({ json: { success: true, message: 'server words' } });
        },
      });
      await lookAgain(page);
      await buttons(page).first().click();
      const result = page.getByText('Elegant Beauty · Barrel Racing · 15 → 20');
      await expect(result).toBeVisible();
      if (isPhone) {
        await expect(page.getByRole('searchbox')).toBeVisible();
        await lookAgain(page);
        await expect(ringed(page)).toBeVisible();
      }
      expect(await result.evaluate(isOnTop), 'the result can be read').toBe(true);
      await isClearThroughout(page, 'after a session');
      expect(await result.evaluate(isOnTop), 'the result can still be read').toBe(true);
    });
  });
}

test('dcpyc.12: search and "Entered in shows" are as tall as a finger needs', async ({ page }) => {
  await openGrounds(page, screens[0]);
  for (const part of ['.tg-finder__find', '.tg-finder__entered']) {
    expect((await page.locator(part).boundingBox())!.height, part).toBeGreaterThanOrEqual(44);
  }
});
