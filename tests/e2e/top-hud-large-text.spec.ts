/**
 * The top bar on a phone with large browser text (Equoria-0uou6).
 *
 * At 320 px with 24 px browser text the bell, help, settings and log-out
 * buttons lay on top of the coins and Messages. Every control must stay clear
 * of the others, inside the screen, and reachable by touch and by keyboard.
 *
 * The taller bar must also not cover what a link brings the player to (a Guide
 * chapter, the month's post in the News), and a phone held sideways keeps one
 * row for an ordinary balance.
 *
 * The text size is the browser's own default font size (what a player changes
 * in the browser's settings) in Chromium. Firefox and WebKit run the same
 * layout checks with an equivalent root font size.
 */
import { test as base, chromium, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar, postSeasonalEvent } from './fixtures/topBarPlayer';

const money = 123_456_789;
const unread = 12;

const test = base.extend<object, { topBarPlayer: SeededPlayerSession }>({
  topBarPlayer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await fillTopBar(player.userId, money, unread);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ topBarPlayer }, use) => {
    await use(topBarPlayer.storageStatePath);
  },
});

/** Left to right, then down: the order a keyboard player meets them. */
const controls = [
  'hamburger-menu',
  'coins-display',
  'top-hud-messages',
  'notification-indicator',
  'need-help-button',
  'user-avatar',
  'logout-button',
];

async function setRootTextSize(page: Page, textSize: number): Promise<void> {
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
    return;
  }

  await page.addInitScript((size) => {
    document.addEventListener(
      'readystatechange',
      () => (document.documentElement.style.fontSize = `${size}px`),
      { once: true }
    );
  }, textSize);
}

async function applyTextBreakpoints(page: Page, textSize: number): Promise<void> {
  if (textSize === 16 || page.context().browser()?.browserType().name() === 'chromium') return;

  // Inline sizing scales rem lengths, but em media queries use the browser's
  // initial font size. Apply the requested text size to the HUD's breakpoints.
  await page.evaluate((size) => {
    const hud = Array.from(document.styleSheets).find((sheet) =>
      Array.from(sheet.cssRules).some(
        (rule) =>
          rule instanceof CSSMediaRule &&
          rule.conditionText === '(max-width: 14em)' &&
          Array.from(rule.cssRules).some(
            (child) =>
              child instanceof CSSStyleRule && child.selectorText === '.equoria-top-hud__bar'
          )
      )
    );
    if (!hud) throw new Error('Missing compact HUD media rule');
    for (const rule of hud.cssRules) {
      if (rule instanceof CSSMediaRule) {
        const query = rule.conditionText.replace(
          /(\d+(?:\.\d+)?)r?em\b/g,
          (_, length: string) => String(Number(length) * size) + 'px'
        );
        if (query !== rule.conditionText) rule.media.mediaText = query;
      }
    }
  }, textSize);
}

async function openWithText(
  page: Page,
  path: string,
  textSize: number,
  shown = { money, unread }
): Promise<void> {
  await setRootTextSize(page, textSize);
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('coins-display')).toHaveText(
    `${shown.money.toLocaleString('en-US')} EQ`
  );
  if (shown.unread > 0) {
    await expect(page.getByTestId('top-hud-messages-badge')).toHaveText(String(shown.unread));
  }
  await applyTextBreakpoints(page, textSize);
  await page.evaluate(() => document.fonts.ready);
  // The setting reached the page; otherwise every size below would be 16 px.
  expect(
    await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  ).toBe(textSize);
}

