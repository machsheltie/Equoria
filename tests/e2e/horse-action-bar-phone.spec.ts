/**
 * Horse page on a phone: every Quick Actions button can be reached (Equoria-3cju5).
 *
 * The row was centred and scrolled sideways, so where it did not fit its left
 * end (Feed, Train) lay before the start of the scroll and no swipe reached it.
 *
 * Each button is reached by a real touch swipe and by Tab and Shift+Tab, on a
 * real horse page against the real backend, at three phone widths with normal
 * and double text size. A foal's list of activities, which opens above Groom
 * Horse, is measured too.
 *
 * Each button that is safe to press is also really pressed, by finger and by
 * mouse, while only part of it is on the screen: the row must not move from
 * under the press.
 *
 * During a training cooldown the Train button is a whole sentence
 * (Equoria-iuh05): it must wrap, stay whole and leave Feed in sight.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { seedOwnedHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { csrfMutate } from './helpers/api';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

interface Horses {
  /** Has feed named but none in stock (Feed is refused), and no groom. */
  adultId: number;
  /** Has a groom, so Groom Horse opens the day's activities. */
  foalId: number;
  /** Has a trainer and trained just now, so it is on cooldown. */
  restingId: number;
}

const test = base.extend<object, { player: SeededPlayerSession; horses: Horses }>({
  player: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  horses: [
    async ({ player }, use) => {
      const prisma = await loadE2ePrisma();
      const adultId = player.starterHorseId;
      const { breedId } = await prisma.horse.findUniqueOrThrow({ where: { id: adultId } });
      const foal = await seedOwnedHorse(
        player,
        { breedId: breedId!, name: `Bar Foal ${adultId}`, sex: 'mare', age: 0 },
        { requireHorseListVisibility: false }
      );

      const market = await (await player.request.get('/api/v1/groom-marketplace')).json();
      const hired = await csrfMutate(player, 'POST', '/api/v1/groom-marketplace/hire', {
        marketplaceId: market.data.grooms[0].marketplaceId,
      });
      expect(hired.ok(), await hired.text()).toBe(true);
      const assigned = await csrfMutate(player, 'POST', '/api/v1/groom-assignments', {
        groomId: (await hired.json()).data.groom.id,
        horseId: foal.id,
        replacePrimary: true,
      });
      expect(assigned.ok(), await assigned.text()).toBe(true);
      // A new foal's birth card covers its page until the player continues.
      const seenCard = await csrfMutate(
        player,
        'POST',
        `/api/v1/horses/${foal.id}/birth-card/dismiss`
      );
      expect(seenCard.ok(), await seenCard.text()).toBe(true);

      const resting = await seedOwnedHorse(
        player,
        { breedId: breedId!, name: `Bar Resting ${adultId}`, sex: 'mare', age: 5 },
        { requireHorseListVisibility: false }
      );
      // The page shows only the player's own trainers, so one is really hired.
      const trainers = await (await player.request.get('/api/v1/trainers/marketplace')).json();
      const coach = await csrfMutate(player, 'POST', '/api/v1/trainers/marketplace/hire', {
        marketplaceId: trainers.data.trainers[0].marketplaceId,
      });
      expect(coach.ok(), await coach.text()).toBe(true);
      const coached = await csrfMutate(player, 'POST', '/api/v1/trainers/assignments', {
        trainerId: (await coach.json()).data.trainer.id,
        horseId: resting.id,
      });
      expect(coached.ok(), await coached.text()).toBe(true);
      await prisma.horse.update({
        where: { id: resting.id },
        data: { trainingCooldown: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
      });

      await use({ adultId, foalId: foal.id, restingId: resting.id });
    },
    { scope: 'worker' },
  ],
  storageState: async ({ player, horses: _horses }, use) => {
    await use(player.storageStatePath);
  },
});

test.use({ hasTouch: true });

// A refused Feed takes the feed off the horse, so each press of it needs it back.
async function restoreFeed({ adultId }: Horses): Promise<void> {
  const prisma = await loadE2ePrisma();
  await prisma.horse.update({
    where: { id: adultId },
    data: { equippedFeedType: 'basic', lastFedDate: null },
  });
}

test.beforeEach(async ({ horses }) => restoreFeed(horses));

const row = '[data-testid="horse-action-bar"] > div';
const buttons = `${row} button`;

async function open(page: Page, horseId: number, width: number, text: number): Promise<void> {
  await page.setViewportSize({ width, height: 667 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: text } });
  await page.goto(`/horses/${horseId}`, { waitUntil: 'domcontentloaded' });
  // The last button of the row, and the care read that names the groom press.
  await expect(page.getByTestId('action-list-for-sale')).toBeAttached({ timeout: 20_000 });
  await expect(
    page.locator('[data-testid="action-assign-groom"], [data-testid="action-groom-horse"]:enabled')
  ).toBeAttached();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The buttons that stand wholly on the screen and are what a finger would hit. */
const inSight = (page: Page) =>
  page.locator(buttons).evaluateAll((all) =>
    all
      .filter((button) => {
        const box = button.getBoundingClientRect();
        if (box.left < -0.5 || box.right > window.innerWidth + 0.5) return false;
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        // A disabled button lets the pointer through to the row.
        if ((button as HTMLButtonElement).disabled) return box.width > 0;
        return button.contains(document.elementFromPoint(x, y));
      })
      .map((button) => (button as HTMLElement).dataset.testid!)
  );

const allButtons = (page: Page) =>
  page
    .locator(buttons)
    .evaluateAll((all) => all.map((button) => (button as HTMLElement).dataset.testid!));

const scrolled = (page: Page) => page.locator(row).evaluate((element) => element.scrollLeft);

/** A finger dragged along the row: positive moves on to the later buttons. */
async function swipe(page: Page, distance: number): Promise<void> {
  const box = (await page.locator(row).boundingBox())!;
  const width = page.viewportSize()!.width;
  const session = await page.context().newCDPSession(page);
  const from = Math.round(distance > 0 ? width * 0.8 : width * 0.2);
  const y = Math.round(box.y + box.height / 2);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x: Math.round(x), y }],
    });
  await touch('touchStart', from);
  for (let step = 1; step <= 8; step += 1) await touch('touchMove', from - (distance * step) / 8);
  // The finger rests before it lifts, so that the row does not fly on.
  await page.waitForTimeout(150);
  await touch('touchMove', from - distance);
  await touch('touchEnd');
  await session.detach();
}

