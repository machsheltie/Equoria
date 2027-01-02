/**
 * Players and presses for the specs on the keyboard's place (Equoria-r4j5y).
 *
 * The server and its answers are real. `lineTo` only keeps a request waiting, or
 * loses it or its answer on the way.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './seededPlayer';

export const test = base.extend<{
  player: SeededPlayerSession;
  otherPlayer: SeededPlayerSession;
  thirdPlayer: SeededPlayerSession;
}>({
  player: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  // A fixture, so its context is closed when the test fails too.
  otherPlayer: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  thirdPlayer: async ({ browser }, use) => {
    const player = await createSeededPlayerSession(browser);
    await use(player);
    await player.context.close();
  },
  storageState: async ({ player }, use) => use(player.storageStatePath),
});

/** The way to one address: open, holding its requests back, or losing them. */
export async function lineTo(page: Page, path: string | RegExp, method: string | string[]) {
  let released: Promise<void> | undefined;
  const line = {
    /** Requests sent to the address so far. */
    sent: 0,
    lost: false,
    /** The server gets the request and keeps it; only the answer is lost. */
    answerLost: false,
    release: () => {},
    hold: () => {
      released = new Promise<void>((resolve) => (line.release = resolve));
    },
  };
  await page.route(
    (url) => (typeof path === 'string' ? url.pathname === path : path.test(url.pathname)),
    async (route) => {
      if (![method].flat().includes(route.request().method())) return route.fallback();
      line.sent += 1;
      await released;
      if (line.lost) return route.abort();
      if (line.answerLost) {
        await route.fetch();
        return route.abort();
      }
      return route.continue();
    }
  );
  return line;
}

/** Press the button by keyboard, then try to press it again while it is busy. */
export async function pressAndInsist(page: Page, button: Locator) {
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect.soft(button, 'focus while busy').toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await button.dispatchEvent('click');
}

export async function pressByKeyboard(page: Page, control: Locator) {
  await control.focus();
  await page.keyboard.press('Enter');
}

/** The page has drawn twice, so whatever was to move the focus has done it. */
export async function drawn(page: Page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
}