/** Every way the bar's controls are in each other's way. Empty when all is well. */
async function topBarProblems(page: Page): Promise<string[]> {
  return page.evaluate((testIds) => {
    const problems: string[] = [];
    const bar = document.querySelector('.equoria-top-hud__bar')!.getBoundingClientRect();
    const boxes = testIds.map((id) => {
      const element = document.querySelector(`[data-testid="${id}"]`)!;
      return { id, element, box: element.getBoundingClientRect() };
    });
    boxes.forEach(({ id, element, box }, index) => {
      if (box.width === 0 || box.height === 0) problems.push(`${id} has no size`);
      if (box.left < 0 || box.right > window.innerWidth) problems.push(`${id} runs off the side`);
      if (box.top < bar.top || box.bottom > bar.bottom) problems.push(`${id} leaves the bar`);
      const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      if (!hit || !element.contains(hit)) problems.push(`${id} cannot be pressed at its center`);
      for (const other of boxes.slice(index + 1)) {
        if (
          box.left < other.box.right &&
          other.box.left < box.right &&
          box.top < other.box.bottom &&
          other.box.top < box.bottom
        ) {
          problems.push(`${id} and ${other.id} overlap`);
        }
      }
    });
    if (document.documentElement.scrollWidth > window.innerWidth) {
      problems.push('the page scrolls sideways');
    }
    return problems;
  }, controls);
}

test.describe('Top bar with large browser text (Equoria-0uou6)', () => {
  for (const width of [320, 360, 390]) {
    for (const textSize of [16, 20, 24]) {
      test(`${width} px wide, ${textSize} px text: no control covers another`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openWithText(page, '/bank', textSize);

        expect(await topBarProblems(page)).toEqual([]);

        await page.getByTestId(controls[0]).focus();
        const reached = [controls[0]];
        for (let step = 1; step < controls.length; step += 1) {
          await page.keyboard.press('Tab');
          reached.push(
            await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')
          );
        }
        expect(reached).toEqual(controls);
      });
    }
  }

  test('the bar tells the stable how tall it is, so its barns pin below both rows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await openWithText(page, '/bank', 24);
    const header = page.getByTestId('main-navigation');
    const pinTop = () =>
      page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roster-pin-top'))
      );

    const narrow = (await header.boundingBox())!.height;
    await expect.poll(pinTop).toBeCloseTo(narrow, 1);

    // One row again on a wider screen: the pin follows it back up.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(narrow);
    const wide = (await header.boundingBox())!.height;
    await expect.poll(pinTop).toBeCloseTo(wide, 1);
  });
});

/** How many rows the bar's controls stand in. */
async function topBarRows(page: Page): Promise<number> {
  return page.evaluate((testIds) => {
    const centers = testIds
      .map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect())
      .map((box) => (box.top + box.bottom) / 2)
      .sort((a, b) => a - b);
    return centers.filter((center, i) => i === 0 || center - centers[i - 1] > 12).length;
  }, controls);
}

/** Wait until the page has stood still for half a second (a smooth scroll is over). */
async function scrollSettled(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let still = 0;
        const tick = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still >= 30) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
}

/** Where a heading or a post stands against the bar and the screen, after a link. */
async function expectLandedBelowTopBar(page: Page, selector: string): Promise<void> {
  await scrollSettled(page);
  const place = () =>
    page.evaluate((target) => {
      const box = document.querySelector(target)!.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="main-navigation"]')!;
      if (box.top < bar.getBoundingClientRect().bottom) return 'under the top bar';
      return box.top < window.innerHeight ? 'in view' : 'below the screen';
    }, selector);
  await expect.poll(place).toBe('in view');
}

/** Width, height and text size where a link left its target under the two-row bar. */
const landings = [
  [320, 800, 16],
  [360, 800, 16],
  [390, 800, 20],
  [320, 800, 24],
  [640, 360, 24],
] as const;

test.describe('Links land below the top bar (Equoria-0uou6)', () => {
  let takeDown: () => Promise<void>;
  test.beforeAll(async () => {
    takeDown = await postSeasonalEvent();
  });
  test.afterAll(async () => {
    await takeDown();
  });

  for (const [width, height, textSize] of landings) {
    const size = `${width}x${height}, ${textSize} px text`;

    test(`${size}: a Guide chapter heading is below the bar`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWithText(page, '/guide#your-stable', textSize);
      await expectLandedBelowTopBar(page, '#your-stable-title');

      // The first chapter has no space above its heading; choose it from the list.
      const index = page.locator('#guide-index');
      await index.locator('summary').click();
      await index.locator('a[href$="#welcome"]').click();
      await expectLandedBelowTopBar(page, '#welcome-title');
    });

    test(`${size}: the News ribbon link shows the month's post below the bar`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height });
      await openWithText(page, '/news', textSize);

      const link = page.locator('.news-ribbon__link');
      const target = (await link.getAttribute('href'))!;
      await link.click();
      await expectLandedBelowTopBar(page, target);
    });
  }
});