/** Swipe to one end, gathering every button that comes wholly into sight. */
async function swipeThrough(page: Page, direction: 1 | -1, seen: Set<string>): Promise<void> {
  const step = direction * Math.round(page.viewportSize()!.width * 0.2);
  for (let press = 0; press < 60; press += 1) {
    (await inSight(page)).forEach((id) => seen.add(id));
    const before = await scrolled(page);
    await swipe(page, step);
    await page.waitForTimeout(200);
    if ((await scrolled(page)) === before) return;
  }
  throw new Error('the row never stopped scrolling');
}

/** How much of a button is left on the screen for a press. */
const sliver = 24;

/** What pressing each button of the adult's row brings. None of them spends anything. */
const presses: Record<string, (_page: Page) => Promise<void>> = {
  // There is no feed in stock, so the server refuses: nothing is used up.
  'action-feed': (page) =>
    expect.soft(page.locator(row).getByRole('alert')).toContainText('couldn'),
  'action-train': (page) => expect.soft(page).toHaveURL(/\/(training|trainers)\?horseId=/),
  'action-enter-competition': (page) => expect.soft(page).toHaveURL(/\/competitions\?horseId=/),
  'action-assign-rider': (page) => expect.soft(page.getByRole('dialog')).toBeVisible(),
  'action-assign-groom': (page) => expect.soft(page).toHaveURL(/\/grooms\?horseId=/),
  'action-equip': (page) => expect.soft(page).toHaveURL(/\/horses\/\d+\/equip/),
  'action-shoe-horse': (page) => expect.soft(page).toHaveURL(/\/farrier\?horseId=/),
  'action-list-for-sale': (page) => expect.soft(page.getByRole('dialog')).toBeVisible(),
};

/**
 * Scroll the row until only a sliver of the button shows, at the right edge of
 * the screen or, for the first buttons, at the left; give the sliver's middle.
 */
const cutOff = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate(async (button, shows) => {
    const strip = button.closest('.horse-action-row')!;
    const frame = strip.getBoundingClientRect();
    const left = Math.max(frame.left, 0);
    const right = Math.min(frame.right, window.innerWidth);
    const box = () => button.getBoundingClientRect();
    strip.scrollLeft += box().left - (right - shows);
    if (box().left < right - shows - 2) strip.scrollLeft += box().right - (left + shows);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const from = Math.max(box().left, left);
    const to = Math.min(box().right, right);
    const x = (from + to) / 2;
    const y = box().top + box().height / 2;
    return {
      x,
      y,
      shown: to - from,
      width: box().width,
      hit: button.contains(document.elementFromPoint(x, y)),
    };
  }, sliver);

