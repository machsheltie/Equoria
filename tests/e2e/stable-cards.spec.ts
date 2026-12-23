/**
 * The stable page's horse cards in a real browser (Equoria-7ho8q.6.5): what only
 * layout can show. How many go across at each size, nothing cut or spilling out of
 * a card, arches level along a row, and a focused card clear of both bars.
 *
 * No page holds them before Equoria-7ho8q.6.9, so this opens the public sign-in
 * page and mounts the real ones beside it with stableCardHarness.tsx.
 */
import { test, expect, type Page } from '@playwright/test';
import { gameCalendarDate } from '../../backend/utils/gameTime.mjs';
import { screenName, type Screen } from './helpers/rosterPage';

test.use({ storageState: { cookies: [], origins: [] } });

const day = 86_400_000;

/** Horses of every kind of card: each state, need, name length, breed and picture. */
function drawnStable() {
  const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
  const dateAgo = (days: number) => gameCalendarDate(new Date(), -days).toISOString();
  const inFoal = (days: number) => ({ breedingState: 'inFoal', inFoalSinceDate: ago(7 - days) });
  const picture = (path: string) => ({ imageUrl: `/images/breeds/${path}.webp` });
  const kinds: { name: string; breed: string; color: string; [field: string]: unknown }[] = [
    {
      name: 'Celestial Dream',
      breed: 'Morgan',
      color: 'White Grey',
      sex: 'Mare',
      ...picture('morgan/whitegrey'),
      ...inFoal(3),
      lastGroomed: ago(2),
    },
    {
      name: 'Silver Eclipse',
      breed: 'Alter Real',
      color: 'Nonfading Black',
      ready: true,
      ...picture('alterReal/nonfadingblack'),
    },
    {
      name: 'Moonlit Grace',
      breed: 'Abaco Barb',
      color: 'Red Chestnut',
      sex: 'Mare',
      ...picture('abacoBarb/redchestnut'),
      ...inFoal(7),
      hasChampionship: true,
    },
    {
      name: "Storm's Whisper",
      breed: 'Abyssinian',
      color: 'Dapple Grey',
      ready: true,
      ...picture('abyssinian/dapplegrey'),
      lastFedDate: ago(1),
      lastShod: ago(6),
    },
    {
      name: 'Aurora Belle',
      breed: 'Akhal-Teke',
      color: 'Golden Palomino',
      sex: 'Mare',
      ready: true,
      ...picture('akhal-teke/goldenpalomino'),
    },
    {
      name: 'Nightfall King',
      breed: 'Abaga',
      color: 'Fading Black',
      breedingState: 'atStud',
      ...picture('abaga/fadingblack'),
    },
    {
      name: 'Lunar Whisper',
      breed: 'Aegidienberger',
      color: 'Silver Bay',
      sex: 'Filly',
      ageYears: 1,
      breedingState: 'tooYoung',
      ...picture('aegidienberger/silverbay'),
    },
    {
      name: 'Midnight Sovereign',
      breed: 'American Saddlebred',
      color: 'Copper Bay',
      ageYears: 10,
      ready: true,
      ...picture('american_saddlebred/copperbay'),
      lastVettedDate: dateAgo(9),
    },
    {
      name: 'Juniper Jack',
      breed: 'Hackney Pony',
      color: 'Black Seal Brown',
      ...picture('hackneyPony/blacksealbrown'),
      lastShod: ago(9),
    },
    {
      name: "Nova's Echo",
      breed: 'Adaev',
      color: 'Steel Grey',
      ready: true,
      ...picture('adaev/steelgrey'),
      lastGroomed: ago(4),
    },
    {
      name: 'Desert Rose',
      breed: 'Arabian',
      color: 'Dapple Grey',
      sex: 'Mare',
      breedingState: 'resting',
      breedingCooldownEndsAt: ago(-4),
    },
    {
      name: 'Old Ironsides',
      breed: 'Friesian',
      color: 'Black',
      ageYears: 24,
      breedingState: 'retired',
    },
    {
      name: 'Wanda',
      breed: 'Welsh Mountain Pony',
      color: 'Light Chocolate Dapple Seal Buckskin',
      sex: 'Mare',
      breedingState: 'requestWaiting',
      lastFedDate: undefined,
    },
    {
      name: 'Her Royal Highness Countess Marigold III',
      breed: 'Lusitano',
      color: 'Bay',
      sex: 'Mare',
      ready: true,
    },
    {
      name: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',
      breed: 'Morgan',
      color: 'Bay',
      ready: true,
      displayedHealth: 'Good',
    },
    {
      name: 'unnamed',
      breed: 'Morgan',
      color: 'Bay Dun',
      sex: 'Filly',
      ageYears: 0,
      dateOfBirth: dateAgo(2),
      breedingState: 'tooYoung',
      ...picture('morgan/baydun'),
    },
  ];
  const horses = Array.from({ length: 96 }, (_, index) => {
    const { breed, color, ready, ...rest } = kinds[index % kinds.length];
    const fields = {
      id: index + 1,
      breed: { id: (index % kinds.length) + 1, name: breed },
      phenotype: { colorName: color },
      ageYears: 8,
      sex: 'Stallion',
      displayedHealth: 'Good',
      lastFedDate: ago(0),
      lastGroomed: ago(0),
      lastShod: ago(0),
      lastVettedDate: dateAgo(0),
      breedingState: 'breedable',
      ...rest,
    };
    return { horse: fields, trainable: ready ? { age: 8, canTrain: true } : undefined };
  });
  return {
    horses: horses.map(({ horse }) => horse),
    trainable: Object.fromEntries(
      horses.filter((each) => each.trainable).map((each) => [each.horse.id, each.trainable])
    ),
  };
}

