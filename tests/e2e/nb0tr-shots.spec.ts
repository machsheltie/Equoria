/** Throwaway: Equoria-nb0tr pictures of real pages that use the shared drop-down. Never landed. */
import { test, type Page } from '@playwright/test';
import { setTextSize } from './helpers/rosterPage';

const sizes = [
  { key: 'wide', width: 1366, height: 900, text: 16 },
  { key: 'phone', width: 390, height: 844, text: 16 },
  { key: 'small', width: 320, height: 844, text: 16 },
  { key: 'big', width: 320, height: 1100, text: 32 },
];

async function shot(page: Page, name: string) {
  const data = (await page.screenshot({ type: 'jpeg', quality: 75 })).toString('base64');
  for (let at = 0, part = 0; at < data.length; at += 8000, part += 1)
    console.log(`SHOT ${name} ${part} ${data.slice(at, at + 8000)} END`);
}

/** Every drop-down on the page: room kept for the arrow, and whether its words are cut. */
async function measure(page: Page, name: string) {
  const lines = await page.evaluate(() =>
    Array.from(document.querySelectorAll('select'))
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => {
        const style = getComputedStyle(el);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const words = el.options[el.selectedIndex]?.text ?? '';
        const room =
          el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const needs = pen.measureText(words).width;
        const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return [
          el.id || el.getAttribute('aria-label') || '?',
          `arrow=${style.backgroundImage !== 'none'}`,
          `padRight=${style.paddingRight}`,
          `arrowNeeds=${0.75 * root + 12}`,
          `room=${Math.round(room)}`,
          `words=${Math.round(needs)}${needs > room + 0.5 ? ' CUT' : ''}`,
          `past=${Math.round(el.getBoundingClientRect().right - document.documentElement.clientWidth)}`,
        ].join(' ');
      })
  );
  for (const line of lines) console.log(`SELECT ${name} ${line}`);
}

async function open(page: Page, size: (typeof sizes)[number], path: string) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await setTextSize(page, size.text);
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  // The live-update connection stays open, so the network is never idle.
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(800);
}

async function centre(page: Page, selector: string) {
  await page
    .locator(selector)
    .first()
    .evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
}

test.describe.configure({ timeout: 90_000 });

for (const size of sizes) {
  test(`trainers ${size.key}`, async ({ page }) => {
    await open(page, size, '/trainers');
    await page.getByTestId('sort-select').selectOption('rate-desc');
    await centre(page, '[data-testid="personality-filter"]');
    await measure(page, `trainers-${size.key}`);
    await shot(page, `trainers-${size.key}`);
  });

  test(`tack ${size.key}`, async ({ page }) => {
    await open(page, size, '/tack-shop');
    const filter = page.getByLabel('Filter by discipline');
    await filter.waitFor();
    await centre(page, '[aria-label="Filter by discipline"]');
    await measure(page, `tack-${size.key}`);
    await shot(page, `tack-${size.key}`);
  });

  test(`search ${size.key}`, async ({ page }) => {
    await open(page, size, '/marketplace/horses');
    await page.getByRole('button', { name: 'Advanced filters' }).click();
    const breed = page.locator('#filter-breedId');
    const longest = await breed.evaluate(
      (el: HTMLSelectElement) =>
        Array.from(el.options).sort((a, b) => b.text.length - a.text.length)[0].value
    );
    await breed.selectOption(longest);
    await page.waitForTimeout(500);
    await centre(page, '#filter-color');
    await measure(page, `search-${size.key}`);
    await shot(page, `search-${size.key}`);
  });

  test(`others ${size.key}`, async ({ page }) => {
    for (const path of ['/competitions', '/prizes', '/leaderboards', '/riders', '/grooms']) {
      await open(page, size, path);
      await measure(page, `${path.slice(1)}-${size.key}`);
    }
  });
}