test.describe('Every Quick Actions button can be reached on a phone (Equoria-3cju5)', () => {
  for (const width of [320, 375, 390]) {
    for (const text of [16, 32]) {
      const screen = `${width} px, ${text} px text`;

      test(`by touch at ${screen}`, async ({ page, horses }, testInfo) => {
        test.setTimeout(90_000);
        await open(page, horses.adultId, width, text);
        await page.screenshot({ path: testInfo.outputPath('first.png') });

        expect.soft(await inSight(page), 'Feed is in sight first').toContain('action-feed');

        const all = await allButtons(page);
        const seen = new Set<string>();
        await swipeThrough(page, 1, seen);
        await swipeThrough(page, -1, seen);
        expect
          .soft(
            all.filter((id) => !seen.has(id)),
            'never wholly in sight'
          )
          .toEqual([]);

        // One row: no taller than its tallest button, the row's padding and a scroll bar.
        const height = await page.getByTestId('contextual-bottom-actions').evaluate((bar) => ({
          bar: bar.getBoundingClientRect().height,
          button: Math.max(
            ...[...bar.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height)
          ),
        }));
        console.log(`action bar at ${screen}: ${height.bar} px (button ${height.button} px)`);
        // The padding is 0.75rem above and below, so it grows with the text.
        expect.soft(height.bar).toBeLessThanOrEqual(height.button + 1.5 * text + 1 + 16);
      });

      test(`by keyboard at ${screen}`, async ({ page, horses }) => {
        await open(page, horses.adultId, width, text);
        const enabled = await page
          .locator(`${buttons}:enabled`)
          .evaluateAll((all) => all.map((button) => (button as HTMLElement).dataset.testid!));
        expect(enabled).toContain('action-feed');
        const focused = () =>
          page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid ?? '');

        await page.getByTestId(enabled[0]).focus();
        const cutOff: string[] = [];
        for (const [index, id] of enabled.entries()) {
          if (index > 0) await page.keyboard.press('Tab');
          expect(await focused()).toBe(id);
          if (!(await inSight(page)).includes(id)) cutOff.push(`Tab ${id}`);
        }
        for (const id of enabled.slice(0, -1).reverse()) {
          await page.keyboard.press('Shift+Tab');
          expect(await focused()).toBe(id);
          if (!(await inSight(page)).includes(id)) cutOff.push(`Shift+Tab ${id}`);
        }
        expect(cutOff).toEqual([]);
      });

      test(`a press on a partly shown button lands at ${screen}`, async ({ page, horses }) => {
        test.setTimeout(240_000);
        for (const pointer of ['finger', 'mouse'] as const) {
          for (const [testId, brings] of Object.entries(presses)) {
            await test.step(`${testId} by ${pointer}`, async () => {
              await restoreFeed(horses);
              await open(page, horses.adultId, width, text);
              const at = await cutOff(page, testId);
              expect(at.hit, `${testId} is under the press`).toBe(true);
              expect(at.shown, `${testId} is only partly shown`).toBeLessThan(at.width - 1);
              if (pointer === 'finger') await page.touchscreen.tap(at.x, at.y);
              else await page.mouse.click(at.x, at.y);
              await brings(page);
            });
          }
        }
      });

      test(`a refused Feed says so on screen at ${screen}`, async ({ page, horses }, testInfo) => {
        await open(page, horses.adultId, width, text);
        await page.getByTestId('action-feed').tap();
        const refusal = page.locator(row).getByRole('alert');
        await expect(refusal).toContainText('couldn');
        await page.screenshot({ path: testInfo.outputPath('refused.png') });
        // Its first words are on the screen without a swipe.
        await expect
          .poll(() =>
            refusal.evaluate((element) => {
              const box = element.getBoundingClientRect();
              return Math.min(box.right, window.innerWidth) - Math.max(box.left, 0);
            })
          )
          .toBeGreaterThanOrEqual(width * 0.6);
      });

      test(`the cooldown words are whole at ${screen}`, async ({ page, horses }, testInfo) => {
        await open(page, horses.restingId, width, text);
        const train = page.getByTestId('action-train');
        await expect(train).toContainText('Can train');
        expect.soft(await inSight(page), 'Feed is in sight first').toContain('action-feed');

        await train.evaluate((button) => button.scrollIntoView({ inline: 'nearest' }));
        await page.screenshot({ path: testInfo.outputPath('cooldown.png') });
        expect.soft(await inSight(page), 'the whole button').toContain('action-train');
        const clipped = await train.evaluate((button) => ({
          across: button.scrollWidth - button.clientWidth,
          down: button.scrollHeight - button.clientHeight,
          height: button.getBoundingClientRect().height,
        }));
        console.log(`cooldown button at ${screen}: ${clipped.height} px high`);
        // The press target reaches a quarter of the text size past the button.
        expect.soft(clipped.across).toBeLessThanOrEqual(text / 4);
        expect.soft(clipped.down).toBeLessThanOrEqual(text / 4);
        const sideways = await train.evaluate((button) => {
          const widest = () => document.documentElement.scrollWidth - window.innerWidth;
          const shown = widest();
          button.style.display = 'none';
          const hidden = widest();
          button.style.display = '';
          return { shown, hidden };
        });
        console.log(
          `page sideways at ${screen}: ${sideways.shown} px (${sideways.hidden} without)`
        );
        expect
          .soft(sideways.shown, 'the button widens nothing')
          .toBeLessThanOrEqual(sideways.hidden);
      });

      test(`a foal's activities can all be chosen at ${screen}`, async ({
        page,
        horses,
      }, testInfo) => {
        await open(page, horses.foalId, width, text);
        await page.getByTestId('action-groom-horse').tap();
        const picker = page.getByTestId('groom-activity-picker');
        await expect(picker).toBeAttached();
        await page.screenshot({ path: testInfo.outputPath('activities.png') });
        const hidden = await picker.locator('button').evaluateAll((all) =>
          all
            .filter((button) => {
              // A long list scrolls in its own box.
              button.scrollIntoView({ block: 'nearest' });
              const box = button.getBoundingClientRect();
              const hit = document.elementFromPoint(
                box.left + box.width / 2,
                box.top + box.height / 2
              );
              return (
                box.left < -0.5 || box.right > window.innerWidth + 0.5 || !button.contains(hit)
              );
            })
            .map((button) => button.textContent)
        );
        expect(hidden).toEqual([]);
      });
    }
  }

  // It used to grow for 150 ms after its words changed, moving the row under a
  // press or a scroll (Equoria-pwpoj).
  test('the cooldown button has its full width the moment its words change', async ({
    page,
    horses,
  }) => {
    // The real answer, held back only until the page is being watched.
    let release!: () => void;
    const released = new Promise<void>((done) => (release = done));
    await page.route('**/api/v1/training/status/*', async (route) => {
      await released;
      await route.continue();
    });
    await open(page, horses.restingId, 320, 16);
    const train = page.getByTestId('action-train');
    await expect(train).not.toContainText('Can train');

    const watch = await train.evaluateHandle((button) => ({
      widths: new Promise<{ first: number; settled: number }>((done) => {
        const width = () => button.getBoundingClientRect().width;
        new MutationObserver(async (_changes, observer) => {
          if (!button.textContent!.includes('Can train')) return;
          observer.disconnect();
          const first = width();
          await Promise.allSettled(button.getAnimations().map((running) => running.finished));
          done({ first, settled: width() });
        }).observe(button, { childList: true, characterData: true, subtree: true });
      }),
    }));
    release();
    const { first, settled } = await watch.evaluate(({ widths }) => widths);
    expect(first).toBe(settled);
  });

  test("on a computer a foal's activities open by Groom Horse", async ({ page, horses }) => {
    await open(page, horses.foalId, 1280, 16);
    const press = page.getByTestId('action-groom-horse');
    await press.click();
    const picker = page.getByTestId('groom-activity-picker');
    await expect(picker).toBeVisible();
    const list = (await picker.boundingBox())!;
    const button = (await press.boundingBox())!;
    expect(Math.abs(list.x + list.width / 2 - (button.x + button.width / 2))).toBeLessThanOrEqual(
      2
    );
    // Choosing would groom the foal for the day, so each choice is only tried.
    for (const choice of await picker.locator('button').all()) await choice.click({ trial: true });
  });

  test('on a computer the row stays in the middle', async ({ page, horses }) => {
    await open(page, horses.adultId, 1280, 16);
    const gaps = await page.locator(row).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        left: element.firstElementChild!.getBoundingClientRect().left - box.left,
        right: box.right - element.lastElementChild!.getBoundingClientRect().right,
      };
    });
    expect(gaps.left).toBeGreaterThan(16);
    expect(Math.abs(gaps.left - gaps.right)).toBeLessThanOrEqual(1);
  });
});
