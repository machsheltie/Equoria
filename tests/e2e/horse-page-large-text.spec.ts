/**
 * The horse page at double-size text on tablet widths (Equoria-82c48).
 *
 * Its side-by-side parts began at a width in pixels, so large text was squeezed
 * into them: words broke in two, body part names ran into their ratings, and the
 * names of the ten stats, the training choices and the studbook's second title
 * ran out of their boxes. Their widths now count in text size too, so there are
 * fewer columns where double text needs the room and no change at normal text.
 * The temperament guide was measured too and was not broken. The server's
 * answers are given.
 */
import { test, expect, type Page } from '@playwright/test';
import { setTextSize } from './helpers/rosterPage';
import { born, horsePageApp, usualAnswers, type HorseAnswers } from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  // A computer's scroll bar takes some of the width, as it does for a player.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const foal = {
  ...usualAnswers({ dateOfBirth: born(3), age: 0, ageYears: 0 }),
  '/foals/7/development': {
    activityHistory: [
      {
        id: 1,
        description: 'Gentle introduction to the grooming brushes',
        // A fixed day: how wide the date is decides the room left for the words.
        timestamp: '2026-12-30T17:00:00.000Z',
      },
    ],
    completedMilestones: [{ id: 'bond-25' }],
  },
};

/** The ten stats above the tabs, by what they hold. */
const statTiles = 'div:has(> div > [data-testid^="horse-quick-stat-"])';

async function open(page: Page, width: number, text: number, answers: HorseAnswers = foal) {
  await page.setViewportSize({ width, height: 900 });
  await setTextSize(page, text);
  await horsePageApp(page, answers, 'today');
  await page.goto('/horses/7');
  // Large text that did not take would prove nothing.
  await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
}

/** Words broken over two lines, and things wider than their own box, in `part`. */
async function misfits(page: Page, part: string) {
  // With nothing to read there would be nothing wrong.
  await expect(page.locator(part).first()).toBeVisible();
  return page.locator(part).evaluateAll(async (roots) => {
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
}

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
  test(`the ten stats keep inside their tiles at ${width} wide with double text`, async ({
    page,
  }) => {
    await open(page, width, 32);
    await expect(page.locator(`${statTiles} > div`)).toHaveCount(10);
    expect(await misfits(page, statTiles)).toEqual([]);
  });

  test(`the training choices read at ${width} wide with double text`, async ({ page }) => {
    await open(page, width, 32, usualAnswers());
    await page.getByRole('tab', { name: 'Training', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Select Steeplechase/ })).toBeVisible();
    expect(await misfits(page, '.discipline-picker__groups')).toEqual([]);
  });

  test(`the studbook's titles keep inside its pages at ${width} wide with double text`, async ({
    page,
  }) => {
    await open(page, width, 32, usualAnswers());
    await page.getByRole('tab', { name: 'Pedigree', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Five Generations' })).toBeVisible();
    expect(await misfits(page, '.studbook__header')).toEqual([]);
  });

  test(`body part names keep clear of their ratings at ${width} wide with double text`, async ({
    page,
  }) => {
    await open(page, width, 32);
    await page.getByRole('tab', { name: 'Conformation', exact: true }).click();
    const names = page.locator('.horse-body-name');
    await expect(names.getByText('Hindquarters', { exact: true })).toBeVisible();
    // Each name, with its help button, ends inside its own box, which ends before
    // the rating beside it begins.
    const spilling = await names.evaluateAll(async (all) => {
      await document.fonts.ready;
      return all
        .filter((name) => name.scrollWidth > name.clientWidth + 1)
        .map((name) => name.textContent?.trim().slice(0, 40));
    });
    expect(spilling).toEqual([]);
  });
}

test('at normal text the side-by-side parts still begin at the same widths', async ({ page }) => {
  await open(page, 768, 16, usualAnswers());
  await expect(page.getByTestId('horse-temperament-value')).toBeVisible();
  expect(await tracks(page, '.horse-page-columns')).toBe(2);
  expect(await tracks(page, statTiles)).toBe(5);
  await page.getByRole('tab', { name: 'Conformation', exact: true }).click();
  await expect(page.locator('.horse-body-name').first()).toBeVisible();
  expect(await tracks(page, '.horse-page-ledger--paired')).toBe(2);
  await page.getByRole('tab', { name: 'Training', exact: true }).click();
  await expect(page.locator('.discipline-picker__groups')).toBeVisible();
  expect(await tracks(page, '.discipline-picker__groups')).toBe(2);
  await page.setViewportSize({ width: 1024, height: 900 });
  expect(await tracks(page, '.discipline-picker__groups')).toBe(4);
  await page.getByRole('tab', { name: 'Pedigree', exact: true }).click();
  await expect(page.locator('.studbook')).toBeVisible();
  expect(await tracks(page, '.studbook')).toBe(2);
});
