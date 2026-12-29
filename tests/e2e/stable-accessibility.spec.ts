/**
 * The stable page for everyone (Equoria-7ho8q.6.10): each of its states with axe, the
 * contrast of its words over the painting, a visible ring at every stop of the keyboard,
 * reduced motion, the contrast themes of Windows, and a browser zoomed to 200%. The real
 * game in a real browser; only the server's answers are given, so that every state and
 * every kind of card is there. accessibility.spec.ts opens the page with the real server.
 *
 * Not measured here: Safari, Firefox, and a real screen reader.
 */
import { test, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import {
  assertNoCriticalA11yViolations,
  faintSigns,
  focusedStop,
  sampledContrast,
  type FocusedStop,
} from './helpers/accessibility';
import { screenName, setTextSize } from './helpers/rosterPage';
import { answersOf, failed, stablePageApp, type AnswerMap } from './helpers/stablePageApp';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(90_000);

const day = 86_400_000;
const moment = (days: number) => new Date(Date.now() + days * day).toISOString();

/** Every pill, health, picture and mark a card can have, twice over. */
const kinds: Record<string, unknown>[] = [
  { breedingState: 'inFoal', inFoalSinceDate: moment(-3) },
  { breedingState: 'inFoal', inFoalSinceDate: moment(-9) },
  { breedingState: 'requestWaiting' },
  { breedingState: 'atStud', sex: 'Stallion' },
  { breedingState: 'resting', breedingCooldownEndsAt: moment(3) },
  { breedingState: 'retired', ageYears: 23 },
  { hasChampionship: true, name: 'Moonlit Song of the Quiet Silver Bay' },
  { displayedHealth: 'Bad', lastFedDate: moment(-9) },
  { sex: 'Filly', ageYears: 1, imageUrl: null, breed: { id: 2, name: 'Unpainted' } },
  { sex: 'Colt', ageYears: 2, lastGroomed: moment(-2) },
  { trainingCooldown: moment(4), lastShod: moment(-8) },
  { lastVettedDate: null, lastShod: null },
];
const horses = [...kinds, ...kinds].map((kind, index) => ({
  id: index + 1,
  name: `Horse ${index + 1}`,
  sex: 'Mare',
  ageYears: 6,
  breed: { id: 1, name: 'Morgan' },
  imageUrl: '/images/breeds/morgan/whitegrey.webp',
  phenotype: { colorName: 'White Grey' },
  displayedHealth: 'Good',
  vetHealth: 'Good',
  feedHealth: 'Good',
  lastFedDate: moment(0),
  lastGroomed: moment(0),
  lastShod: moment(0),
  lastVettedDate: gameCalendarDate(new Date()),
  breedingState: 'breedable',
  ...kind,
}));
const housed = horses.map(({ id, name }) => ({ id, name, customBarnId: id <= 5 ? 20 : null }));
const answers = (more: object = {}) =>
  answersOf({
    horses,
    trainable: horses.map(({ id }) => ({ id, canTrain: id % 12 === 0 })),
    barns: {
      slots: 3,
      horses: housed,
      barns: [
        { id: 20, name: 'Show String', isActive: false, horses: housed.slice(0, 5) },
        { id: 21, name: 'Young Hopefuls', isActive: false, horses: [] },
      ],
    },
    shows: [
      {
        showId: 1,
        name: 'Frost Fair Classic',
        discipline: 'Dressage',
        showType: 'ridden',
        runDate: moment(2),
        horseCount: 3,
      },
    ],
    ...more,
  });

const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
type Size = typeof wide;

const cards = (page: Page) => page.getByTestId('horse-card');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** Longer than the page holds back the second half of a double click. */
const secondClickIsOver = (page: Page) => page.waitForTimeout(450);

interface State {
  name: string;
  answers?: () => AnswerMap;
  address?: string;
  /** From the page as it opens to this state. */
  reach: (page: Page) => Promise<void>;
  only?: Size;
  /** It covers the rest of the page. */
  covers?: string;
}

const states: State[] = [
  { name: 'cards', reach: (page) => expect(cards(page)).toHaveCount(24) },
  {
    name: 'list',
    reach: async (page) => {
      await button(page, 'List view').click();
      await expect(page.getByRole('table')).toBeVisible();
      await secondClickIsOver(page);
    },
  },
  {
    name: 'Refine open',
    address: '/?health=needsCare',
    reach: async (page) => {
      await button(page, /^Refine/).click();
      await expect(page.getByRole('heading', { name: 'Refine' })).toBeFocused();
      // A choice that would leave no horse is dimmed: its words stay readable under the pointer.
      await page.locator('.refine-choice[data-none]').first().hover();
    },
  },
  {
    name: "Tonight's Care folded away",
    only: wide,
    reach: async (page) => {
      await button(page, /^Hide Tonight's Care/).click();
      await expect(button(page, /^Show Tonight's Care/)).toBeVisible();
      await secondClickIsOver(page);
    },
  },
  {
    name: 'care sheet open',
    only: phone,
    covers: '[role="dialog"]',
    reach: async (page) => {
      await button(page, /Fed/).first().click();
      await expect(page.getByRole('dialog', { name: "Tonight's Care" })).toBeVisible();
    },
  },
  {
    name: 'one of the own barns, its form open',
    address: '/?barn=20',
    reach: async (page) => {
      await expect(cards(page)).toHaveCount(5);
      await button(page, 'Edit Barn').click();
      await expect(button(page, 'Remove Barn')).toBeVisible();
    },
  },
  {
    // The name editor on the plate, with what it says when a save fails (Equoria-erliz).
    name: 'naming the stable, not saved',
    answers: () => ({
      ...answers({ user: { stableName: null } }),
      'PUT /auth/profile': failed,
    }),
    reach: async (page) => {
      await button(page, 'Name your stable').click();
      await page.getByRole('textbox', { name: 'Stable name' }).fill('Moonlit Meadow');
      await button(page, 'Save').click();
      await expect(page.locator('.stable-plate__form').getByRole('alert')).toContainText(
        'Your stable name was not saved.'
      );
    },
  },
  {
    name: 'nothing found',
    address: '/?search=nobody',
    reach: (page) => expect(page.locator('.refine-nomatch')).toBeVisible(),
  },
  {
    name: 'no horses',
    answers: () => answers({ horses: [], barns: { slots: 0, horses: [], barns: [] }, shows: [] }),
    reach: (page) => expect(page.getByText('Your stalls are ready')).toBeVisible(),
  },
  {
    name: 'failed read',
    answers: () => ({ ...answers(), '/horses': failed }),
    reach: (page) =>
      expect(page.getByText('Your horses could not be loaded')).toBeVisible({ timeout: 30_000 }),
  },
];

async function reach(page: Page, state: State, size: Size) {
  await page.setViewportSize(size);
  await stablePageApp(page, state.answers?.() ?? answers());
  await page.goto(state.address ?? '/');
  await expect(page.locator('.stable-page')).toBeVisible();
  await state.reach(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

for (const size of [wide, phone]) {
  test.describe(`at ${screenName(size)}`, () => {
    for (const state of states) {
      if (state.only && state.only !== size) continue;
      test(`${state.name}: axe finds nothing, and the words stand out from the painting`, async ({
        page,
      }) => {
        const label = `stable-${state.name}-${size.width}`.replace(/\W+/g, '-');
        await reach(page, state, size);
        await assertNoCriticalA11yViolations(page, label);
        await sampledContrast(page, label, state.covers);
      });
    }
  });
}

test('a chosen choice that finds no horse keeps its gold words under the pointer', async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await stablePageApp(page, answers());
  // No Unpainted needs care.
  await page.goto('/?health=needsCare&breed=Unpainted&refine=open');
  const chosen = page
    .locator('.refine-choice[data-none]:has(:checked)')
    .filter({ hasText: 'Needs care' });
  await expect(chosen).toHaveCount(1);
  const colors = () =>
    chosen.evaluate(async (choice) => {
      // The colors fade into each other: read them once they have settled.
      const fades = choice.getAnimations({ subtree: true });
      await Promise.all(fades.map((fade) => fade.finished));
      return [choice, choice.querySelector('.refine-choice__count')!].map(
        (part) => getComputedStyle(part).color
      );
    });
  await page.mouse.move(0, 0);
  const away = await colors();
  await chosen.hover();
  expect(await colors()).toEqual(away);
});

/**
 * Whether the screen changes around what holds the keyboard when it lets go: a ring may
 * be drawn by the row or the field around it.
 */
async function showsFocus(page: Page): Promise<boolean> {
  const own = await page.evaluateHandle(() => document.activeElement as HTMLElement);
  const box = await own.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    // Room for the ring of the field a search box stands in.
    const left = Math.max(0, x - 16);
    const top = Math.max(0, y - 16);
    return {
      x: left,
      y: top,
      width: Math.min(innerWidth, x + width + 16) - left,
      height: Math.min(innerHeight, y + height + 16) - top,
    };
  });
  const shoot = async () =>
    (await page.screenshot({ clip: box, animations: 'disabled' })).toString('base64');
  const held = await shoot();
  await own.evaluate((element) => element.blur());
  const left = await shoot();
  await own.evaluate((element) => element.focus({ preventScroll: true }));
  const changed = await page.evaluate(
    async (pngs) => {
      const [one, other] = await Promise.all(
        pngs.map(async (png) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${png}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          const pen = canvas.getContext('2d')!;
          pen.drawImage(picture, 0, 0);
          return pen.getImageData(0, 0, picture.width, picture.height).data;
        })
      );
      let count = 0;
      for (let at = 0; at < one.length; at += 4) {
        const by = [0, 1, 2].map((part) => Math.abs(one[at + part] - other[at + part]));
        if (Math.max(...by) > 60) count += 1;
      }
      return count;
    },
    [held, left]
  );
  // At least a line of 1 px along half of the way round it.
  return changed >= box.width + box.height - 64;
}

/** Tab from the start of the page to its end; where the keyboard cannot be seen. */
async function stopsUnseen(page: Page, isCovered: boolean) {
  // Let go of what the state holds, and begin at the top; an open dialog keeps it.
  if (!isCovered)
    await page.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
  const unseen: FocusedStop[] = [];
  let stops = 0;
  for (; stops < 200; stops += 1) {
    await page.keyboard.press('Tab');
    const stop = await focusedStop(page);
    if (stop.tag === 'body') break;
    // Once round a dialog, which keeps the keyboard.
    const isBack = await page.evaluate(() => {
      const held = document.activeElement as HTMLElement;
      if (held.dataset.wasHeld) return true;
      held.dataset.wasHeld = 'true';
      return false;
    });
    if (isBack) break;
    if (!stop.outlineIndicator && !(await showsFocus(page))) unseen.push(stop);
  }
  expect(stops, 'the keyboard went round').toBeGreaterThan(3);
  expect(stops, 'the keyboard came to the end').toBeLessThan(200);
  return unseen;
}

for (const size of [wide, phone]) {
  for (const state of states) {
    if (state.only && state.only !== size) continue;
    test(`the keyboard can be seen at every stop: ${state.name}, at ${screenName(size)}`, async ({
      page,
    }) => {
      await reach(page, state, size);
      expect(await stopsUnseen(page, !!state.covers)).toEqual([]);
    });
  }
}

/* ─── Reduced motion ─────────────────────────────────────────────────── */

/** From now on the page notes whatever moves, frame by frame. */
const noteMotion = (page: Page) =>
  page.evaluate(() => {
    const moved = new Set<string>();
    Object.assign(window, { moved });
    const look = () => {
      for (const motion of document.getAnimations()) {
        const effect = motion.effect as KeyframeEffect | null;
        if (motion.playState !== 'running' || !effect) continue;
        // A few hundredths of a millisecond is how some styles say "at once".
        if (Number(effect.getComputedTiming().duration) < 1) continue;
        const what = (motion as CSSAnimation).animationName;
        const how = (motion as CSSTransition).transitionProperty;
        moved.add(`${(effect.target as Element)?.className}: ${what ?? how}`);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

/** Everything on the page that a player can make move; what did. */
async function motionSeen(page: Page, isWide: boolean) {
  await noteMotion(page);
  await cards(page).first().hover();
  await page.waitForTimeout(300);
  await button(page, 'Needs Care').hover();
  await page.waitForTimeout(300);
  await button(page, /^Refine/).click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (!isWide) {
    await button(page, /Fed/).first().click();
    await expect(page.getByRole('dialog', { name: "Tonight's Care" })).toBeVisible();
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  await page.getByRole('tab', { name: 'Mares' }).click();
  await page.waitForTimeout(300);
  await button(page, 'List view').click();
  await expect(page.getByRole('table')).toBeVisible();
  await page.waitForTimeout(600);
  return page.evaluate(() => [...(window as unknown as { moved: Set<string> }).moved]);
}

for (const size of [wide, phone]) {
  for (const how of ['the computer asks', "the game's own switch is on"] as const) {
    test(`nothing moves when ${how} for less motion, at ${screenName(size)}`, async ({ page }) => {
      const isSystem = how === 'the computer asks';
      await page.emulateMedia({ reducedMotion: isSystem ? 'reduce' : 'no-preference' });
      const asked = answers({ user: { preferences: { reducedMotion: !isSystem } } });
      await reach(page, { ...states[0], answers: () => asked }, size);
      expect(await motionSeen(page, size === wide)).toEqual([]);
    });
  }

  test(`the same steps do move for everybody else, at ${screenName(size)}`, async ({ page }) => {
    await reach(page, states[0], size);
    expect((await motionSeen(page, size === wide)).length).toBeGreaterThan(0);
  });
}

/* ─── The contrast themes of Windows ─────────────────────────────────── */

test.describe('in a contrast theme of Windows', () => {
  /** Those of `parts` with no line of their own around them, by the theme's colors. */
  const withoutEdge = (page: Page, parts: string) =>
    page.locator(parts).evaluateAll((all) => {
      const ground = getComputedStyle(document.body).backgroundColor;
      return all
        .filter((part) => {
          const { width, height } = part.getBoundingClientRect();
          return width > 1 && height > 1;
        })
        .filter((part) => {
          const look = getComputedStyle(part);
          const lines = (['Top', 'Right', 'Bottom', 'Left'] as const).map(
            (side) =>
              look[`border${side}Style`] !== 'none' &&
              parseFloat(look[`border${side}Width`]) > 0 &&
              look[`border${side}Color`] !== ground
          );
          const outline = look.outlineStyle !== 'none' && parseFloat(look.outlineWidth) > 0;
          return !outline && !lines.every(Boolean);
        })
        .map((part) => `${part.className}: ${part.textContent?.slice(0, 30)}`);
    });
  /**
   * Those of `parts` that still stand on a painted ground: the theme sets the color of
   * lines and words to go with its own ground, and black lines on a night sky are lost.
   */
  const onPaint = (page: Page, parts: string) =>
    page.locator(parts).evaluateAll((all) =>
      all
        .filter((part) => {
          for (let at: Element | null = part; at; at = at.parentElement) {
            const own = getComputedStyle(at);
            if (own.backgroundImage !== 'none') return true;
            if (own.backgroundColor.startsWith('rgb(')) return false;
          }
          return true;
        })
        .map((part) => `${part.className}: ${part.textContent?.slice(0, 30)}`)
    );
  /** Words painted in the color of the ground they stand on. */
  const lostWords = (page: Page) =>
    page.locator('.stable-page *').evaluateAll((all) =>
      all
        .filter((part) =>
          [...part.childNodes].some((n) => n instanceof Text && n.textContent?.trim())
        )
        .filter((part) => {
          let ground = 'rgba(0, 0, 0, 0)';
          for (let at: Element | null = part; at && ground.endsWith(', 0)'); at = at.parentElement)
            ground = getComputedStyle(at).backgroundColor;
          return getComputedStyle(part).color === ground;
        })
        .map((part) => `${part.className}: ${part.textContent?.slice(0, 30)}`)
    );
  /** The chosen one of a pair looks different from the other. */
  const look = (page: Page, part: string) =>
    page
      .locator(part)
      .first()
      .evaluate((element) => {
        const own = getComputedStyle(element);
        return [
          own.color,
          own.backgroundColor,
          own.borderColor,
          own.borderWidth,
          own.outline,
        ].join();
      });

  const needy: State = {
    name: 'those that need care',
    address: '/?health=needsCare',
    reach: (page) => expect(cards(page)).not.toHaveCount(0),
  };

  for (const [size, theme] of [
    [wide, 'light'],
    [wide, 'dark'],
    [phone, 'light'],
    [phone, 'dark'],
  ] as const) {
    test(`${theme}: cards, care, tools and list keep their edges and words, at ${screenName(size)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: theme });
      await reach(page, needy, size);
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      for (const parts of [
        '.stable-card, .stable-card__pill, .stable-card__mark',
        '.stable-pill, .stable-switch, .stable-tabs__tab',
      ]) {
        expect(await withoutEdge(page, parts)).toEqual([]);
        expect(await onPaint(page, parts)).toEqual([]);
      }
      expect(await lostWords(page)).toEqual([]);
      for (const [on, off] of [
        ['.stable-tabs__tab[aria-selected="true"]', '.stable-tabs__tab[aria-selected="false"]'],
        ['.stable-switch__side[aria-pressed="true"]', '.stable-switch__side[aria-pressed="false"]'],
        ['.stable-care[aria-pressed="true"]', '.stable-refine-pill'],
      ]) {
        expect(await look(page, on), on).not.toBe(await look(page, off));
      }
      if (size === phone) await button(page, /Fed/).first().click();
      await expect(page.getByRole('heading', { name: "Tonight's Care" })).toBeVisible();
      expect(await withoutEdge(page, '.care-counts__box')).toEqual([]);
      expect(await onPaint(page, '.care-counts__box, .care-side, .care-sheet')).toEqual([]);
      // It meets the edge of the screen on its other sides.
      const line = page.locator(size === phone ? '.care-sheet' : '.care-side');
      await expect(line).toHaveCSS(
        size === phone ? 'border-top-width' : 'border-left-width',
        '1px'
      );
      expect(await lostWords(page)).toEqual([]);
      if (size === phone) await page.keyboard.press('Escape');

      await button(page, 'List view').click();
      await expect(page.getByRole('table')).toBeVisible();
      expect(await lostWords(page), 'list').toEqual([]);
      const rows = page.locator('.roster-ledger tbody tr');
      const lines = await rows.evaluateAll((all) =>
        all.map((row) =>
          [row, ...row.children].some((part) => {
            const own = getComputedStyle(part);
            return parseFloat(own.borderTopWidth) + parseFloat(own.borderBottomWidth) > 0;
          })
        )
      );
      expect(lines.length).toBeGreaterThan(3);
      expect(lines.slice(1), 'a line between the rows').not.toContain(false);
    });
  }

  // The theme recolors words and edges, but not the lines inside a drawing. These four
  // states hold every sign the page has.
  for (const theme of ['light', 'dark'] as const) {
    for (const [size, name] of [
      [wide, 'cards'],
      [wide, 'list'],
      [wide, "Tonight's Care folded away"],
      [phone, 'cards'],
      [phone, 'list'],
      [phone, 'care sheet open'],
    ] as const) {
      const state = states.find((one) => one.name === name)!;
      test(`${theme}, ${name}: every sign stands out from its ground, at ${screenName(size)}`, async ({
        page,
      }) => {
        await page.emulateMedia({ forcedColors: 'active', colorScheme: theme });
        await reach(page, state, size);
        expect(await faintSigns(page, state.covers ?? '.stable-page')).toEqual([]);
      });
    }

    test(`${theme}: the heart on the folded strip is filled in the theme's color`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: theme });
      await reach(page, states.find((one) => one.name === "Tonight's Care folded away")!, wide);
      const words = await page
        .locator('.care-side__left')
        .first()
        .evaluate((line) => getComputedStyle(line).color);
      await expect(page.locator('.care-side__left svg').first()).toHaveCSS('fill', words);
    });
  }
});

/* ─── A browser zoomed to 200% ───────────────────────────────────────── */

/** Words on the page whose end is cut off, and cannot be scrolled to. */
const cutWords = (page: Page) =>
  page.locator('.stable-page *, [role="dialog"] *').evaluateAll((all) =>
    all.flatMap((part) => {
      const own = [...part.childNodes].filter(
        (node) => node instanceof Text && node.textContent?.trim()
      );
      if (own.length === 0 || part.closest('[inert]')) return [];
      const words = document.createRange();
      words.setStartBefore(own[0]);
      words.setEndAfter(own[own.length - 1]);
      const { left, right, width } = words.getBoundingClientRect();
      if (width === 0) return [];
      for (let at: Element | null = part; at && at !== document.body; at = at.parentElement) {
        const look = getComputedStyle(at);
        const box = at.getBoundingClientRect();
        // Words for a screen reader alone, drawn 1 px large.
        if (box.width <= 1 || box.height <= 1) return [];
        if (look.overflowX === 'auto' || look.overflowX === 'scroll') return [];
        if (look.overflowX === 'visible') continue;
        if (right > box.right + 1 || left < box.left - 1)
          return [`${part.className}: ${part.textContent?.trim().slice(0, 40)}`];
      }
      return right > innerWidth + 1 || left < -1 ? [`off the page: ${part.textContent}`] : [];
    })
  );
const slidesBy = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [what, size, text] of [
  // A window of 1440 by 900 at 200% is laid out as one of half its size.
  ['a window at 200%', { width: 720, height: 450 }, 16],
  ['a smaller window at 200%', { width: 640, height: 512 }, 16],
  ['double text on a computer', wide, 32],
  ['double text on a phone', phone, 32],
] as const) {
  for (const state of states) {
    // The fold button stands beside the horses, from 1200 px; the sheet opens below that.
    if (state.only && state.only.width >= 1200 !== size.width >= 1200) continue;
    test(`${what}, ${state.name}: nothing is cut off or slides sideways`, async ({ page }) => {
      if (text > 16) await setTextSize(page, text);
      await reach(page, state, size);
      expect(await slidesBy(page)).toBe(0);
      expect(await cutWords(page)).toEqual([]);
    });
  }
}
