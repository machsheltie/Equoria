// Throwaway: before/after pictures for Equoria-lzj11. Never lands.
import { test, expect } from '@playwright/test';
import { born, horsePageApp, patternedAnswers, thunder } from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const card = {
  imageUrl: '/images/breeds/american_saddlebred/darkchestnut.webp',
  sex: 'Mare',
  colorName: 'Chestnut',
  shade: 'dark',
  whitePattern: 'Sabino',
  markings: { faceMarking: 'blaze', legMarkings: { frontLeft: 'sock', hindRight: 'stocking' } },
  sire: { name: 'Midnight Ledger' },
  dam: { name: 'Whisperwillow' },
  traits: [],
};

for (const screen of [
  { width: 390, height: 844 },
  { width: 1366, height: 768 },
]) {
  test(`birth card ${screen.width}`, async ({ page }) => {
    await page.setViewportSize(screen);
    const answers = patternedAnswers();
    answers['/horses/7'] = { ...thunder, age: 0, ageYears: 0, dateOfBirth: born(1) };
    answers['/horses/7/birth-card'] = { card };
    await horsePageApp(page, answers, 'today');
    await page.goto('/horses/7');
    await expect(page.getByTestId('foal-birth-card')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/lzj11-pictures/card-${screen.width}.png` });
  });

  test(`pedigree ${screen.width}`, async ({ page }) => {
    await page.setViewportSize(screen);
    await horsePageApp(page, patternedAnswers(), 'today');
    await page.goto('/horses/7');
    await page.getByRole('tab', { name: 'Pedigree', exact: true }).click();
    await expect(page.locator('.studbook-place__coat')).toHaveCount(30);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    // The bottom ribbon and top bar would lie across a long element picture.
    await page.setViewportSize({ width: screen.width, height: 2600 });
    await page.waitForTimeout(500);
    const book = page.getByTestId('studbook-spread');
    await book.screenshot({ path: `test-results/lzj11-pictures/pedigree-${screen.width}.png` });
    const sizes = await page
      .locator('.studbook-chart__scroll')
      .evaluateAll((charts) => charts.map((chart) => [chart.clientWidth, chart.scrollWidth]));
    console.log(screen.width, 'charts [inside, needed]', JSON.stringify(sizes));
    if (screen.width < 1024) {
      await page
        .locator('.studbook-chart__scroll')
        .evaluateAll((charts) => charts.forEach((chart) => (chart.scrollLeft = 9999)));
      await book.screenshot({
        path: `test-results/lzj11-pictures/pedigree-${screen.width}-slid.png`,
      });
    }
  });
}