test('320 px wide, 24 px text: Messages does not stand alone on a row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openWithText(page, '/bank', 24);

  expect(await topBarRows(page)).toBe(2);
});

const ordinary = { money: 10_000, unread: 0 };

const ordinaryTest = base.extend<object, { ordinaryPlayer: SeededPlayerSession }>({
  ordinaryPlayer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await fillTopBar(player.userId, ordinary.money, ordinary.unread);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ ordinaryPlayer }, use) => {
    await use(ordinaryPlayer.storageStatePath);
  },
});

ordinaryTest.describe('Top bar on a phone held sideways (Equoria-0uou6)', () => {
  for (const [width, height] of [
    [568, 320],
    [640, 360],
    [667, 375],
    [740, 360],
  ]) {
    ordinaryTest(`${width}x${height}, 24 px text: one row`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWithText(page, '/bank', 24, ordinary);

      expect(await topBarProblems(page)).toEqual([]);
      expect(await topBarRows(page)).toBe(1);
    });
  }
});

ordinaryTest.describe('A bar that loses a row after the News ribbon lands (Equoria-im3rx)', () => {
  let takeDown: () => Promise<void>;
  ordinaryTest.beforeAll(async () => {
    takeDown = await postSeasonalEvent();
  });
  ordinaryTest.afterAll(async () => {
    await takeDown();
  });

  async function landBeforeTheFont(page: Page, textSize: number) {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setRootTextSize(page, textSize);

    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/fonts/proda-sans-600.woff2', async (route) => {
      await released;
      await route.continue();
    });
    await page.addInitScript(() => {
      document.addEventListener(
        'readystatechange',
        () =>
          document.documentElement.style.setProperty(
            '--font-body',
            "'Proda Sans', Verdana, 'DejaVu Sans', sans-serif"
          ),
        { once: true }
      );
    });

    await page.goto('/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('coins-display')).toHaveText('10,000 EQ');
    await applyTextBreakpoints(page, textSize);
    expect(await page.locator('html').evaluate((root) => getComputedStyle(root).fontSize)).toBe(
      `${textSize}px`
    );
    const link = page.getByRole('link', { name: 'Read the announcement' });
    const target = (await link.getAttribute('href'))!;
    await link.click();
    // Not toHaveURL: with a function it waits for the load event, which the held font holds back.
    await expect.poll(() => new URL(page.url()).hash).toBe(target);
    await scrollSettled(page);

    return {
      measure: () =>
        page.evaluate((selector) => {
          const bar = document.querySelector('.equoria-top-hud')!.getBoundingClientRect();
          const post = document.querySelector(selector)!.getBoundingClientRect();
          return { bar: bar.height, gap: post.top - bar.bottom, scrollY: window.scrollY };
        }, target),
      letFontIn: async () => {
        release();
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await scrollSettled(page);
      },
    };
  }

  ordinaryTest.describe('successive small scrolls (Equoria-im3rx.1)', () => {
    const denseDisplayTest = ordinaryTest.extend({
      page: async ({ page, browserName, baseURL, storageState }, use) => {
        if (browserName !== 'chromium') {
          await use(page);
          return;
        }

        // Native display scaling allows Chromium to expose fractional scrollY offsets.
        const browser = await chromium.launch({ args: ['--force-device-scale-factor=2'] });
        try {
          const densePage = await browser.newPage({ baseURL, storageState });
          await use(densePage);
        } finally {
          await browser.close();
        }
      },
    });

    for (const textSize of [16, 32]) {
      denseDisplayTest(
        `${textSize} px text: successive small scrolls keep the reading position`,
        async ({ page, browserName }) => {
          const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
          const landed = await measure();
          // Firefox and WebKit expose whole CSS pixels in these test environments.
          const step = browserName === 'chromium' ? 0.5 : 1;
          const movements = await page.evaluate(async (delta) => {
            const movements = [];
            for (let distance = 0; distance < 12; distance += delta) {
              const y = window.scrollY;
              window.scrollBy(0, delta);
              await new Promise<void>((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
              });
              movements.push(window.scrollY - y);
            }
            return movements;
          }, step);
          expect(movements, 'each frame advances by one test step').toEqual(
            Array(12 / step).fill(step)
          );

          const before = await measure();
          expect(before.scrollY - landed.scrollY).toBe(12);
          await letFontIn();
          const after = await measure();
          expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
          const postMovement = after.gap + after.bar - (before.gap + before.bar);
          expect(Math.abs(postMovement), 'the post stayed where the player left it').toBeLessThan(
            1.5
          );
        }
      );

      for (const direction of [1, -1]) {
        denseDisplayTest(
          `${textSize} px text: reversing a small scroll ${direction > 0 ? 'down then up' : 'up then down'} keeps the reading position`,
          async ({ page, browserName }) => {
            const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
            const first = direction * (browserName === 'chromium' ? 0.5 : 1);
            for (const delta of [first, -direction]) {
              const { scrollY } = await measure();
              await page.evaluate((dy) => window.scrollBy(0, dy), delta);
              await scrollSettled(page);
              expect((await measure()).scrollY - scrollY).toBe(delta);
            }

            const before = await measure();
            await letFontIn();
            const after = await measure();
            expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
            const postMovement = after.gap + after.bar - (before.gap + before.bar);
            expect(Math.abs(postMovement), 'the post stayed where the player left it').toBeLessThan(
              1.5
            );
          }
        );
      }
    }
  });

  for (const textSize of [16, 32]) {
    ordinaryTest(
      `${textSize} px text: a scroll without wheel or keys stays there`,
      async ({ page }) => {
        const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
        const landed = await measure();

        // Exercise the scroll event alone, as when the player drags the browser scrollbar.
        await page.evaluate(() => window.scrollBy(0, 12));
        await expect.poll(async () => (await measure()).scrollY).toBe(landed.scrollY + 12);
        await scrollSettled(page);
        const before = await measure();

        await letFontIn();
        const after = await measure();
        expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
        const postMovement = after.gap + after.bar - (before.gap + before.bar);
        expect(Math.abs(postMovement), 'the post stayed where the player left it').toBeLessThan(
          1.5
        );
      }
    );

    ordinaryTest(
      `${textSize} px text: touch movement without scrolling keeps the landing`,
      async ({ page }) => {
        const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
        const before = await measure();
        expect(Math.abs(before.gap - 12)).toBeLessThanOrEqual(1.5);

        // A horizontal touch gesture can emit touchmove without scrolling the page.
        await page.locator('.news-road').evaluate((road) => {
          road.dispatchEvent(new Event('touchmove', { bubbles: true }));
        });
        await scrollSettled(page);
        expect((await measure()).scrollY).toBe(before.scrollY);

        await letFontIn();
        const after = await measure();
        expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
        expect(Math.abs(after.gap - 12)).toBeLessThanOrEqual(1.5);
      }
    );

    ordinaryTest(`${textSize} px text: the post moves up with the bar`, async ({ page }) => {
      const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
      const before = await measure();
      expect(Math.abs(before.gap - 12)).toBeLessThanOrEqual(1.5);

      await letFontIn();
      const after = await measure();
      expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
      expect(Math.abs(after.gap - 12)).toBeLessThanOrEqual(1.5);
    });

    ordinaryTest(
      `${textSize} px text: a player who scrolls 12 px stays there`,
      async ({ page }) => {
        const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
        const landed = await measure();

        await page.mouse.move(160, 350);
        await page.mouse.wheel(0, 12);
        await expect.poll(async () => (await measure()).gap).toBeLessThan(landed.gap - 10);
        await scrollSettled(page);
        const before = await measure();
        expect(
          Math.abs(landed.gap - before.gap - 12),
          'a short scroll from the anchor'
        ).toBeLessThan(1.5);

        await letFontIn();
        const after = await measure();
        expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
        const postMovement = after.gap + after.bar - (before.gap + before.bar);
        expect(Math.abs(postMovement), 'the post stayed where the player left it').toBeLessThan(
          1.5
        );
      }
    );

    ordinaryTest(`${textSize} px text: a player who has read on stays there`, async ({ page }) => {
      const { measure, letFontIn } = await landBeforeTheFont(page, textSize);
      await page.mouse.move(160, 350);
      // Separate wheel inputs reach the reading position even when the engine
      // caps the document distance covered by a single input.
      await page.mouse.wheel(0, 300);
      await scrollSettled(page);
      await page.mouse.wheel(0, 300);
      await expect.poll(async () => (await measure()).gap).toBeLessThan(-200);
      await scrollSettled(page);
      const before = await measure();

      await letFontIn();
      const after = await measure();
      expect(after.bar, 'the bar lost a row').toBeLessThan(before.bar - 30);
      expect(after.gap, 'still reading further down the post').toBeLessThan(-100);
    });
  }
});

