/**
 * Her stall painting at the larger size on today's horse page (Equoria-mz0at.16,
 * Q-DESK-1298), in a real browser with the server's answers given: the painting
 * reaches both inner edges of its card, the horse stays whole on its straw, and
 * everything else on the page is where it was.
 */
import { test, expect, type Page } from '@playwright/test';
import { setTextSize, type Screen } from './helpers/rosterPage';
import { born, care, horsePageApp, usualAnswers, visited } from './helpers/horsePageApp';

test.use({
  storageState: { cookies: [], origins: [] },
  // Scroll bars take room on Windows; Playwright hides them.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const computers: Screen[] = [
  { width: 1366, height: 650 },
  { width: 1920, height: 940 },
  { width: 820, height: 1180 },
];
const phones = [
  { screen: { width: 390, height: 844 }, frame: { width: 356, height: 267 } },
  { screen: { width: 320, height: 568 }, frame: { width: 286, height: 214 } },
];
const everySize: Screen[] = [
  ...computers,
  ...phones.map((phone) => phone.screen),
  { width: 1366, height: 650, text: 32 },
  { width: 390, height: 844, text: 32 },
  { width: 320, height: 568, text: 32 },
];

const longName = 'Moonflower of the Quiet Silver River Bay';
/** Each kind of horse, with the share of the painting's height it stands at. */
const horses = [
  { kind: 'a grown horse with a long name', answers: { name: longName }, share: 0.6 },
  {
    kind: 'a pony',
    answers: { breed: { id: 3, name: 'Hackney Pony' }, name: 'Bramble' },
    share: 0.49,
  },
  { kind: 'an unnamed foal', answers: { name: 'unnamed', dateOfBirth: born(3) }, share: 0.4 },
];

const buttons = [
  'action-feed',
  'action-train',
  'action-enter-competition',
  'action-assign-rider',
  'action-groom-horse',
  'action-equip',
  'action-shoe-horse',
  'action-list-for-sale',
];
const sections = [
  'Overview',
  'Disciplines',
  'Genetics',
  'Conformation',
  'Gaits',
  'Progression',
  'Training',
  'Show Results',
  'Pedigree',
  'Progeny',
  'Tack',
  'Stud / Sale',
];

const sizeName = ({ width, height, text }: Screen) =>
  `${width} x ${height}${text ? `, text ${text} px` : ''}`;
const frame = (page: Page) => page.getByTestId('horse-stall-picture').locator('> div');

async function open(page: Page, screen: Screen, horse: object = {}, address = '/horses/7') {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  if (screen.text) await setTextSize(page, screen.text);
  await horsePageApp(page, usualAnswers(horse), 'today');
  await page.goto(address);
  // A phone's scroll bar takes no room; the computer's does.
  if (screen.width < 768) {
    await page.addStyleTag({ content: '* { scrollbar-width: none !important; }' });
  }
  // Large text that did not take would prove nothing.
  await expect(page.locator('html')).toHaveCSS('font-size', `${screen.text ?? 16}px`);
  await expect(page.getByTestId('horse-stall-picture')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    const pictures = document.querySelectorAll<HTMLImageElement>('.stall-picture img');
    await Promise.all([...pictures].map((picture) => picture.decode()));
  });
}

/** The inside of the card the picture hangs in, and the painting, left and right. */
const cardAndPainting = (page: Page) =>
  page.getByTestId('horse-stall-picture').evaluate((figure) => {
    const card = figure.parentElement!;
    const left = card.getBoundingClientRect().left + card.clientLeft;
    const painting = figure.querySelector('.stall-picture__painting')!.getBoundingClientRect();
    return {
      card: { left, width: card.clientWidth },
      painting: { left: painting.left, width: painting.width },
    };
  });

