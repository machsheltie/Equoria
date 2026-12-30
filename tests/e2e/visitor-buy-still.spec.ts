/**
 * Buy on another player's horse page takes no press that was not meant for it
 * (Equoria-gt5pt). One press pays, with no confirm page. Only a real browser lays the page
 * out, so this presses the places the buttons stand, with the server's answers given.
 */
import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { horsePageApp, usualAnswers, visited } from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 1366, height: 768 },
});

const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 4, name: 'Friesian' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

async function middleOf(button: Locator) {
  const box = (await button.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The second click of a double click, at a place. */
async function secondClick(page: Page, { x, y }: { x: number; y: number }) {
  await page.mouse.move(x, y);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
}

test('gt5pt: the mare list, a double click and a refusal buy nothing nobody meant', async ({
  page,
}) => {
  const horse = { ...visited, forSale: true, salePrice: 3250 as number | null };
  const purchases: { price: number }[] = [];
  await horsePageApp(
    page,
    {
      ...usualAnswers(),
      '/horses': [wren],
      '/horses/99/visit': (route: Route) => route.fulfill({ json: { success: true, data: horse } }),
      'POST /marketplace/buy/99': (route: Route) => {
        purchases.push(route.request().postDataJSON());
        const refusal =
          purchases.length === 1
            ? { code: 'priceChanged', data: { currentPrice: 3600 } }
            : { code: 'notForSale' };
        horse.salePrice = 3600;
        if (refusal.code === 'notForSale') horse.forSale = false;
        return route.fulfill({
          status: refusal.code === 'notForSale' ? 400 : 409,
          json: { success: false, message: 'server words', ...refusal },
        });
      },
    },
    'today'
  );
  await page.goto('/horses/99?tab=stud-sale');

  const buy = page.getByRole('button', { name: /^Buy Moonrise Sonata/ });
  const breed = page.getByRole('button', { name: /^Breed to / });
  const mares = page.getByLabel('Choose one of your mares');
  await buy.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const atBuy = await buy.boundingBox();
  const spot = await middleOf(buy);

  // The mare list opens under Breed: where Buy stood, nothing buys.
  await breed.click();
  await expect(mares).toBeVisible();
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.press('Escape');
  await breed.click();
  await expect(mares).toHaveCount(0);
  expect(await buy.boundingBox()).toEqual(atBuy);
  // Nor does a double click on Breed, which opens the list and shuts it.
  const atBreed = await middleOf(breed);
  await page.mouse.dblclick(atBreed.x, atBreed.y);
  await expect(mares).toHaveCount(0);
  expect(purchases).toEqual([]);

  // A refusal with another price: Buy stands where it stood, and the second click of a
  // double click on it buys nothing.
  await page.mouse.click(spot.x, spot.y);
  await expect(buy).toHaveText('Buy Moonrise Sonata (3,600 EQ)');
  await expect(buy).toBeEnabled();
  const after = (await buy.boundingBox())!;
  expect({ x: after.x, y: after.y }).toEqual({ x: atBuy!.x, y: atBuy!.y });
  await secondClick(page, spot);
  await page.waitForTimeout(600);
  expect(purchases).toHaveLength(1);

  // A press of its own buys; the horse is gone, and nothing under the old place buys.
  await page.mouse.click(spot.x, spot.y);
  await expect(
    page.getByText('This horse is no longer for sale. It was sold or taken off sale.')
  ).toBeVisible();
  await expect(buy).toHaveCount(0);
  await page.mouse.click(spot.x, spot.y);
  expect(purchases.map(({ price }) => price)).toEqual([3250, 3600]);
});
