/**
 * Equoria-xn02e (includes z3yub):
 * 1. Nothing on My Grooms (Manage Grooms tab, cards, summary tiles, warning, filters,
 *    assignments, and tabs) is cut off or scrolls sideways at 320 px with 200% text.
 * 2. "Choose a horse" select controls (Trainers list and Trainer page dialog) remain
 *    fully readable at 320 px with 200% text instead of clipping to "Choose a".
 * 3. Stacked buttons in the shared GameDialogFooter have a clear >= 8 px gap on phones
 *    (390 px and 320 px, normal and 200% text) while desktop stays side-by-side at 8 px.
 */

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { seedOwnedHorses, type SeededHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

type Stable = { player: SeededPlayerSession; horses: SeededHorse[] };

const test = base.extend<{ stable: Stable }>({
  stable: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    try {
      const breeds = await player.request.get('/api/v1/breeds');
      expect(breeds.ok(), `GET /api/v1/breeds: ${await breeds.text()}`).toBe(true);
      const breedId = (await breeds.json()).data[0].id as number;
      const stamp = Date.now();
      const horses = await seedOwnedHorses(
        player,
        ['Comet', 'Juniper'].map((name) => ({
          breedId,
          name: `${name} ${stamp}`,
          sex: 'mare' as const,
          age: 5,
        }))
      );
      await use({ player, horses });
    } finally {
      await player.context.close();
    }
  },
  storageState: async ({ stable }, use) => {
    await use(stable.player.storageStatePath);
  },
});

const screens = [
  { width: 1366, height: 768, text: 16, label: '1366px 16px' },
  { width: 390, height: 844, text: 16, label: '390px 16px' },
  { width: 320, height: 640, text: 16, label: '320px 16px' },
  { width: 320, height: 640, text: 32, label: '320px 200% text' },
] as const;

type Screen = (typeof screens)[number];

async function withScreens(page: Page, check: (screen: Screen) => Promise<void>): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const show = async (screen: Screen) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text } });
  };
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  try {
    for (const screen of screens) {
      await show(screen);
      await check(screen);
    }
  } finally {
    await show(screens[0]);
    await session.detach();
  }
}

/**
 * Checks for sideways page scroll, elements extending past the viewport edge,
 * and visible text nodes running outside their containing boxes/buttons.
 */