/**
 * Where a focused chapter link's ring is cut off by the list's scroll box. Empty
 * when the whole ring shows.
 */
async function ringCutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const link = document.activeElement!;
    const list = link.closest('.guide__aside')!;
    const style = getComputedStyle(link);
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    if (style.outlineStyle === 'none' || !(reach > 0)) return ['no focus ring'];
    const box = link.getBoundingClientRect();
    const left = list.getBoundingClientRect().left + list.clientLeft;
    const top = list.getBoundingClientRect().top + list.clientTop;
    const room = {
      left: box.left - left,
      right: left + list.clientWidth - box.right,
      top: box.top - top,
      bottom: top + list.clientHeight - box.bottom,
    };
    return Object.entries(room)
      .filter(([, space]) => space < reach - 0.5)
      .map(([side]) => `${link.textContent}: ring cut off at the ${side}`);
  });
}

test.describe('The Guide chapter list beside the text (Equoria-41mcs)', () => {
  for (const width of [1024, 1280, 1440]) {
    for (const textSize of [16, 20, 24]) {
      const size = `${width} px wide, ${textSize} px text`;

      test(`${size}: the Chapters heading stays below the bar`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openWithText(page, '/guide', textSize);
        // Halfway down the text, where the list has stuck under the bar.
        await page.evaluate(() =>
          window.scrollTo({ top: document.body.scrollHeight / 2, behavior: 'instant' })
        );

        await expectLandedBelowTopBar(page, '#guide-index .guide-index__heading');
      });

      test(`${size}: a focused chapter link shows its whole ring`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openWithText(page, '/guide', textSize);
        const links = page.locator('#guide-index .guide-index__link');
        const count = await links.count();
        expect(count).toBeGreaterThan(5);

        await links.first().focus();
        const cutOff: string[] = [];
        for (let step = 0; step < count; step += 1) {
          await expect(links.nth(step)).toBeFocused();
          cutOff.push(...(await ringCutOff(page)));
          await page.keyboard.press('Tab');
        }
        // And back up, where a scrolled list meets each link at its top edge.
        await links.last().focus();
        for (let step = count - 1; step >= 0; step -= 1) {
          await expect(links.nth(step)).toBeFocused();
          cutOff.push(...(await ringCutOff(page)));
          await page.keyboard.press('Shift+Tab');
        }
        expect(cutOff).toEqual([]);

        // The room made for the ring must not move the words.
        const column = (await page.locator('.guide__body').boundingBox())!.x;
        const heading = page.locator('#guide-index .guide-index__heading');
        expect((await heading.boundingBox())!.x).toBeCloseTo(column, 0);
        const link = (await links.first().boundingBox())!;
        expect(link.x).toBeCloseTo(column, 0);
        expect(link.width).toBeCloseTo(15 * textSize, 0);
      });
    }
  }
});
