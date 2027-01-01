/**
 * Leathersmith: whole item names at double text on a phone, and a keyboard craft that keeps
 * the player's place, in a real browser on the real server (Equoria-it983).
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { giveThemedPieces } from './fixtures/themedPieces';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

type UserPrisma = {
  user: {
    findUniqueOrThrow: (_a: {
      where: { id: string };
    }) => Promise<{ settings: Record<string, unknown> | null }>;
    update: (_a: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
};

/** Leather for exactly two Basic Halters. */
async function giveTwoLeather(userId: string): Promise<void> {
  const prisma = (await loadE2ePrisma()) as UserPrisma;
  const { settings } = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  await prisma.user.update({
    where: { id: userId },
    data: {
      settings: {
        ...settings,
        craftingMaterials: { leather: 2, cloth: 0, dye: 0, metal: 0, thread: 0 },
      },
    },
  });
}

const test = base.extend<{ crafter: SeededPlayerSession }>({
  crafter: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await giveTwoLeather(player.userId);
    await giveThemedPieces(player.userId, 'snowflakeLace', 2);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ crafter }, use) => {
    await use(crafter.storageStatePath);
  },
});

async function openWorkshop(page: Page, width: number, textSize: number) {
  await page.setViewportSize({ width, height: 900 });
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
  } else {
    await page.addInitScript((size) => {
      document.addEventListener(
        'readystatechange',
        () => (document.documentElement.style.fontSize = `${size}px`),
        { once: true }
      );
    }, textSize);
  }
  await page.goto('/crafting', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Basic Halter', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'Themed tack' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, textSize] of [
  [320, 32],
  [390, 16],
  [1366, 16],
]) {
  test(`every item name is whole at ${width} px with ${textSize} px text`, async ({
    page,
  }, testInfo) => {
    await openWorkshop(page, width, textSize);
    const rootSize = () =>
      page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(await rootSize()).toBe(textSize);
    const measured = await page.evaluate(() => {
      const { clientWidth } = document.documentElement;
      const root = document.querySelector('[data-testid="crafting-page"]')!;
      const cut = [...root.querySelectorAll<HTMLElement>('*')]
        .filter((el) => {
          const style = getComputedStyle(el);
          const clips = style.overflowX !== 'visible' && style.position !== 'absolute';
          return clips && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1;
        })
        .map((el) => (el.textContent ?? '').trim().slice(0, 40));
      const names = [...root.querySelectorAll<HTMLElement>('section[aria-labelledby] h3')];
      const outside = names
        .filter((name) => {
          const range = document.createRange();
          range.selectNodeContents(name);
          const card = name.closest('.p-4')?.getBoundingClientRect();
          return [...range.getClientRects()].some(
            (line) => line.right > Math.min(clientWidth, card?.right ?? clientWidth) + 1
          );
        })
        .map((name) => name.textContent);
      return { names: names.length, cut, outside };
    });
    // A viewport as tall as the page: a screenshot that has to resize it puts the text size
    // back to normal, so measure first and prove the picture was taken at the same size.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
    await page.getByTestId('crafting-page').screenshot({
      path: testInfo.outputPath(`crafting-${width}-${textSize}.png`),
      animations: 'disabled',
    });
    expect(await rootSize()).toBe(textSize);
    expect(measured.names).toBeGreaterThanOrEqual(4);
    expect({ cut: measured.cut, outside: measured.outside }).toEqual({ cut: [], outside: [] });
  });
}

test('a keyboard craft keeps the place: the button, then the name once nothing is left', async ({
  page,
}) => {
  await openWorkshop(page, 1366, 16);
  const read = async (path: string) => (await (await page.request.get(path)).json()).data;
  const { money } = (await read('/api/v1/auth/profile')).user;
  const halter = page.getByRole('button', { name: 'Craft for 75 EQ', exact: true });
  const leather = async () => (await read('/api/v1/crafting/materials')).materials.leather;

  await halter.focus();
  await page.keyboard.press('Enter');
  await expect.poll(leather).toBe(1);
  await expect(halter).toBeEnabled();
  await expect(halter).toBeFocused();

  await page.keyboard.press('Enter');
  await expect.poll(leather).toBe(0);
  await expect(halter).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Basic Halter', exact: true })).toBeFocused();
  expect((await read('/api/v1/auth/profile')).user.money).toBe(money - 150);
});