async function layoutProblems(page: Page, scopeSelector?: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      const wide = [...document.querySelectorAll('main *')]
        .filter((el) => el.getBoundingClientRect().right > root.clientWidth + 1)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
      problems.push(
        `page is ${root.scrollWidth}px wide (viewport ${root.clientWidth}px): ${wide.at(-1) ?? 'outside main'}`
      );
    }

    const scope = selector
      ? document.querySelector(selector)
      : (document.querySelector('[role="dialog"][data-state="open"]') ??
        document.querySelector('main'));
    if (!scope) return ['scope not found'];

    const scopeBox = scope.getBoundingClientRect();
    if (scopeBox.right > root.clientWidth + 1 || scopeBox.left < -1) {
      problems.push(
        `scope overflows viewport: left=${Math.round(scopeBox.left)} right=${Math.round(scopeBox.right)} vw=${root.clientWidth}`
      );
    }

    const pen = document.createElement('canvas').getContext('2d');
    const innerWidthOf = (el: Element): number => {
      const st = getComputedStyle(el);
      return (
        el.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0)
      );
    };

    const walker = document.createTreeWalker(scope);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (text.nodeName !== '#text') continue;
      const raw = text.textContent ?? '';
      const words = raw.trim();
      const parent = text.parentElement;
      if (!words || !parent || !parent.checkVisibility()) continue;
      // Ignore native <option> text inside a closed <select> (measured separately below).
      if (parent.closest('select')) continue;

      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      if (box.width <= 1) continue;

      let hidden = false;
      const boxes: Element[] = [];
      for (let el: Element | null = parent; el && el !== scope; el = el.parentElement) {
        const style = getComputedStyle(el);
        const own = el.getBoundingClientRect();
        if (own.width <= 1 || own.height <= 1) hidden = true;
        if (el.matches('button, a') || parseFloat(style.borderLeftWidth) > 0) boxes.push(el);
      }
      if (hidden) continue;

      if (box.right > root.clientWidth + 1 || box.left < -1) {
        problems.push(
          `"${words}" passes viewport edge (${Math.round(box.right)} > ${root.clientWidth})`
        );
        continue;
      }

      for (const el of boxes) {
        const own = el.getBoundingClientRect();
        if (box.right > own.right + 1 || box.left < own.left - 1) {
          problems.push(
            `"${words}" runs past its ${el.tagName.toLowerCase()} ${String(el.className).slice(0, 60)}`
          );
          break;
        }
        if (el.tagName === 'BUTTON' && (box.bottom > own.bottom + 1 || box.top < own.top - 1)) {
          problems.push(`"${words}" is taller than its button`);
          break;
        }
      }

      // Catch mid-word breaks (e.g. overflow-wrap: anywhere collapsing a flex item to 1ch).
      if (pen) {
        const pStyle = getComputedStyle(parent);
        const fontSize = parseFloat(pStyle.fontSize) || 16;
        const letterSpacing = parseFloat(pStyle.letterSpacing) || 0;
        pen.font = `${pStyle.fontStyle} ${pStyle.fontWeight} ${pStyle.fontSize} ${pStyle.fontFamily}`;

        let blockEl: Element = parent;
        while (blockEl !== scope && getComputedStyle(blockEl).display === 'inline') {
          if (!blockEl.parentElement) break;
          blockEl = blockEl.parentElement;
        }
        const flexParent =
          blockEl.parentElement && getComputedStyle(blockEl.parentElement).display.includes('flex')
            ? blockEl.parentElement
            : null;
        const roomWidth = Math.max(
          innerWidthOf(blockEl),
          flexParent ? innerWidthOf(flexParent) : 0
        );

        for (const match of raw.matchAll(/[A-Za-z0-9]{3,}/g)) {
          const token = match[0];
          const start = match.index ?? 0;
          const wordRange = document.createRange();
          wordRange.setStart(text, start);
          wordRange.setEnd(text, start + token.length);
          const rects = [...wordRange.getClientRects()].filter(
            (r) => r.width > 0.5 && r.height > 0.5
          );
          const lineTops: number[] = [];
          for (const rect of rects) {
            if (!lineTops.some((y) => Math.abs(y - rect.top) <= Math.max(4, fontSize * 0.35))) {
              lineTops.push(rect.top);
            }
          }
          if (lineTops.length > 1) {
            const rendered =
              pStyle.textTransform === 'uppercase'
                ? token.toUpperCase()
                : pStyle.textTransform === 'lowercase'
                  ? token.toLowerCase()
                  : token;
            const singleLineWidth =
              pen.measureText(rendered).width + Math.max(0, letterSpacing) * rendered.length;
            if (singleLineWidth + 8 <= roomWidth) {
              problems.push(
                `"${token}" broke mid-word across ${lineTops.length} lines (${Math.round(singleLineWidth)}px word in ${Math.round(roomWidth)}px room)`
              );
              break;
            }
          }
        }
      }
    }
    return problems;
  }, scopeSelector);
}

/**
 * Measures the chosen option's text in a closed <select> (native canvas measurement
 * or WholeNameSelect overlay line boxes), matching marketplace-width.spec.ts.
 */
async function selectReadabilityProblem(page: Page, selector: string): Promise<string | null> {
  return page.evaluate((sel) => {
    const list = document.querySelector(sel) as HTMLSelectElement | null;
    if (!list) return `select ${sel} not found`;
    const style = getComputedStyle(list);
    const chosen = list.options[list.selectedIndex]?.text ?? '';
    const box = list.getBoundingClientRect();
    const inset = (side: 'Left' | 'Right') =>
      parseFloat(style[`border${side}Width`]) + parseFloat(style[`padding${side}`]);
    const room = box.width - inset('Left') - inset('Right');

    // WholeNameSelect hides the native <select> text and renders a wrapping sibling span.
    const written =
      style.color === 'rgba(0, 0, 0, 0)' ? (list.nextElementSibling as HTMLElement | null) : null;
    if (written) {
      if (written.textContent?.trim() !== chosen.trim()) {
        return `${sel} overlay "${written.textContent}" !== "${chosen}"`;
      }
      const range = document.createRange();
      range.selectNodeContents(written);
      const rects = [...range.getClientRects()];
      if (rects.length === 0) return `${sel} overlay has no visible rects`;
      const bad = rects.find(
        (line) =>
          line.left < box.left + inset('Left') - 1 ||
          line.right > box.right - inset('Right') + 1 ||
          line.top < box.top - 1 ||
          line.bottom > box.bottom + 1
      );
      if (bad) {
        return `${sel} overlay "${chosen}" overflows box (${Math.round(bad.right)} vs ${Math.round(box.right - inset('Right'))})`;
      }
      return null;
    }

    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const width = pen.measureText(chosen).width;
    if (width > room) {
      return `${sel} "${chosen}" clipped (${Math.round(width)}px text > ${Math.round(room)}px room)`;
    }
    return null;
  }, selector);
}

/**
 * Checks that two buttons in a GameDialogFooter stack with >= 8 px vertical gap on
 * phones (< 640 px) and stay side-by-side with an 8 px horizontal gap on desktop.
 */
