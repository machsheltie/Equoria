/**
 * Buy and Breed stand still in the ring (Equoria-aqxv4.6). One press on Buy pays, with no
 * confirm page, so nothing the panel says or opens may bring Buy under a finger that was
 * meant for something else. Before this, opening the mare list moved Buy to where Breed had
 * been, and a second press on the same spot bought the horse.
 *
 * A real signed-in player on the real Sale Catalog (Equoria-aqxv4.7), whose own style sheet
 * decides how much room the words have; only the market's horses, the player's mares and EQ,
 * and the answers to Buy and Breed are given here.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { screenName, setTextSize, type Screen } from './helpers/rosterPage';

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

// Scroll bars take room on Windows; Playwright hides them.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const screens: Screen[] = [
  { width: 320, height: 640 },
  { width: 320, height: 640, text: 32 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 960, height: 768 },
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1366, height: 768, text: 32 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
  { width: 1920, height: 1080, text: 32 },
];

/** From 60em on, in the player's own text size, the ring stands beside the book. */
const isBesideBook = ({ width, text = 16 }: Screen) => width >= 60 * text;

const stallion = {
  id: 100007,
  name: 'Dancing Lantern',
  breed: 'American Saddlebred',
  age: 9,
  sex: 'Stallion',
  color: 'Bay',
  owner: { username: 'Brackenfield' },
  sire: { id: 1, name: 'Mist Flight' },
  dam: { id: 2, name: 'Desert Fire' },
  isOwnHorse: false,
  isShortlisted: false,
  stats: {},
  revealedTraits: { positive: [] as string[], negative: [] as string[] },
  traitLabels: { curiousMind: 'Curious', nervousNature: 'Nervous' },
  imageUrl: '/images/breeds/american_saddlebred/redchestnut.webp',
  sale: { price: 6700 } as { price: number } | null,
  stud: { mode: 'public', fee: 600 } as { mode: string; fee: number } | null,
};
type Horse = typeof stallion;

/** The rest of the page of the book. */
const others: Horse[] = Array.from({ length: 29 }, (_, at) => ({
  ...stallion,
  id: 100044 + at * 37,
  name: `Evening Primrose ${at + 1}`,
  imageUrl: '/images/breeds/morgan/nonfadingblack.webp',
}));

const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 5, name: 'American Saddlebred' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

interface Refusal {
  status: number;
  code: string;
  data?: object;
}

const ring = (page: Page) => page.getByRole('region', { name: 'In the ring' });
const buy = (page: Page) => ring(page).getByRole('button', { name: /^Buy for/ });
const breed = (page: Page) => ring(page).getByRole('button', { name: /^(Breed|Request) · / });
const mares = (page: Page) => ring(page).getByLabel('Choose one of your mares');
const inBook = (page: Page, name: string) =>
  page.locator('.catalog-row__horse', { hasText: name }).first();

/** Puts the horse in the ring: beside the book, or in the window over it. */
async function choose(page: Page, name: string) {
  await inBook(page, name).click();
  await expect(ring(page).getByRole('heading', { name, exact: true })).toBeVisible();
}

