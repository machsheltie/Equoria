/**
 * Buy and Breed stand still in the ring (Equoria-aqxv4.6). One press on Buy pays, with no
 * confirm page, so nothing the panel says or opens may bring Buy under a finger that was
 * meant for something else. Before this, opening the mare list moved Buy to where Breed had
 * been, and a second press on the same spot bought the horse.
 *
 * Only a real browser lays the panel out. No page holds it yet, so this mounts the real
 * parts beside the public sign-in page and answers their calls here.
 */
import { test, expect, type Page } from '@playwright/test';
import { screenName, setTextSize, type Screen } from './helpers/rosterPage';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const screens: Screen[] = [
  { width: 320, height: 640 },
  { width: 320, height: 640, text: 32 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1366, height: 768, text: 32 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
];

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

/** The panel at one screen's size; what was sent, and what the server says next. */
async function openRing(page: Page, screen: Screen, over: Partial<Horse> = {}) {
  const horse = { ...stallion, ...over };
  const server = {
    /** What the catalog says of the horse when he is read again. */
    now: horse,
    refusal: undefined as Refusal | undefined,
    /** Holds an answer back until it is called. */
    answer: undefined as (() => void) | undefined,
    purchases: [] as unknown[],
    breedings: [] as unknown[],
  };
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await page.goto('/login');
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const say = (body: object, status = 200) => route.fulfill({ status, json: body });
    if (path.endsWith('/csrf-token')) return say({ csrfToken: 'x' });
    // The sign-in page under the ring may still be asking to renew a sign-in it never had.
    if (path.startsWith('/api/v1/auth/')) return say({ success: false, message: 'none' }, 400);
    if (request.method() === 'GET') {
      if (path === '/api/v1/horses') return say({ success: true, data: [wren] });
      if (path !== '/api/v1/marketplace/search') return route.abort();
      const pagination = { page: 1, limit: 30, total: 1, totalPages: 1 };
      return say({ success: true, data: { horses: [server.now], pagination } });
    }
    const isPurchase = path.startsWith('/api/v1/marketplace/buy/');
    (isPurchase ? server.purchases : server.breedings).push(path);
    await new Promise<void>((resolve) => {
      server.answer = resolve;
    });
    const { refusal } = server;
    if (!refusal) return say({ success: true, data: { newBalance: 1, requestId: 1 } });
    const { status, ...rest } = refusal;
    return say({ success: false, message: 'server words', ...rest }, status);
  });
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/components/marketplace/__tests__/ringHarness.tsx').then((harness) =>
      harness.mountRing(${JSON.stringify({ horse, money: 20_000_000 })}))`
  );
  await expect(page.getByRole('heading', { name: horse.name })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return server;
}

/** The catalog says something new of the horse, or the player's EQ changed. */
const changeRing = (page: Page, now: { horse?: Partial<Horse>; money?: number }) =>
  page.evaluate((what) => {
    (window as unknown as { changeRing: (_now: object) => void }).changeRing(what);
  }, now);

const buy = (page: Page) => page.getByRole('button', { name: /^Buy for/ });
const breed = (page: Page) => page.getByRole('button', { name: /^(Breed|Request) · / });
const mares = (page: Page) => page.getByLabel('Choose one of your mares');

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

/** Both buttons on the glass, as for a player about to press one. */
async function bringIntoView(page: Page) {
  await breed(page).scrollIntoViewIfNeeded();
  await buy(page).scrollIntoViewIfNeeded();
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
      await expect(page.getByText('Breeding…')).toBeAttached();
      await stand('the mare is being asked for');
      await expect.poll(() => server.answer).toBeDefined();
      server.answer!();
      await expect(page.getByRole('alert')).toBeAttached();
      await expect(buy(page)).not.toHaveAttribute('aria-disabled');
      await stand('the mare was refused');

      server.answer = undefined;
      server.refusal = { status: 409, code: 'priceChanged', data: { currentPrice: 9_999_999 } };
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

      await changeRing(page, { money: 10 });
      await expect(page.getByText(/not have enough EQ/)).toBeAttached();
      await stand('the EQ is short');
    });

    // Beside the book the menu at the foot of the screen lies over what stands under the buttons.
    if (screen.width > 960) {
      test('aqxv4.7: beside the book the list and the words leave the links in place too', async ({
        page,
      }) => {
        const server = await openRing(page, screen);
        await bringIntoView(page);
        const link = page.getByRole('link', { name: 'Horse details' });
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
        await buy(page).click();
        await expect.poll(() => server.answer).toBeDefined();
        server.answer!();
        await expect(page.getByRole('alert')).toBeVisible();
        expect.soft(await linkAt(), 'the horse was refused').toEqual(start);
        expect.soft(await isOverBuy(page.getByRole('alert')), 'so are the words').toBe(true);
        if (isRoomy) expect.soft(await scrolled(), 'the horse was refused').toBe(scrolledAtStart);
      });
    }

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
      const picture = page.getByRole('region', { name: 'In the ring' }).getByRole('img');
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
      await expect(page.getByText('Revealed traits · Curious, Nervous')).toBeAttached();
      expect.soft(await places(page), 'two more lines above').toEqual(start);

      await changeRing(page, { horse: { color: 'Bay Roan' } });
      await expect(page.getByText(/^Revealed traits/)).toHaveCount(0);
      expect.soft(await places(page), 'the lines are gone again').toEqual(start);
    });

    test('aqxv4.6: a button that goes leaves the other where it was', async ({ page }) => {
      await openRing(page, screen);
      await bringIntoView(page);
      const start = await places(page);
      await changeRing(page, { horse: { stud: null } });
      await expect(breed(page)).toHaveCount(0);
      expect.soft((await places(page)).buy, 'no longer at stud').toEqual(start.buy);

      await changeRing(page, { horse: { stud: stallion.stud, sale: null } });
      await expect(buy(page)).toHaveCount(0);
      expect.soft((await places(page)).breed, 'no longer for sale').toEqual(start.breed);
    });

    test('aqxv4.6: a button that comes leaves the other where it was', async ({ page }) => {
      await openRing(page, screen, { sale: null });
      await breed(page).scrollIntoViewIfNeeded();
      const alone = await places(page);
      await changeRing(page, { horse: { sale: { price: 6700 } } });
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
      await expect(page.getByText('Portrait pending · Bay')).toBeAttached();
      expect.soft(await places(page), 'the picture could not be drawn').toEqual(start);
    });
  });
}

test('aqxv4.6: neither button moves for longer words in a window with room to spare', async ({
  page,
}) => {
  // Nothing to scroll yet, and a picture that very large text left no room to give.
  await openRing(page, { width: 320, height: 2400, text: 32 });
  const start = await places(page);
  const isFull = await page
    .getByRole('dialog')
    .evaluate((window) => window.scrollHeight > window.clientHeight);
  expect(isFull).toBe(false);
  const color = 'Silver Dapple Black Seal Brown Sabino Rabicano Splashed White';
  await changeRing(page, { horse: { color } });
  await expect(page.getByText(color)).toBeAttached();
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
    await openRing(page, { width: 1366, height: 768 }, { ...over, sale: { price: 5 } });
    await buy(page).scrollIntoViewIfNeeded();
    const start = await places(page);
    for (const price of [6700, 9_999_999]) {
      await changeRing(page, { horse: { sale: { price } } });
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