async function expectFooterButtonSpacing(
  cancelBtn: Locator,
  primaryBtn: Locator,
  screen: Screen
): Promise<void> {
  const cancelBox = await cancelBtn.boundingBox();
  const primaryBox = await primaryBtn.boundingBox();
  expect(cancelBox, `Cancel button box at ${screen.label}`).not.toBeNull();
  expect(primaryBox, `Primary button box at ${screen.label}`).not.toBeNull();
  if (!cancelBox || !primaryBox) return;

  if (screen.width < 640) {
    // flex-col-reverse puts primary above cancel
    const upper = primaryBox.y < cancelBox.y ? primaryBox : cancelBox;
    const lower = primaryBox.y < cancelBox.y ? cancelBox : primaryBox;
    const verticalGap = lower.y - (upper.y + upper.height);
    expect(
      verticalGap,
      `stacked dialog buttons vertical gap at ${screen.label} must be >= 8px`
    ).toBeGreaterThanOrEqual(7.5);
    expect(
      upper.y,
      `upper stacked dialog button stays inside viewport at ${screen.label}`
    ).toBeGreaterThanOrEqual(-1);
    expect(
      lower.y + lower.height,
      `lower stacked dialog button stays inside ${screen.height}px viewport at ${screen.label}`
    ).toBeLessThanOrEqual(screen.height + 1);
  } else {
    // Desktop: side-by-side on one row, 8px horizontal gap (not doubled to 16px)
    expect(
      Math.abs(cancelBox.y - primaryBox.y),
      `desktop dialog buttons share row at ${screen.label}`
    ).toBeLessThanOrEqual(2);
    const left = cancelBox.x < primaryBox.x ? cancelBox : primaryBox;
    const right = cancelBox.x < primaryBox.x ? primaryBox : cancelBox;
    const horizontalGap = right.x - (left.x + left.width);
    expect(
      horizontalGap,
      `desktop dialog horizontal gap at ${screen.label}`
    ).toBeGreaterThanOrEqual(7.5);
    expect(
      horizontalGap,
      `desktop dialog horizontal gap not doubled at ${screen.label}`
    ).toBeLessThanOrEqual(10);
  }
}

