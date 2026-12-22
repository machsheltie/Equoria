/**
 * The top bar on a phone with large browser text (Equoria-0uou6).
 *
 * At 320 px with 24 px browser text the bell, help, settings and log-out
 * buttons lay on top of the coins and Messages. Every control must stay clear
 * of the others, inside the screen, and reachable by touch and by keyboard.
 *
 * The text size is the browser's own default font size (what a player changes
 * in the browser's settings), set through Chromium's DevTools protocol.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { fillTopBar } from './fixtures/topBarPlayer';

const money = 123_456_789;
const unread = 12;

const test = base.extend<object, { topBarPlayer: SeededPlayerSession }>({
  topBarPlayer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await fillTopBar(player.userId, money, unread);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  storageState: async ({ topBarPlayer }, use) => {
    await use(topBarPlayer.storageStatePath);
  },
});

/** Left to right, then down: the order a keyboard player meets them. */
const controls = [
  'hamburger-menu',
  'coins-display',
  'top-hud-messages',
  'notification-indicator',
  'need-help-button',
  'user-avatar',
  'logout-button',
];

async function openWithText(page: Page, path: string, textSize: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: textSize } });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('coins-display')).toHaveText(`${money.toLocaleString('en-US')} EQ`);
  await expect(page.getByTestId('top-hud-messages-badge')).toHaveText(String(unread));
  await page.evaluate(() => document.fonts.ready);
  // The setting reached the page; otherwise every size below would be 16 px.
  expect(
    await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  ).toBe(textSize);
}

/** Every way the bar's controls are in each other's way. Empty when all is well. */
async function topBarProblems(page: Page): Promise<string[]> {
  return page.evaluate((testIds) => {
    const problems: string[] = [];
    const bar = document.querySelector('.equoria-top-hud__bar')!.getBoundingClientRect();
    const boxes = testIds.map((id) => {
      const element = document.querySelector(`[data-testid="${id}"]`)!;
      return { id, element, box: element.getBoundingClientRect() };
    });
    boxes.forEach(({ id, element, box }, index) => {
      if (box.width === 0 || box.height === 0) problems.push(`${id} has no size`);
      if (box.left < 0 || box.right > window.innerWidth) problems.push(`${id} runs off the side`);
      if (box.top < bar.top || box.bottom > bar.bottom) problems.push(`${id} leaves the bar`);
      const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      if (!hit || !element.contains(hit)) problems.push(`${id} cannot be pressed at its center`);
      for (const other of boxes.slice(index + 1)) {
        if (
          box.left < other.box.right &&
          other.box.left < box.right &&
          box.top < other.box.bottom &&
          other.box.top < box.bottom
        ) {
          problems.push(`${id} and ${other.id} overlap`);
        }
      }
    });
    if (document.documentElement.scrollWidth > window.innerWidth) {
      problems.push('the page scrolls sideways');
    }
    return problems;
  }, controls);
}

test.describe('Top bar with large browser text (Equoria-0uou6)', () => {
  for (const width of [320, 360, 390]) {
    for (const textSize of [16, 20, 24]) {
      test(`${width} px wide, ${textSize} px text: no control covers another`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openWithText(page, '/bank', textSize);

        expect(await topBarProblems(page)).toEqual([]);

        await page.getByTestId(controls[0]).focus();
        const reached = [controls[0]];
        for (let step = 1; step < controls.length; step += 1) {
          await page.keyboard.press('Tab');
          reached.push(
            await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')
          );
        }
        expect(reached).toEqual(controls);
      });
    }
  }

  test('the bar tells the stable how tall it is, so its barns pin below both rows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await openWithText(page, '/bank', 24);
    const header = page.getByTestId('main-navigation');
    const pinTop = () =>
      page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roster-pin-top'))
      );

    const narrow = (await header.boundingBox())!.height;
    await expect.poll(pinTop).toBeCloseTo(narrow, 1);

    // One row again on a wider screen: the pin follows it back up.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(narrow);
    const wide = (await header.boundingBox())!.height;
    await expect.poll(pinTop).toBeCloseTo(wide, 1);
  });
});
