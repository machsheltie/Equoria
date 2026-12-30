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

/** The horse's page with Buy in view, and a seller who can change the price. */
async function openForSale(page: Page) {
  const horse = { ...visited, forSale: true, salePrice: 3250 };
  const purchases: { price: number }[] = [];
  // A refused purchase makes the page read the horse again.
  let isReadAgain = false;
  await horsePageApp(
    page,
    {
      ...usualAnswers(),
      '/horses': [wren],
      '/horses/99/visit': (route: Route) => {
        isReadAgain = true;
        return route.fulfill({ json: { success: true, data: horse } });
      },
      // Every purchase is refused so that Buy stays, to be pressed again.
      'POST /marketplace/buy/99': (route: Route) => {
        const sent = route.request().postDataJSON() as { price: number };
        purchases.push(sent);
        isReadAgain = false;
        const isStale = sent.price !== horse.salePrice;
        return route.fulfill({
          status: isStale ? 409 : 400,
          json: {
            success: false,
            message: 'server words',
            ...(isStale
              ? { code: 'priceChanged', data: { currentPrice: horse.salePrice } }
              : { code: 'insufficientFunds' }),
          },
        });
      },
    },
    'today'
  );
  await page.goto('/horses/99?tab=stud-sale');

  const buy = page.getByRole('button', { name: /^Buy Moonrise Sonata/ });
  await buy.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const spot = await middleOf(buy);
  const prices = () => purchases.map(({ price }) => price);
  /** For a press that must send nothing: long enough for one to have sent. */
  const sentAfterAWhile = async () => {
    await page.waitForTimeout(250);
    return prices();
  };
  /** Longer than the pause after a new price. */
  const readTheTerms = () => page.waitForTimeout(600);
  // How many clicks have reached Buy: a release that makes none would prove nothing.
  await page.evaluate(() => {
    const count = window as unknown as { buyClicks: number };
    count.buyClicks = 0;
    const heard = ({ target }: Event) => {
      if ((target as Element).closest('button')?.textContent?.startsWith('Buy Moonrise')) {
        count.buyClicks += 1;
      }
    };
    document.addEventListener('click', heard, true);
  });
  const clicks = () => page.evaluate(() => (window as unknown as { buyClicks: number }).buyClicks);

  /**
   * The seller changes the price, and the player learns it from the refusal of a press
   * that leaves alone whatever is held: a screen reader's.
   */
  async function newPrice(price: number) {
    // The purchase before is over, with the read it asks for. Else Buy can be about to say
    // "Buying…", or that read brings the new price just before the press: nobody read it yet.
    await expect.poll(() => isReadAgain).toBe(true);
    await expect(buy).toBeEnabled();
    horse.salePrice = price;
    const before = purchases.length;
    await buy.evaluate((button: HTMLButtonElement) => button.click());
    await expect.poll(() => purchases.length).toBe(before + 1);
    await expect(buy).toContainText(`(${price.toLocaleString('en-US')} EQ)`);
    await expect(buy).toBeEnabled();
    await readTheTerms();
  }
  await readTheTerms();
  return { buy, spot, prices, sentAfterAWhile, clicks, newPrice };
}

test('gt5pt: a press held while the price changes buys nothing, whatever else is pressed', async ({
  page,
}) => {
  const { buy, spot, prices, sentAfterAWhile, clicks, newPrice } = await openForSale(page);

  // The mouse held down, another key pressed, the mouse let go.
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await newPrice(3600);
  await page.keyboard.press('Shift');
  await page.mouse.up();
  expect(await sentAfterAWhile()).toEqual([3250]);
  // The screen reader's and the mouse's.
  expect(await clicks()).toBe(2);

  // The space bar held down the same way. The browser may drop this press itself, as Buy is
  // disabled for a moment by the other one; either way it must buy nothing.
  await buy.focus();
  await page.keyboard.down('Space');
  await newPrice(3700);
  await page.keyboard.press('Shift');
  await page.keyboard.up('Space');
  expect(await sentAfterAWhile()).toEqual([3250, 3600]);

  // The left button let go while the right one is held: a click with no pointerup.
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.down({ button: 'right' });
  await newPrice(3800);
  const beforeChord = await clicks();
  await page.mouse.up();
  expect(await clicks()).toBe(beforeChord + 1);
  await page.mouse.up({ button: 'right' });
  expect(await sentAfterAWhile()).toEqual([3250, 3600, 3700]);

  // Enter pressed while the mouse is held is a press of its own; the mouse's is still old.
  await page.mouse.down();
  await newPrice(3900);
  // The purchase disabled Buy for a moment, which took the focus off it.
  await buy.focus();
  await page.keyboard.press('Enter');
  await expect.poll(prices).toEqual([3250, 3600, 3700, 3800, 3900]);
  // Its answer first: Buy can still look enabled before the purchase is drawn, and a release
  // on a disabled button makes no click.
  await expect(page.getByText('You do not have enough EQ to buy this horse.')).toBeVisible();
  await expect(buy).toBeEnabled();
  const beforeRelease = await clicks();
  await page.mouse.up();
  expect(await clicks()).toBe(beforeRelease + 1);
  expect(await sentAfterAWhile()).toEqual([3250, 3600, 3700, 3800, 3900]);

  // Let go off the button. The next press of the mouse buys at once.
  await page.mouse.down();
  await newPrice(4000);
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(prices).toEqual([3250, 3600, 3700, 3800, 3900, 3900, 4000]);
});

test.describe('where there are fingers too', () => {
  test.use({ hasTouch: true });

  test('gt5pt: a finger, and a left press made while the right button is down', async ({
    page,
  }) => {
    const { spot, prices, sentAfterAWhile, clicks, newPrice } = await openForSale(page);
    const session = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = spot.x) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y: spot.y }],
      });

    // A finger held on Buy over the new price. The browser still makes its click.
    await touch('touchStart');
    await newPrice(3600);
    const beforeLift = await clicks();
    await touch('touchEnd');
    await expect.poll(clicks).toBe(beforeLift + 1);
    expect(await sentAfterAWhile()).toEqual([3250]);

    // A finger that slides away from Buy, and then the right button first.
    await touch('touchStart');
    for (let by = 20; by <= 200; by += 20) await touch('touchMove', spot.x - by);
    await touch('touchEnd');
    await page.mouse.move(5, 5);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await newPrice(3700);
    const beforeRelease = await clicks();
    await page.mouse.up();
    expect(await clicks()).toBe(beforeRelease + 1);
    expect(await sentAfterAWhile()).toEqual([3250, 3600]);

    // The same press made at the price that stands buys, and so does a tap.
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(prices).toEqual([3250, 3600, 3700]);
    await page.mouse.up({ button: 'right' });
    await newPrice(3800);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(prices).toEqual([3250, 3600, 3700, 3700, 3800]);
  });
});