test.describe('My Grooms narrow layout, Choose a horse, and stacked dialog buttons (Equoria-xn02e)', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test('My Grooms cards, tabs, filters, and AssignGroomModal buttons fit across widths and 200% text', async ({
    page,
    stable,
  }) => {
    const [comet] = stable.horses;

    // Hire two grooms so Manage Grooms has both an assigned groom and an unassigned warning.
    await page.goto('/grooms', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('hire-tab').click();
    const list = page.getByTestId('groom-list');
    for (let i = 0; i < 2; i += 1) {
      const hire = list.getByRole('button', { name: /^Hire .+/ }).first();
      await expect(hire).toBeEnabled({ timeout: 20_000 });
      const hireLabel = (await hire.getAttribute('aria-label')) ?? '';
      const groomName = hireLabel.replace(/^Hire\s+/, '');
      await hire.click();
      await expect(page.getByTestId('staff-joined-slip')).toContainText(groomName, {
        timeout: 20_000,
      });
    }

    // Switch to Manage Grooms and assign the first groom to Comet, checking AssignGroomModal footer gap.
    await page.getByTestId('manage-tab').click();
    const assignBtn = page.getByRole('button', { name: 'Assign to Horse' }).first();
    await expect(assignBtn).toBeVisible({ timeout: 20_000 });
    await assignBtn.click();
    const horsePicker = page.getByTestId('groom-assign-horse-picker');
    await expect(horsePicker).toBeVisible();
    await horsePicker.getByTestId(`groom-assign-horse-option-${comet.id}`).click();

    const assignModal = page.getByTestId('assign-groom-modal');
    await expect(assignModal).toBeVisible();
    await withScreens(page, async (screen) => {
      await expectFooterButtonSpacing(
        assignModal.getByRole('button', { name: 'Cancel' }),
        assignModal.getByRole('button', { name: 'Assign groom' }),
        screen
      );
      await expect
        .poll(() => layoutProblems(page), {
          message: `AssignGroomModal layout at ${screen.label}`,
        })
        .toEqual([]);
    });

    // Complete the assignment so Manage Grooms shows a live assigned horse link too.
    await assignModal.getByRole('radio').first().check();
    await assignModal.getByRole('button', { name: 'Assign groom' }).click();
    await expect(assignModal).toHaveCount(0);
    await expect(page.getByRole('link', { name: comet.name })).toBeVisible({ timeout: 20_000 });

    // Measure Manage Grooms (tabs, summary tiles, warning, filters, cards) at every screen size.
    await withScreens(page, async (screen) => {
      await expect
        .poll(() => layoutProblems(page), { message: `Manage Grooms layout at ${screen.label}` })
        .toEqual([]);

      // Tab strip must never overflow horizontally; at 390px normal text both tabs stay on 1 row.
      const tabMetrics = await page.evaluate(() => {
        const strip = document.querySelector('main [role="tablist"]')!;
        const tabs = [...strip.querySelectorAll('[role="tab"]')];
        return {
          tabsPast: strip.scrollWidth - strip.clientWidth,
          tabRows: new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))).size,
        };
      });
      expect(
        tabMetrics.tabsPast,
        `Grooms tab strip overflow at ${screen.label}`
      ).toBeLessThanOrEqual(0);
      if (screen.width === 390 && screen.text === 16) {
        expect(tabMetrics.tabRows, 'Manage & Hire tabs stay on 1 line at 390px normal text').toBe(
          1
        );
      }

      // Filter selects: test longest options so no closed label is clipped.
      await page.locator('#groom-star-filter').selectOption('all');
      await page.locator('#sort-by').selectOption('slots');
      expect(
        await selectReadabilityProblem(page, '#groom-star-filter'),
        `#groom-star-filter at ${screen.label}`
      ).toBeNull();
      expect(
        await selectReadabilityProblem(page, '#sort-by'),
        `#sort-by ("Room for horses") at ${screen.label}`
      ).toBeNull();
    });

    // Reset sort to name and expand Personality + Performance & History at 320px 200% text.
    await page.locator('#sort-by').selectOption('name');
    await page.locator('[data-testid^="personality-toggle-"]').first().click();
    await page.locator('[data-testid^="groom-detail-toggle-"]').first().click();
    await expect(page.locator('[data-testid^="personality-panel-"]').first()).toBeVisible();
    await expect(page.locator('[data-testid^="groom-detail-panel-"]').first()).toBeVisible();
    await expect(page.getByTestId('groom-discovery-panel').first()).toBeVisible({
      timeout: 20_000,
    });

    const session = await page.context().newCDPSession(page);
    try {
      await page.setViewportSize({ width: 320, height: 640 });
      await session.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await expect
        .poll(() => layoutProblems(page), {
          message: 'Manage Grooms expanded panels at 320px 200% text',
        })
        .toEqual([]);
    } finally {
      await page.setViewportSize({ width: 1366, height: 768 });
      await session.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
      await session.detach();
    }
  });

  test('Choose a horse lists and stacked Trainer dialog buttons fit across widths and 200% text', async ({
    page,
    stable,
  }) => {
    const [comet] = stable.horses;

    // Horse not hers -> TrainerList shows #assign-horse-select with "Choose a horse".
    await page.goto('/trainers?horseId=999999', { waitUntil: 'domcontentloaded' });
    const listSelect = page.locator('#assign-horse-select');
    await expect(listSelect).toBeVisible({ timeout: 20_000 });

    await withScreens(page, async (screen) => {
      await listSelect.selectOption('');
      expect(
        await selectReadabilityProblem(page, '#assign-horse-select'),
        `TrainerList "Choose a horse" at ${screen.label}`
      ).toBeNull();
      await listSelect.selectOption(String(comet.id));
      expect(
        await selectReadabilityProblem(page, '#assign-horse-select'),
        `TrainerList selected horse at ${screen.label}`
      ).toBeNull();
      await expect
        .poll(() => layoutProblems(page, '[role="tabpanel"]'), {
          message: `TrainerList at ${screen.label}`,
        })
        .toEqual([]);
    });

    // Open a trainer's own page and its Assign Trainer dialog (picture 04a & 11).
    await page.locator('[data-testid^="trainer-link-"]').first().click();
    const openDialogBtn = page.getByTestId('assign-trainer-button');
    await expect(openDialogBtn).toBeVisible({ timeout: 20_000 });
    await openDialogBtn.click();

    const dialog = page.getByTestId('assign-trainer-dialog');
    await expect(dialog).toBeVisible();
    const dialogSelect = dialog.locator('#trainer-page-horse');
    await expect(dialogSelect).toBeVisible();

    await withScreens(page, async (screen) => {
      await dialogSelect.selectOption('');
      expect(
        await selectReadabilityProblem(page, '#trainer-page-horse'),
        `TrainerPage dialog "Choose a horse" at ${screen.label}`
      ).toBeNull();
      await expectFooterButtonSpacing(
        dialog.getByRole('button', { name: 'Cancel' }),
        dialog.getByTestId('confirm-assign-button'),
        screen
      );
      await expect
        .poll(() => layoutProblems(page), { message: `Assign Trainer dialog at ${screen.label}` })
        .toEqual([]);
    });
  });
});