async function openCards(page: Page, screen: Screen) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: screen.text, fixed: 13 } });
  }
  await page.goto('/login');
  // A string, so the test runner leaves the import for the browser and Vite.
  await page.evaluate(
    `import('/src/pages/stable/__tests__/stableCardHarness.tsx').then((harness) =>
      harness.mountStableCards(${JSON.stringify(drawnStable())}))`
  );
  await page.evaluate(() => {
    document.querySelector('[data-harness]')!.classList.add('app-shell');
    // The scroll bar Windows draws, which this browser does not.
    if (innerWidth >= 1024) document.documentElement.style.paddingRight = '17px';
  });
  await expect(page.getByTestId('horse-card')).toHaveCount(96);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const screens: (Screen & { across: number })[] = [
  { width: 1440, height: 900, across: 6 },
  { width: 1280, height: 720, across: 5 },
  { width: 1920, height: 1080, across: 8 },
  { width: 768, height: 1024, across: 4 },
  { width: 390, height: 844, across: 2 },
  { width: 360, height: 740, across: 2 },
  { width: 320, height: 568, across: 1 },
  { width: 1280, height: 720, text: 32, across: 2 },
  { width: 390, height: 844, text: 32, across: 1 },
];

for (const screen of screens) {
  test(`${screen.across} across with nothing cut, at ${screenName(screen)}`, async ({
    page,
  }, info) => {
    await openCards(page, screen);
    await page.screenshot({ path: info.outputPath('cards.png') });
    const found = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('.stable-card')].slice(0, 16);
      // Cards off the screen are not laid out until asked for.
      cards.forEach((card) => (card.style.contentVisibility = 'visible'));
      const top = cards[0].getBoundingClientRect().top;
      const spills: string[] = [];
      const longNames: string[] = [];
      const rows = new Map<number, Set<number>>();
      for (const card of cards) {
        const edge = card.getBoundingClientRect();
        const name = card.querySelector('.stable-card__name')!.textContent!;
        for (const part of card.querySelectorAll<HTMLElement | SVGElement>(
          ':scope > :not(.stable-card__spoken), .stable-card__title > *, .stable-card__facts span, .stable-card__heart, .stable-card__pill, .stable-card__mark, .stable-card__label, .stable-card__dots'
        )) {
          const box = part.getBoundingClientRect();
          const outside =
            box.left < edge.left || box.right > edge.right || box.bottom > edge.bottom;
          // The pill may be wider than the arch it stands on, never than the card.
          const cut =
            !part.matches('.stable-card__frame') &&
            part.clientWidth > 0 &&
            part.scrollWidth > part.clientWidth + 1;
          if (outside || cut) spills.push(`${name}: ${part.getAttribute('class')}`);
        }
        for (const mark of card.querySelectorAll('.stable-card__mark')) {
          const box = mark.getBoundingClientRect();
          for (const part of mark.children) {
            const inner = part.getBoundingClientRect();
            if (inner.left < box.left || inner.right > box.right) spills.push(`${name}: in mark`);
          }
        }
        const words = card.querySelector('.stable-card__name')!;
        const lineHeight = parseFloat(getComputedStyle(words).lineHeight);
        if (words.getBoundingClientRect().height > lineHeight * 1.5) longNames.push(name);
        const title = card.querySelector('.stable-card__facts')!.getBoundingClientRect();
        const arch = card.querySelector('.stable-arch')!.getBoundingClientRect();
        if (title.bottom > arch.top) spills.push(`${name}: words over the arch`);
        const row = rows.get(edge.top) ?? new Set();
        rows.set(edge.top, row.add(Math.round(arch.top)));
      }
      return {
        across: cards.filter((card) => card.getBoundingClientRect().top === top).length,
        spills,
        longNames,
        levels: [...rows.values()].map((row) => row.size),
        pageOver: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect.soft(found.across).toBe(screen.across);
    expect.soft(found.spills).toEqual([]);
    // The names in her pictures stand on one line; only far longer ones take more.
    const drawn = found.longNames.filter((name) => name.length <= 18);
    if (!screen.text) expect.soft(drawn).toEqual([]);
    expect.soft(Math.max(...found.levels), 'arches level along a row').toBe(1);
    expect.soft(found.pageOver).toBeLessThanOrEqual(0);
  });
}