for (const screen of computers) {
  for (const [who, address] of [
    ['her own horse', '/horses/7'],
    ["another player's horse", `/horses/${visited.id}`],
  ]) {
    test(`the painting is as wide as its card at ${sizeName(screen)}, ${who}`, async ({ page }) => {
      await open(page, screen, {}, address);
      const { card, painting } = await cardAndPainting(page);
      expect(Math.abs(painting.width - card.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(painting.left - card.left)).toBeLessThanOrEqual(2);
    });
  }
}

test('the shape kept while the horse is read is the size of the picture', async ({ page }) => {
  await page.setViewportSize(computers[1]);
  const answers = { ...usualAnswers(), '/horses/7': () => new Promise(() => {}) };
  await horsePageApp(page, answers, 'today');
  await page.goto('/horses/7');
  const shape = (await page.locator('.stall-picture__waiting').boundingBox())!;
  // The loaded picture is 1150 wide, inside the card's two edges.
  expect(Math.abs(shape.width - 1150)).toBeLessThanOrEqual(2);
});

for (const { screen, frame: kept } of phones) {
  test(`a phone keeps its picture at ${sizeName(screen)}`, async ({ page }) => {
    await open(page, screen);
    const box = (await frame(page).boundingBox())!;
    expect(Math.abs(box.width - kept.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.height - kept.height)).toBeLessThanOrEqual(2);
    expect(box.width / box.height).toBeCloseTo(4 / 3, 2);
  });
}

for (const screen of everySize) {
  for (const { kind, answers, share } of horses) {
    test(`${kind} is whole on the straw at ${sizeName(screen)}`, async ({ page }) => {
      await open(page, screen, answers);
      const measured = await page.getByTestId('horse-stall-picture').evaluate((figure) => {
        const box = (selector: string) => {
          const part = figure.querySelector(selector);
          if (!part) return null;
          const { left, top, right, bottom, height } = part.getBoundingClientRect();
          return { left, top, right, bottom, height };
        };
        const page = document.documentElement;
        const found = {
          frame: box(':scope > div')!,
          scene: box('.stall-picture__scene')!,
          horse: box('.stall-picture__horse')!,
          plate: box('.stall-picture__plate'),
          room: page.clientWidth,
          slides: page.scrollWidth - page.clientWidth,
          slidesWithoutPicture: 0,
        };
        (figure as HTMLElement).style.display = 'none';
        found.slidesWithoutPicture = page.scrollWidth - page.clientWidth;
        return found;
      });
      const { frame: seen, scene, horse, plate } = measured;
      // An unnamed horse has a blank plate: the one painted on the wall.
      expect(plate === null).toBe(answers.name === 'unnamed');
      for (const part of [horse, ...(plate ? [plate] : [])]) {
        expect(part.left).toBeGreaterThanOrEqual(seen.left - 1);
        expect(part.right).toBeLessThanOrEqual(seen.right + 1);
        expect(part.top).toBeGreaterThanOrEqual(seen.top - 1);
        expect(part.bottom).toBeLessThanOrEqual(seen.bottom + 1);
      }
      expect(horse.height / scene.height).toBeCloseTo(share, 2);

      expect(seen.left).toBeGreaterThanOrEqual(0);
      expect(seen.right).toBeLessThanOrEqual(measured.room);
      expect(measured.slides).toBeLessThanOrEqual(measured.slidesWithoutPicture);
      expect(measured.slides).toBeLessThanOrEqual(0);
    });
  }
}

// The three Care Team rows with the longest level word (Equoria-yc5dh).
const person = (name: string) => ({ name, starLevel: 'intermediate' });
const staffed = {
  ...usualAnswers(),
  '/trainers/assignments': [
    {
      id: 1,
      trainerId: 1,
      trainerName: 'Alice Thornton',
      horseId: 7,
      isActive: true,
      trainerSessionRate: 1250,
      trainerStarLevel: 'intermediate',
      trainerPersonality: 'encouraging',
    },
  ],
  '/grooms/care/7': { ...care, groom: { id: 1, ...person('Hazel Brook') } },
  '/riders/assignments': [
    {
      id: 1,
      riderId: 1,
      horseId: 7,
      isActive: true,
      riderName: 'Rowan Ashford',
      riderStarLevel: 'intermediate',
    },
  ],
  '/horses/99/visit': {
    ...visited,
    careTeam: {
      trainer: person('Alice Thornton'),
      groom: person('Hazel Brook'),
      rider: person('Rowan Ashford'),
    },
  },
};

for (const { width, text } of [
  { width: 320, text: 32 },
  { width: 375, text: 32 },
  { width: 375, text: 24 },
]) {
  for (const [who, address] of [
    ['her own horse', '/horses/7'],
    ["another player's horse", `/horses/${visited.id}`],
  ]) {
    test(`the care team stays in its card at ${width} px, text ${text} px, ${who}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 568 });
      await setTextSize(page, text);
      await horsePageApp(page, staffed, 'today');
      await page.goto(address);
      await page.addStyleTag({ content: '* { scrollbar-width: none !important; }' });
      await expect(page.locator('html')).toHaveCSS('font-size', `${text}px`);
      const team = page.getByTestId('care-team');
      await expect(team.getByTestId('staff-level')).toHaveCount(3);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const measured = await team.evaluate((card) => ({
        card: card.scrollWidth - card.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // How many lines each level word takes: one means it is not cut in two.
        words: [...card.querySelectorAll('.staff-level > span:first-child')].map((word) => {
          const range = document.createRange();
          range.selectNodeContents(word);
          return range.getClientRects().length;
        }),
      }));
      expect(measured.page).toBeLessThanOrEqual(0);
      expect(measured.card).toBeLessThanOrEqual(0);
      expect(measured.words).toEqual([1, 1, 1]);
    });
  }
}

for (const screen of computers) {
  test(`scrolled to, the horse is whole between the bars at ${sizeName(screen)}`, async ({
    page,
  }) => {
    await open(page, screen);
    const room = await page.getByTestId('horse-stall-picture').evaluate((figure) => {
      const box = (part: Element) => part.getBoundingClientRect();
      const found = (selector: string) => box(document.querySelector(selector)!);
      const top = found('[data-testid="main-navigation"]').bottom;
      const under = found('[data-testid="contextual-bottom-actions"]').top;
      const horse = figure.querySelector('.stall-picture__horse')!;
      window.scrollBy(0, (box(horse).top + box(horse).bottom - top - under) / 2);
      const [after, scene] = [box(horse), box(figure.querySelector(':scope > div')!)];
      return {
        top,
        under,
        horse: { top: after.top, bottom: after.bottom },
        painting: scene.height,
      };
    });
    expect(room.horse.top).toBeGreaterThanOrEqual(room.top);
    expect(room.horse.bottom).toBeLessThanOrEqual(room.under);
    // On a tall enough computer screen the whole painting fits there too.
    if (screen.height >= 940) {
      expect(room.painting).toBeLessThanOrEqual(room.under - room.top);
    }
  });
}

for (const screen of [...computers, phones[0].screen]) {
  test(`every button and section is where it was at ${sizeName(screen)}`, async ({ page }) => {
    await open(page, screen);
    const bar = page.getByTestId('horse-action-bar');
    for (const button of buttons) await expect(bar.getByTestId(button)).toBeVisible();
    await expect(bar.getByRole('button')).toHaveCount(buttons.length);

    await expect(page.getByRole('tab')).toHaveText(sections);
    const order = [
      page.getByRole('heading', { level: 1, name: 'Thunder' }),
      page.getByTestId('show-record'),
      page.getByTestId('horse-stall-picture'),
      page.getByTestId('horse-quick-stat-precision'),
      page.getByRole('tab', { name: 'Overview', exact: true }),
    ];
    const tops: number[] = [];
    for (const part of order) tops.push((await part.boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await expect(page.locator('[data-testid^="horse-quick-stat-"]')).toHaveCount(10);

    const before = (await bar.boundingBox())!;
    expect(before.y + before.height).toBeGreaterThan(screen.height - 120);
    expect(before.y + before.height).toBeLessThanOrEqual(screen.height);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect((await bar.boundingBox())!.y).toBeCloseTo(before.y, 0);
  });
}
