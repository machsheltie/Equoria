/**
 * The bars every page has, in the contrast themes of Windows (Equoria-ks7ba): the top bar
 * with its trail, the bottom menu, the menus that open from them, and the two drawings on
 * the stable that a theme spoils. Grounds and lines are the theme's own, words and signs
 * stand out, and the current page and the keyboard can be told apart. The real game in a
 * real browser; only the server's answers are given. Chromium's emulation of the themes,
 * not Windows itself.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { faintSigns } from './helpers/accessibility';
import { screenName } from './helpers/rosterPage';
import { answersOf, stablePageApp } from './helpers/stablePageApp';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(90_000);

const wide = { width: 1366, height: 900 };
const phone = { width: 390, height: 844 };

const horse = {
  id: 1,
  name: 'Moonlit Song',
  sex: 'Mare',
  ageYears: 6,
  breed: { id: 1, name: 'Morgan' },
  imageUrl: '/images/breeds/morgan/whitegrey.webp',
  phenotype: { colorName: 'White Grey' },
  displayedHealth: 'Good',
  vetHealth: 'Good',
  feedHealth: 'Good',
  lastFedDate: new Date().toISOString(),
  breedingState: 'breedable',
};

/** With messages and notices unread, so that the dot and the count are there. */
const answers = () => {
  const data = (value: unknown) => ({ success: true, data: value });
  return {
    ...answersOf({ horses: [horse] }),
    '/messages/unread-count': (route: Parameters<ReturnType<typeof answersOf>[string]>[0]) =>
      route.fulfill({ json: data({ count: 3 }) }),
    '/game-notifications': (route: Parameters<ReturnType<typeof answersOf>[string]>[0]) =>
      route.fulfill({ json: data({ unreadCount: 2, notifications: [] }) }),
  };
};

async function open(page: Page, theme: 'light' | 'dark', size: typeof wide, address: string) {
  await page.emulateMedia({ forcedColors: 'active', colorScheme: theme });
  await page.setViewportSize(size);
  await stablePageApp(page, answers());
  await page.goto(address);
  await expect(page.getByTestId('main-navigation')).toBeVisible();
  await expect(page.getByTestId('notification-dot')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, size.height / 2);
}

/** What the theme calls its colors, as the browser computes them. */
const themeColors = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    const read = (name: string) => {
      probe.style.color = name;
      return getComputedStyle(probe).color;
    };
    const colors = {
      canvas: read('Canvas'),
      canvasText: read('CanvasText'),
      buttonFace: read('ButtonFace'),
      buttonText: read('ButtonText'),
    };
    probe.remove();
    return colors;
  });

/** The ground a part stands on: its own, or the nearest one around it. */
const groundsOf = (parts: Locator) =>
  parts.evaluateAll((all) =>
    all.map((part) => {
      for (let at: Element | null = part; at; at = at.parentElement) {
        const look = getComputedStyle(at);
        if (look.backgroundImage !== 'none') return 'a painted ground';
        if (!/^rgba.*, 0\)$/.test(look.backgroundColor)) return look.backgroundColor;
      }
      return 'none';
    })
  );