test('every picture loads and frames the head, whichever way it looks', async ({ page }) => {
  await openCards(page, { width: 1440, height: 900 });
  const pictures = page.locator('.stable-arch__horse');
  const noses: Record<string, number> = {};
  for (let index = 0; index < 15; index += 1) {
    const picture = pictures.nth(index);
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    // How far the picture's edge is inside the arch, on the side the horse looks to.
    const [name, nose] = await picture.evaluate((img: HTMLImageElement) => {
      const night = img.parentElement!.getBoundingClientRect();
      const box = img.getBoundingClientRect();
      const inside = img.dataset.faces === 'left' ? box.left - night.left : night.right - box.right;
      return [img.getAttribute('src')!, inside / night.width] as const;
    });
    noses[name] = Math.round(nose * 100) / 100;
  }
  expect(Object.keys(noses).length).toBeGreaterThan(12);
  expect(Object.entries(noses).filter(([, nose]) => nose < 0.07 || nose > 0.08)).toEqual([]);
});

for (const screen of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`a card reached with Tab shows its whole ring between the bars, at ${screenName(screen)}`, async ({
    page,
  }) => {
    await openCards(page, screen);
    await page.getByTestId('horse-card').first().focus();
    for (let step = 0; step < 20; step += 1) {
      await page.keyboard.press('Tab');
      const room = await page.evaluate(() => {
        const card = document.activeElement!.getBoundingClientRect();
        const bar = document.querySelector('[data-harness] > div')!.getBoundingClientRect();
        const menu = document
          .querySelector('[data-harness] nav[aria-label="Primary navigation"]')!
          .getBoundingClientRect();
        const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
        return {
          isCard: document.activeElement!.matches('.stable-card'),
          above: card.top - bar.bottom,
          below: menu.top - card.bottom,
          ring: `${outlineStyle} ${outlineWidth}`,
        };
      });
      expect(room.isCard).toBe(true);
      expect(room.above).toBeGreaterThanOrEqual(4);
      expect(room.below).toBeGreaterThanOrEqual(4);
      expect(room.ring).toBe('solid 2px');
    }
  });
}
