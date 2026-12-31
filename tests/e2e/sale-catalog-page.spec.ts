/**
 * The Sale Catalog's page as a browser lays it out (Equoria-aqxv4.7): names stay whole on the
 * smallest phone, a picture shows the whole horse, and words about a horse whose window was
 * shut stay in sight however far down the book the player is.
 *
 * A real signed-in player on the real page; only the market's horses and the player's mare
 * are answered here, so that the names, breeds and places are known.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';

const test = base.extend<object, { buyer: SeededPlayerSession }>({
  buyer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ buyer }, use) => {
    await use(buyer.storageStatePath);
  },
});

const names = [
  'Midnight Sovereign',
  'Starlight Promenade in the Silver Meadows',
  'Honey in the Rock',
  'Champagne Waltz',
];
const horses = Array.from({ length: 30 }, (_, at) => ({
  id: 100001 + at * 37,
  name: names[at] ?? `Evening Primrose ${at}`,
  breed: 'Morgan',
  age: 7,
  sex: 'Stallion',
  color: 'Nonfading Black',
  owner: { username: 'Clove Creek' },
  sire: { id: 1, name: 'Dark Harbor' },
  dam: { id: 2, name: 'Evening Bell' },
  isOwnHorse: false,
  isShortlisted: false,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  imageUrl: '/images/breeds/morgan/nonfadingblack.webp',
  sale: { price: 6400 },
  stud: { mode: 'public', fee: 500 },
}));
const last = horses[29];
const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  // A mare can only be chosen for a stallion of her breed.
  breed: { id: 5, name: 'Morgan' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

async function openPage(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.route('**/api/v1/marketplace/search**', (route) => {
    const number = new URL(route.request().url()).searchParams.get('horseId');
    const found = number ? horses.filter(({ id }) => String(id) === number) : horses;
    const pagination = { page: 1, limit: 30, total: found.length, totalPages: 1 };
    return route.fulfill({ json: { success: true, data: { horses: found, pagination } } });
  });
  await page.route('**/api/v1/marketplace/my-listings**', (route) => {
    const pagination = { page: 1, limit: 30, total: 1, totalPages: 1 };
    const mine = { ...horses[0], salePrice: 6400 };
    return route.fulfill({ json: { success: true, data: [mine], pagination } });
  });
  await page.route(/\/api\/v1\/horses(\?.*)?$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { success: true, data: [wren] } })
      : route.continue()
  );
  await page.route('**/api/v1/studs/**', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 409,
          json: { success: false, message: 'server words', code: 'mareHasPendingRequest' },
        })
      : route.continue()
  );
  await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
  await expect(row(page, names[0])).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const row = (page: Page, name: string) =>
  page.locator('.catalog-row__horse', { hasText: name }).first();

/** The words of a text that a line break cuts in two. */
const wordsCut = (text: Locator) =>
  text.evaluate((element) => {
    const cut: string[] = [];
    const walker = document.createTreeWalker(element, 4); // the texts only
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
        if (lines.size > 1) cut.push(word[0]);
      }
    }
    return cut;
  });

const sidewaysRoom = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

for (const width of [320, 390]) {
  test(`${width} px: every name stays whole, in the book and in the ring`, async ({ page }) => {
    await openPage(page, width, 720);
    for (const name of names) {
      const inBook = row(page, name).locator('.catalog-row__name');
      expect.soft(await wordsCut(inBook), `${name} in the book`).toEqual([]);
    }
    expect.soft(await sidewaysRoom(page), 'the book').toBeLessThanOrEqual(0);

    for (const name of names) {
      await row(page, name).click();
      const heading = page.getByRole('dialog').getByRole('heading', { name });
      await expect(heading).toBeVisible();
      expect.soft(await wordsCut(heading), `${name} in the ring`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });

  test(`${width} px: the horse's number is in record lettering, in one piece`, async ({ page }) => {
    await openPage(page, width, 720);
    await row(page, names[1]).click();
    const number = page.getByRole('dialog').getByText(`#${horses[1].id}`, { exact: true });
    await expect(number).toBeVisible();
    await expect(number).toHaveCSS('font-family', /^"?Artavion Mono/);
    // The file of the weight it is drawn in: a browser fetches no other.
    const isLoaded = () =>
      number.evaluate((drawn) => {
        const { fontWeight, fontSize } = getComputedStyle(drawn);
        const font = `${fontWeight} ${fontSize} "Artavion Mono"`;
        return document.fonts.check(font, drawn.textContent ?? '');
      });
    await expect.poll(isLoaded).toBe(true);
    expect(await wordsCut(number)).toEqual([]);
    const box = (await number.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await sidewaysRoom(page)).toBeLessThanOrEqual(0);
  });

  test(`${width} px: words about a horse whose window was shut are in sight far down the book`, async ({
    page,
  }) => {
    await openPage(page, width, 720);
    await row(page, last.name).scrollIntoViewIfNeeded();
    await row(page, last.name).click();
    const ring = page.getByRole('dialog');
    await ring.getByRole('button', { name: /^Breed · / }).click();
    await ring.getByLabel('Choose one of your mares').selectOption('11');
    await page.keyboard.press('Escape');
    await expect(ring).toHaveCount(0);

    const words = page.getByRole('alert').filter({ hasText: last.name });
    await expect(words).toBeVisible();
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    );
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(720);
    // On the glass, and nothing lies over the first or the last of the words.
    const isSeen = await words.evaluate((element) => {
      const { left, top, bottom, width: wide } = element.getBoundingClientRect();
      return [top + 4, bottom - 4].map((y) => {
        const seen = document.elementFromPoint(left + wide / 2, y);
        return seen !== null && element.contains(seen);
      });
    });
    expect(isSeen).toEqual([true, true]);
  });
}

// Equoria-3tg70: a picture shows the whole horse, never a crop of it.
for (const width of [320, 390, 1440]) {
  test(`${width} px: a row's picture shows the whole horse, in the book and in My listings`, async ({
    page,
  }) => {
    await openPage(page, width, 900);
    const showsAll = async (picture: Locator) => {
      await expect(picture).toBeVisible();
      await expect(picture).toHaveCSS('object-fit', 'contain');
      // It is fetched once it is in sight, so it can come a moment after its frame.
      const isFetched = () =>
        picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0);
      await expect.poll(isFetched).toBe(true);
      const isInside = await picture.evaluate((image: HTMLImageElement) => {
        const frame = image.parentElement!.getBoundingClientRect();
        const box = image.getBoundingClientRect();
        return box.bottom <= frame.bottom + 1 && box.right <= frame.right + 1;
      });
      expect(isInside).toBe(true);
    };
    await showsAll(row(page, names[0]).locator('.catalog-picture > img'));
    await page.getByRole('button', { name: 'My listings' }).first().click();
    await showsAll(page.getByRole('dialog').locator('.catalog-picture > img').first());
  });
}