/** Words and dots under `within` that are too close to the color of their ground. */
const faint = (page: Page, within: string) =>
  page.evaluate((scope) => {
    const light = (color: string) => {
      const [r, g, b] = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((part) => {
          const value = Number(part) / 255;
          return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const groundOf = (part: Element | null) => {
      for (let at = part; at; at = at.parentElement) {
        const color = getComputedStyle(at).backgroundColor;
        if (!/^rgba.*, 0\)$/.test(color)) return color;
      }
      return 'rgb(255, 255, 255)';
    };
    const ratio = (one: string, other: string) => {
      const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
      return (high + 0.05) / (low + 0.05);
    };
    const dots = '[class*="dot"], .bg-current';
    return [...document.querySelectorAll(`:is(${scope}) *`)].flatMap((part) => {
      const { width, height } = part.getBoundingClientRect();
      if (width <= 1 || height <= 1 || !part.checkVisibility()) return [];
      const look = getComputedStyle(part);
      const name = `${part.getAttribute('class')} ${part.textContent?.trim().slice(0, 30)}`;
      if (part.matches(dots)) {
        const seen = ratio(look.backgroundColor, groundOf(part.parentElement));
        return seen < 3 ? [`${name}: ${seen.toFixed(2)}:1`] : [];
      }
      const hasWords = [...part.childNodes].some(
        (node) => node instanceof Text && node.textContent?.trim()
      );
      if (!hasWords) return [];
      const seen = ratio(look.color, groundOf(part));
      return seen < 4.5 ? [`${name}: ${seen.toFixed(2)}:1`] : [];
    });
  }, within);

/** Each of `parts` looks like a button: the theme's button ground, words and an edge. */
async function expectButtons(page: Page, parts: string) {
  const { buttonFace, buttonText, canvas } = await themeColors(page);
  const found = page.locator(parts);
  await expect(found.first()).toBeVisible();
  const looks = await found.evaluateAll((all) =>
    all.map((part) => {
      const look = getComputedStyle(part);
      return {
        ground: look.backgroundImage === 'none' ? look.backgroundColor : 'a painted ground',
        words: look.color,
        edged: parseFloat(look.borderTopWidth) > 0 && look.borderTopStyle !== 'none',
        edge: look.borderTopColor,
      };
    })
  );
  for (const one of looks) {
    expect(one, parts).toMatchObject({ ground: buttonFace, words: buttonText, edged: true });
    expect(one.edge, parts).not.toBe(canvas);
  }
}

const look = (part: Locator) =>
  part.evaluate((element) => {
    const own = getComputedStyle(element);
    return [
      own.color,
      own.backgroundColor,
      own.borderTopColor,
      own.borderTopWidth,
      own.borderLeftColor,
      own.borderLeftWidth,
    ].join();
  });

/** Tab to `part`: it gets a ring that it did not have. */
async function expectRing(page: Page, part: Locator) {
  const ring = () =>
    part.evaluate((element) => {
      const own = getComputedStyle(element);
      return own.outlineStyle === 'none' ? 0 : parseFloat(own.outlineWidth);
    });
  expect(await ring()).toBe(0);
  // The keyboard's own way in: a ring shows for it, not for the pointer.
  await page.keyboard.press('Shift');
  await part.focus();
  expect(await ring()).toBeGreaterThanOrEqual(2);
}

/** An opened menu at its full length: what it scrolls out of sight is not in a picture. */
const unroll = (page: Page) =>
  page.addStyleTag({ content: '.equoria-submenu-panel { max-height: none !important }' });

for (const theme of ['light', 'dark'] as const) {
  for (const size of [wide, phone]) {
    const at = `${theme}, at ${screenName(size)}`;

    test(`${at}: the bars stand on the theme's ground, words and signs stand out`, async ({
      page,
    }) => {
      await open(page, theme, size, '/help');
      const { canvas } = await themeColors(page);
      for (const bar of [
        '.equoria-top-hud__wordmark, .equoria-top-hud__bar',
        '.equoria-top-hud__breadcrumb-inner',
        '.equoria-realm-btn',
      ]) {
        const grounds = await groundsOf(page.locator(bar));
        expect(grounds.length, bar).toBeGreaterThan(0);
        expect(new Set(grounds), bar).toEqual(new Set([canvas]));
      }
      await expect(page.locator('.equoria-bottom-ribbon')).toHaveCSS('border-top-style', 'solid');
      await expect(page.locator('.equoria-top-hud')).toHaveCSS('border-bottom-style', 'solid');
      expect(await faint(page, '.equoria-top-hud, .equoria-bottom-ribbon')).toEqual([]);
      for (const bar of ['.equoria-top-hud', '.equoria-bottom-ribbon']) {
        expect(await faintSigns(page, bar), bar).toEqual([]);
      }
      await expectButtons(
        page,
        '.equoria-hud-medallion, .equoria-hud-pill, .equoria-realm-btn:not([data-active="true"]) .equoria-realm-btn__medallion'
      );
    });

    test(`${at}: the current realm and page are marked, and the keyboard is seen`, async ({
      page,
    }) => {
      await open(page, theme, size, '/');
      const current = page.locator('.equoria-realm-btn[data-active="true"]');
      const other = page.locator('.equoria-realm-btn[data-active="false"]').first();
      expect(await look(current.locator('.equoria-realm-btn__medallion'))).not.toBe(
        await look(other.locator('.equoria-realm-btn__medallion'))
      );
      expect(await faint(page, '.equoria-bottom-ribbon')).toEqual([]);
      await expectRing(page, other);
      await expectRing(page, current);
      await expectRing(page, page.getByTestId('notification-indicator'));

      await current.click();
      const panel = page.locator('.equoria-submenu-panel');
      await expect(panel).toBeVisible();
      const { canvas } = await themeColors(page);
      expect(await groundsOf(panel)).toEqual([canvas]);
      const here = panel.locator('.equoria-realm-link[aria-current="page"]');
      const there = panel.locator('.equoria-realm-link:not([aria-current])').first();
      await expectButtons(page, '.equoria-realm-link');
      expect(await look(here)).not.toBe(await look(there));
      await expectRing(page, there);
      expect(await faint(page, '.equoria-submenu-panel')).toEqual([]);
      await unroll(page);
      expect(await faintSigns(page, '.equoria-submenu-panel')).toEqual([]);
    });

    test(`${at}: the gallery of World places keeps its ground and marks the place`, async ({
      page,
    }) => {
      await open(page, theme, size, '/world');
      await page.getByTestId('bottom-nav-world').click();
      const panel = page.locator('.equoria-submenu-panel');
      await expect(panel).toBeVisible();
      const { canvas } = await themeColors(page);
      expect(await groundsOf(panel)).toEqual([canvas]);
      expect(await look(panel.locator('.equoria-world-card[aria-current="page"]'))).not.toBe(
        await look(panel.locator('.equoria-world-card:not([aria-current])').first())
      );
      await unroll(page);
      expect(
        await faintSigns(page, '.equoria-world-card__emblem, .equoria-submenu-panel__header')
      ).toEqual([]);
    });

    test(`${at}: the marks on the stable's Sort and Fed bar are drawn`, async ({ page }) => {
      await open(page, theme, size, '/');
      const { canvasText } = await themeColors(page);
      const fill = page.locator('.stable-plate__fill');
      await expect(fill).toHaveCSS('background-color', canvasText);
      await expect(fill).toHaveCSS('background-image', 'none');
      await expect(fill).toHaveCSS('forced-color-adjust', 'none');
      // One Sort for each layout; both are drawn by the same rule.
      const points = page.locator('.stable-sort__point');
      await expect(points.first()).toBeAttached();
      const edges = (isTurned: boolean) =>
        points.evaluateAll((all, turned) => {
          return all.map((element) => {
            element.toggleAttribute('data-turned', turned);
            const own = getComputedStyle(element);
            return (['Top', 'Right', 'Bottom', 'Left'] as const).map(
              (side) => own[`border${side}Color`]
            );
          });
        }, isTurned);
      const clear = 'rgba(0, 0, 0, 0)';
      for (const one of await edges(false)) expect(one).toEqual([canvasText, clear, clear, clear]);
      for (const one of await edges(true)) expect(one).toEqual([clear, clear, canvasText, clear]);
    });
  }

  test(`${theme}: the phone's full menu keeps its ground and marks the page`, async ({ page }) => {
    await open(page, theme, phone, '/help');
    await page.goto('/bank');
    await page.getByTestId('hamburger-menu').click();
    const panel = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(panel).toBeVisible();
    const { canvas } = await themeColors(page);
    expect(await groundsOf(panel)).toEqual([canvas]);
    const here = panel.locator('a[aria-current="page"]');
    const there = panel.locator('a:not([aria-current])').first();
    expect(await look(here)).not.toBe(await look(there));
    await expectRing(page, there);
    expect(await faint(page, '[aria-label="Navigation menu"]')).toEqual([]);
  });
}