/** The page at one screen's size; what was sent, and what the server says next. */
async function openRing(page: Page, screen: Screen, over: Partial<Horse> = {}) {
  const horse = { ...stallion, ...over };
  const server = {
    /** What the catalog says of the horse when he is read again. */
    now: horse,
    money: 20_000_000,
    refusal: undefined as Refusal | undefined,
    /** Holds an answer back until it is called. */
    answer: undefined as (() => void) | undefined,
    purchases: [] as unknown[],
    breedings: [] as unknown[],
  };
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.route('**/api/v1/marketplace/search**', (route) => {
    const number = new URL(route.request().url()).searchParams.get('horseId');
    const book = [server.now, ...others];
    const horses = number ? book.filter(({ id }) => String(id) === number) : book;
    const pagination = { page: 1, limit: 30, total: horses.length, totalPages: 1 };
    return route.fulfill({ json: { success: true, data: { horses, pagination } } });
  });
  await page.route(/\/api\/v1\/horses(\?.*)?$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { success: true, data: [wren] } })
      : route.continue()
  );
  await page.route(/\/api\/v1\/auth\/profile(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const profile = await response.json();
    if (profile.data?.user) profile.data.user.money = server.money;
    return route.fulfill({ response, json: profile });
  });
  for (const [path, sent] of [
    ['**/api/v1/marketplace/buy/**', server.purchases],
    ['**/api/v1/studs/**', server.breedings],
  ] as const) {
    await page.route(path, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      sent.push(new URL(route.request().url()).pathname);
      await new Promise<void>((resolve) => {
        server.answer = resolve;
      });
      const { refusal } = server;
      if (!refusal) {
        return route.fulfill({ json: { success: true, data: { newBalance: 1, requestId: 1 } } });
      }
      const { status, ...rest } = refusal;
      return route.fulfill({ status, json: { success: false, message: 'server words', ...rest } });
    });
  }
  await page.goto('/marketplace/horses', { waitUntil: 'domcontentloaded' });
  await expect(inBook(page, horse.name)).toBeVisible();
  // The first horse of the book is in the ring beside it; on a phone a press brings him.
  if (isBesideBook(screen)) await expect(ring(page)).toBeVisible();
  else await choose(page, horse.name);
  await expect(ring(page).getByRole('heading', { name: horse.name })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(isBesideBook(screen) ? 0 : 1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // The page itself is still being put together for a moment.
  let before = '';
  const isSteady = async () => {
    const now = JSON.stringify(await places(page));
    const isSame = now === before;
    before = now;
    return isSame;
  };
  await expect.poll(isSteady, { intervals: [200] }).toBe(true);
  // Buy lets no pointer press it in the half second after it came (useFreshPress).
  await page.waitForTimeout(600);
  return server;
}
type Server = Awaited<ReturnType<typeof openRing>>;

/**
 * The catalog says something new of the horse, or the player's EQ changed: the player comes
 * back to the tab after a while, and the page reads both again.
 */
async function changeRing(
  page: Page,
  server: Server,
  { horse, money }: { horse?: Partial<Horse>; money?: number }
) {
  server.now = { ...server.now, ...horse };
  server.money = money ?? server.money;
  await page.evaluate(() => {
    const clock = Date.now.bind(Date);
    Date.now = () => clock() + 10 * 60_000;
    window.dispatchEvent(new Event('visibilitychange'));
  });
}

/** Two frames, so that everything which follows a new size has run. */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      })
  );

type Place = Record<'x' | 'y' | 'width' | 'height', number>;

/** Where the buttons stand on the glass, to half a pixel. */
async function places(page: Page) {
  await settle(page);
  const place = async (button: ReturnType<typeof buy>): Promise<Place | null> => {
    if ((await button.count()) === 0) return null;
    const box = (await button.boundingBox())!;
    const half = (at: number) => Math.round(at * 2) / 2;
    return { x: half(box.x), y: half(box.y), width: half(box.width), height: half(box.height) };
  };
  return { buy: await place(buy(page)), breed: await place(breed(page)) };
}

/** Both buttons on the glass, clear of the menu, as for a player about to press one. */
async function bringIntoView(page: Page) {
  const isClear = (button: ReturnType<typeof buy>) =>
    button.evaluate((element) => {
      const { left, top, bottom, width } = element.getBoundingClientRect();
      return [top + 2, bottom - 2].every((y) =>
        element.contains(document.elementFromPoint(left + width / 2, y))
      );
    });
  if ((await isClear(breed(page))) && (await isClear(buy(page)))) return;
  await breed(page).evaluate((button) =>
    button.closest('.ring-panel__offers')!.scrollIntoView({ block: 'center', behavior: 'instant' })
  );
  await settle(page);
}

