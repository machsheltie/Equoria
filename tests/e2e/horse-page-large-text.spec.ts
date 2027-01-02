/**
 * The horse page at double-size text on tablet widths (Equoria-82c48).
 *
 * Its two-column parts began at a width in pixels, so large text was squeezed
 * into them: words broke in two and body part names ran into their ratings.
 * The temperament guide and the ten stats were measured too and were not broken.
 * They now begin at the same normal-size width counted in text size, so one
 * column at double text and no change at normal text. The server's answers are
 * given.
 */
import { test, expect, type Page } from '@playwright/test';
import { setTextSize } from './helpers/rosterPage';
import { born, horsePageApp, usualAnswers } from './helpers/horsePageApp';

test.use({ storageState: { cookies: [], origins: [] } });

const foal = {
  ...usualAnswers({ dateOfBirth: born(3), age: 0, ageYears: 0 }),
  '/foals/7/development': {
    activityHistory: [
      {
        id: 1,
        description: 'Gentle introduction to the grooming brushes',
        timestamp: born(1),
      },
    ],
    completedMilestones: [{ id: 'bond-25' }],
  },
};

async function open(page: Page, width: number, text: number) {
  await page.setViewportSize({ width, height: 900 });
  await setTextSize(page, text);
  await horsePageApp(page, foal, 'today');
  await page.goto('/horses/7');
  // Large text that did not take would prove nothing.
  await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
}

/** Words broken over two lines, and things wider than their own box, in `part`. */
const misfits = (page: Page, part: string) =>
  page.locator(part).evaluateAll(async (roots) => {
    await document.fonts.ready;
    const found: string[] = [];
    for (const node of roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>('*')])) {
      if (node.closest('.sr-only, svg') || !node.checkVisibility()) continue;
      if (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1) {
        found.push(`too wide: ${node.textContent?.trim().slice(0, 40)}`);
      }
      for (const child of node.childNodes) {
        if (!(child instanceof Text)) continue;
        for (const word of (child.textContent ?? '').matchAll(/[^\s\-/]+/g)) {
          const range = document.createRange();
          range.setStart(child, word.index);
          range.setEnd(child, word.index + word[0].length);
          const lines = new Set([...range.getClientRects()].map((box) => Math.round(box.top)));
          if (lines.size > 1) found.push(`broken word: ${word[0]}`);
        }
      }
    }
    return found;
  });

const tracks = (page: Page, part: string) =>
  page
    .locator(part)
    .first()
    .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length);

for (const width of [768, 1024]) {
  test(`a foal's overview reads at ${width} wide with double text`, async ({ page }) => {
    await open(page, width, 32);
    await expect(page.getByText('Gentle introduction to the grooming brushes')).toBeVisible();
    await expect(page.getByTestId('horse-temperament-value')).toBeVisible();
    expect(await misfits(page, '.horse-page-columns')).toEqual([]);
  });
}

for (const width of [768, 1024, 1280]) {
  test(`body part names keep clear of their ratings at ${width} wide with double text`, async ({
    page,
  }) => {
    await open(page, width, 32);
    await page.getByRole('tab', { name: 'Conformation', exact: true }).click();
    await expect(page.getByText('Hindquarters', { exact: true })).toBeVisible();
    // Each name ends, with its help button, before its rating begins.
    const collisions = await page.locator('.horse-body-name').evaluateAll(async (names) => {
      await document.fonts.ready;
      return names
        .filter((name) => {
          const end = name.lastElementChild!.getBoundingClientRect().right;
          return end > name.nextElementSibling!.getBoundingClientRect().left + 1;
        })
        .map((name) => name.textContent?.trim().slice(0, 40));
    });
    expect(collisions).toEqual([]);
  });
}

test('at normal text the two columns still begin at 768 wide', async ({ page }) => {
  await open(page, 768, 16);
  await expect(page.getByTestId('horse-temperament-value')).toBeVisible();
  expect(await tracks(page, '.horse-page-columns')).toBe(2);
  await page.getByRole('tab', { name: 'Conformation', exact: true }).click();
  await expect(page.getByText('Hindquarters', { exact: true })).toBeVisible();
  expect(await tracks(page, '.horse-page-ledger--paired')).toBe(2);
});