for (const screen of screens) {
  test.describe(`the ring at ${screenName(screen)}`, () => {
    test('aqxv4.6: neither button moves for the mare list, a refusal, a notice or a busy word', async ({
      page,
    }) => {
      const server = await openRing(page, screen);
      await bringIntoView(page);
      const start = await places(page);
      const stand = async (when: string) => {
        expect.soft(await places(page), when).toEqual(start);
      };

      await breed(page).click();
      await expect(mares(page)).toBeVisible();
      await stand('the mare list is open');

      server.refusal = { status: 409, code: 'studTermsChanged' };
      await mares(page).selectOption({ index: 1 });
      await expect(ring(page).getByText('Breeding…')).toBeAttached();
      await stand('the mare is being asked for');
      await expect.poll(() => server.answer).toBeDefined();
      server.answer!();
      await expect(ring(page).getByRole('alert')).toBeAttached();
      await expect(buy(page)).not.toHaveAttribute('aria-disabled');
      await stand('the mare was refused');

      server.answer = undefined;
      server.refusal = { status: 409, code: 'priceChanged', data: { currentPrice: 9_999_999 } };
      server.now = { ...server.now, sale: { price: 9_999_999 } };
      await buy(page).click();
      await expect(buy(page)).toHaveAttribute('aria-busy', 'true');
      await stand('the horse is being bought');
      await expect.poll(() => server.answer).toBeDefined();
      server.answer!();
      await expect(buy(page)).toHaveText('Buy for 9,999,999 EQ');
      await stand('the price is longer');

      await breed(page).click();
      await expect(mares(page)).toHaveCount(0);
      await stand('the mare list is shut');

      await changeRing(page, server, { money: 10 });
      await expect(ring(page).getByText(/not have enough EQ/)).toBeAttached();
      await stand('the EQ is short');
    });

    // Beside the book the menu at the foot of the screen lies over what stands under the buttons.
    if (isBesideBook(screen)) {
      test('aqxv4.7: beside the book the list and the words leave the links in place too', async ({
        page,
      }) => {
        const server = await openRing(page, screen);
        await bringIntoView(page);
        const link = ring(page).getByRole('link', { name: 'Horse details' });
        const linkAt = async () => {
          await settle(page);
          const { x, y } = (await link.boundingBox())!;
          return { x: Math.round(x), y: Math.round(y) };
        };
        const start = await linkAt();
        // The picture gives the room, so the page under the menu stays too.
        const scrolled = () => page.evaluate(() => window.scrollY);
        const isRoomy = !screen.text;
        const scrolledAtStart = await scrolled();
        const buyTop = (await places(page)).buy!.y;
        const isOverBuy = async (part: ReturnType<typeof mares>) => {
          const box = (await part.boundingBox())!;
          return box.y >= 0 && box.y + box.height <= buyTop;
        };

        await breed(page).click();
        await expect(mares(page)).toBeVisible();
        expect.soft(await linkAt(), 'the mare list is open').toEqual(start);
        expect.soft(await isOverBuy(mares(page)), 'the list is in sight above Buy').toBe(true);
        // Past the list's own way in, which must not count as room it needs.
        await page.waitForTimeout(600);
        if (isRoomy) expect.soft(await scrolled(), 'the list is open').toBe(scrolledAtStart);
        await breed(page).click();

        server.refusal = { status: 409, code: 'priceChanged', data: { currentPrice: 7000 } };
        server.now = { ...server.now, sale: { price: 7000 } };
        await buy(page).click();
        await expect.poll(() => server.answer).toBeDefined();
        server.answer!();
        await expect(ring(page).getByRole('alert')).toBeVisible();
        expect.soft(await linkAt(), 'the horse was refused').toEqual(start);
        expect.soft(await isOverBuy(ring(page).getByRole('alert')), 'so are the words').toBe(true);
        if (isRoomy) expect.soft(await scrolled(), 'the horse was refused').toBe(scrolledAtStart);
      });
    }

    test('aqxv4.7: neither button moves for words about another horse', async ({ page }) => {
      const server = await openRing(page, screen);
      // Neither answer has come when the player turns to another horse.
      await breed(page).click();
      await mares(page).selectOption({ index: 1 });
      await expect.poll(() => server.answer).toBeDefined();
      const answerBreed = server.answer!;
      server.answer = undefined;
      await buy(page).click();
      await expect.poll(() => server.answer).toBeDefined();
      const answerBuy = server.answer!;
      if (!isBesideBook(screen)) {
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await choose(page, others[0].name);
      await bringIntoView(page);
      const start = await places(page);
      expect(start.buy, 'the other horse has both buttons').not.toBeNull();
      expect(start.breed).not.toBeNull();
      const words = page.getByRole('alert').filter({ hasText: stallion.name });
      const stand = async (when: string) => {
        expect.soft(await places(page), when).toEqual(start);
        if (!isBesideBook(screen)) return;
        const box = (await words.boundingBox())!;
        const isOverBuy = box.y >= 0 && box.y + box.height <= start.buy!.y;
        expect.soft(isOverBuy, `${when}: in sight above Buy`).toBe(true);
      };

      server.refusal = { status: 409, code: 'mareHasPendingRequest' };
      answerBreed();
      await expect(words).toBeAttached();
      await stand('his mare was refused');
      const before = (await words.textContent())!;
      server.refusal = { status: 409, code: 'colorChanged' };
      answerBuy();
      await expect(words).not.toHaveText(before);
      await stand('he was not bought either');
    });

    test('aqxv4.6: a second press on the same spot never buys the horse', async ({ page }) => {
      const server = await openRing(page, screen);
      await bringIntoView(page);
      for (const across of [0.05, 0.3, 0.5, 0.7, 0.95]) {
        for (const down of [0.1, 0.5, 0.9]) {
          const box = (await breed(page).boundingBox())!;
          const spot = [box.x + box.width * across, box.y + box.height * down] as const;
          await page.mouse.click(...spot);
          await expect(mares(page)).toBeVisible();
          // Longer than the pause after new terms, and than a double click.
          await page.waitForTimeout(600);
          await page.mouse.click(...spot);
          await settle(page);
          expect(server.purchases, `at ${across} across, ${down} down`).toEqual([]);
          await expect(mares(page), 'the same press shuts the list').toHaveCount(0);
        }
      }
    });

    // Equoria-3tg70: a picture shows the whole horse, never a crop of it.
    test('aqxv4.7: the picture shows the whole horse', async ({ page }) => {
      await openRing(page, screen);
      const picture = ring(page).getByRole('img');
      await expect(picture).toBeVisible();
      await expect(picture).toHaveCSS('object-fit', 'contain');
    });

    test('aqxv4.6: neither button moves when the words above them change', async ({ page }) => {
      const server = await openRing(page, screen);
      await bringIntoView(page);
      const start = await places(page);

      // The refused purchase reads the horse again: a longer color, and a trait revealed since.
      server.now = {
        ...stallion,
        color: 'Silver Dapple Black Seal Brown Sabino Rabicano Splashed White',
        revealedTraits: { positive: ['curiousMind'], negative: ['nervousNature'] },
      };
      server.refusal = { status: 409, code: 'colorChanged' };
      await buy(page).click();
      await expect.poll(() => server.answer).toBeDefined();
      server.answer!();
      await expect(ring(page).getByText('Revealed traits · Curious, Nervous')).toBeAttached();
      expect.soft(await places(page), 'two more lines above').toEqual(start);

      await changeRing(page, server, {
        horse: { color: 'Bay Roan', revealedTraits: stallion.revealedTraits },
      });
      await expect(ring(page).getByText(/^Revealed traits/)).toHaveCount(0);
      expect.soft(await places(page), 'the lines are gone again').toEqual(start);
    });

    test('aqxv4.6: a button that goes leaves the other where it was', async ({ page }) => {
      const server = await openRing(page, screen);
      await bringIntoView(page);
      const start = await places(page);
      await changeRing(page, server, { horse: { stud: null } });
      await expect(breed(page)).toHaveCount(0);
      expect.soft((await places(page)).buy, 'no longer at stud').toEqual(start.buy);

      await changeRing(page, server, { horse: { stud: stallion.stud, sale: null } });
      await expect(buy(page)).toHaveCount(0);
      expect.soft((await places(page)).breed, 'no longer for sale').toEqual(start.breed);
    });

    test('aqxv4.6: a button that comes leaves the other where it was', async ({ page }) => {
      const server = await openRing(page, screen, { sale: null });
      await breed(page).scrollIntoViewIfNeeded();
      const alone = await places(page);
      await changeRing(page, server, { horse: { sale: { price: 6700 } } });
      await expect(buy(page)).toBeVisible();
      expect.soft((await places(page)).breed, 'for sale now').toEqual(alone.breed);
    });

    test('aqxv4.6: neither button moves when the picture comes late or not at all', async ({
      page,
    }) => {
      let end = () => {};
      const isOver = new Promise<void>((resolve) => {
        end = resolve;
      });
      await page.route('**/american_saddlebred/redchestnut.webp', async (route) => {
        await isOver;
        await route.fulfill({ status: 404, body: '' });
      });
      await openRing(page, screen);
      await bringIntoView(page);
      const start = await places(page);
      end();
      await expect(ring(page).getByText('Portrait pending · Bay')).toBeAttached();
      expect.soft(await places(page), 'the picture could not be drawn').toEqual(start);
    });
  });
}

test('aqxv4.6: neither button moves for longer words in a window with room to spare', async ({
  page,
}) => {
  // Nothing to scroll yet, and a picture that very large text left no room to give.
  const server = await openRing(page, { width: 320, height: 2400, text: 32 });
  const start = await places(page);
  const isFull = await page
    .getByRole('dialog')
    .evaluate((window) => window.scrollHeight > window.clientHeight);
  expect(isFull).toBe(false);
  const color = 'Silver Dapple Black Seal Brown Sabino Rabicano Splashed White';
  await changeRing(page, server, { horse: { color } });
  await expect(ring(page).getByText(color)).toBeAttached();
  expect(await places(page)).toEqual(start);
  const below = await page
    .getByRole('dialog')
    .evaluate((window) => window.scrollHeight - window.clientHeight - window.scrollTop);
  expect(below, 'no empty room is left under the links').toBeLessThanOrEqual(2);
});

for (const [what, over] of [
  ['Buy alone', { stud: null }],
  ['Buy beside Breed', {}],
] as const) {
  test(`aqxv4.6: ${what} is as wide for a long price as for a short one`, async ({ page }) => {
    const server = await openRing(
      page,
      { width: 1366, height: 768 },
      { ...over, sale: { price: 5 } }
    );
    await buy(page).scrollIntoViewIfNeeded();
    const start = await places(page);
    for (const price of [6700, 9_999_999]) {
      await changeRing(page, server, { horse: { sale: { price } } });
      await expect(buy(page)).toHaveText(`Buy for ${price.toLocaleString('en-US')} EQ`);
      expect.soft(await places(page), `${price} EQ`).toEqual(start);
    }
  });
}

test('aqxv4.6: at the end of a small window the list shuts without moving a button', async ({
  page,
}) => {
  await openRing(page, { width: 320, height: 480 });
  await breed(page).click();
  await expect(mares(page)).toBeVisible();
  await page.getByRole('dialog').evaluate((window) => window.scrollTo(0, window.scrollHeight));
  const start = await places(page);
  await breed(page).click();
  await expect(mares(page)).toHaveCount(0);
  expect(await places(page)).toEqual(start);
});

for (const width of [959, 960]) {
  const where = width < 960 ? 'in a window over the book' : 'beside the book';
  test(`aqxv4.7: at ${width} px the ring is ${where}, and Buy stands still`, async ({ page }) => {
    const server = await openRing(page, { width, height: 768 });
    const columns = page.locator('.sale-page__columns');
    await expect(columns).toHaveCSS('display', width < 960 ? 'block' : 'grid');
    await bringIntoView(page);
    const start = await places(page);
    await breed(page).click();
    await expect(mares(page)).toBeVisible();
    expect.soft(await places(page), 'the mare list is open').toEqual(start);
    expect(server.purchases).toEqual([]);
  });
}

for (const screen of [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
]) {
  test.describe(`a phone's window at ${screenName(screen)}`, () => {
    test.use({ hasTouch: true });

    test('aqxv4.7: two taps on a row never buy the horse or book him', async ({ page }) => {
      const server = await openRing(page, screen);
      const horses = Array.from({ length: 12 }, (_, at) => ({ ...stallion, id: 900_001 + at }));
      await page.route('**/api/v1/marketplace/search**', (route) =>
        route.fulfill({
          json: {
            success: true,
            data: { horses, pagination: { page: 1, limit: 30, total: 12, totalPages: 1 } },
          },
        })
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.catalog-row__horse')).toHaveCount(12);
      // What the ring's buttons heard: each click's place in a run of clicks.
      const heard: number[] = [];
      await page.exposeFunction('hearRingClick', (detail: number) => void heard.push(detail));
      await page.evaluate(() =>
        window.addEventListener(
          'click',
          ({ target, detail }) => {
            const { hearRingClick } = window as unknown as { hearRingClick(_: number): void };
            if ((target as Element).closest('.ring-panel__button')) hearRingClick(detail);
          },
          true
        )
      );

      for (const button of [breed, buy]) {
        await choose(page, stallion.name);
        const box = (await button(page).boundingBox())!;
        await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        // A row goes where the button will come. The two taps are apart along it, as two taps
        // of a thumb are: the browser takes two on one spot for a double click while they are
        // less than about 400 ms apart, and the button refuses that click by itself.
        const taps = await page.evaluate(({ x, y, width, height }) => {
          const rows = [...document.querySelectorAll('.catalog-row__horse')];
          for (const row of rows) {
            for (const down of [0.5, 0.2, 0.8]) {
              const at = { first: x + width * 0.2, second: x + width * 0.8, y: y + height * down };
              const { top, height: tall } = row.getBoundingClientRect();
              window.scrollBy({ top: top + tall / 2 - at.y, behavior: 'instant' });
              const rowAt = (across: number) =>
                document.elementFromPoint(across, at.y)?.closest('.catalog-row__horse');
              const there = rowAt(at.first);
              if (there && rowAt(at.second) === there) return at;
            }
          }
          return undefined;
        }, box);
        expect(taps, 'a row can stand where the button comes').toBeDefined();
        const { first, second, y } = taps!;
        heard.length = 0;
        // Longer than a double tap lasts, and sooner than anybody has read the button.
        await page.touchscreen.tap(first, y);
        await page.waitForTimeout(350);
        await page.touchscreen.tap(second, y);
        await page.waitForTimeout(250);
        await expect(ring(page)).toBeVisible();
        expect(heard, 'the second tap reached the button, as a click of its own').toEqual([1]);
        expect(server.purchases).toEqual([]);
        expect(server.breedings).toEqual([]);
        if (button === buy) {
          await page.waitForTimeout(400);
          await page.touchscreen.tap(second, y);
          await expect.poll(() => server.purchases.length, 'a tap of its own buys').toBe(1);
          server.answer?.();
        } else {
          await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        }
      }
    });
  });
}
