// Throwaway: pictures and drawn contrast of switched-off gold buttons. Never merged.
import { test, expect, type Locator, type Page, type BrowserContext } from '@playwright/test';
import fs from 'fs';
import { createSeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const state = process.env.PICTURE_STATE ?? 'after';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/**
 * The words' contrast as drawn: the button with its words, then the same button
 * with its words see-through, pixel against pixel. The figure is the one the
 * solid middle of the letters reaches (the 90th percentile of the changed
 * pixels, so that softened letter edges do not count against the words).
 */
async function drawnContrast(page: Page, context: BrowserContext, button: Locator) {
  await button.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
  const look = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      color: style.color,
      opacity: style.opacity,
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      boxShadow: style.boxShadow,
      width: Math.round(box.width * 10) / 10,
      height: Math.round(box.height * 10) / 10,
      disabled: (el as HTMLButtonElement).disabled,
    };
  });
  const withWords = (await button.screenshot()).toString('base64');
  const hide = await page.addStyleTag({
    content:
      '[data-ip1jf], [data-ip1jf] * { color: transparent !important; text-shadow: none !important; transition: none !important; }',
  });
  await button.evaluate((el) => el.setAttribute('data-ip1jf', ''));
  await page.waitForTimeout(600);
  const without = (await button.screenshot()).toString('base64');
  await button.evaluate((el) => el.removeAttribute('data-ip1jf'));
  await hide.evaluate((el) => (el as Element).remove());

  const sheet = await context.newPage();
  const measured = await sheet.evaluate(
    async ([a, b]) => {
      const pixels = async (data: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const paint = canvas.getContext('2d')!;
        paint.drawImage(image, 0, 0);
        return paint.getImageData(0, 0, image.width, image.height).data;
      };
      const [words, plain] = [await pixels(a), await pixels(b)];
      const luminance = (d: Uint8ClampedArray, i: number) => {
        const [r, g, bl] = [0, 1, 2].map((c) => {
          const part = d[i + c] / 255;
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const ratios: number[] = [];
      for (let i = 0; i < words.length; i += 4) {
        const moved = [0, 1, 2].reduce((sum, c) => sum + Math.abs(words[i + c] - plain[i + c]), 0);
        if (moved < 12) continue;
        const [light, dark] = [luminance(words, i), luminance(plain, i)].sort((x, y) => y - x);
        ratios.push((light + 0.05) / (dark + 0.05));
      }
      ratios.sort((x, y) => x - y);
      const at = (share: number) =>
        Math.round((ratios[Math.floor((ratios.length - 1) * share)] ?? 0) * 100) / 100;
      return { letterPixels: ratios.length, contrast90: at(0.9), contrastBest: at(1) };
    },
    [withWords, without]
  );
  await sheet.close();
  return { ...look, ...measured };
}

for (const screen of [
  { width: 1366, height: 768 },
  { width: 390, height: 844 },
]) {
  test(`pictures at ${screen.width}`, async ({ page, browser, context }) => {
    test.setTimeout(300_000);
    const player = await createSeededPlayerSession(browser);
    await player.context.close();
    const db = (await loadE2ePrisma()) as Db;

    // Step 11 is past the guided tour, so its card stays out of the pictures.
    // No money, so the Horse Trader's button is switched off.
    const { settings } = await db.user.findUniqueOrThrow({ where: { id: player.userId } });
    await db.user.update({
      where: { id: player.userId },
      data: {
        money: 0,
        settings: {
          ...(settings ?? {}),
          completedOnboarding: true,
          onboardingStep: 11,
          welcomeSeen: true,
        },
      },
    });

    await page.setViewportSize(screen);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/login');
    await page.locator('#email').fill(player.email);
    await page.locator('#password').fill('Password123!');
    await page.getByRole('button', { name: 'Enter', exact: true }).click();
    await expect(page).not.toHaveURL(/login/, { timeout: 30000 });

    fs.mkdirSync('shots', { recursive: true });
    const settle = async () => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(2500);
    };
    const measure = async (name: string, button: Locator) => {
      await expect(button).toBeDisabled({ timeout: 30000 });
      const line = JSON.stringify({
        state,
        screen: screen.width,
        name,
        ...(await drawnContrast(page, context, button)),
      });
      console.log('MEASURE', line);
      fs.appendFileSync(`shots/${state}-measures.jsonl`, `${line}\n`);
    };
    const shot = (name: string) => `shots/${state}-${screen.width}-${name}.png`;

    // 1. The horse page's action row: a new horse has no feed chosen.
    await page.goto(`/horses/${player.starterHorseId}`);
    const bar = page.getByTestId('horse-action-bar');
    await expect(bar).toBeVisible({ timeout: 30000 });
    await settle();
    await page.screenshot({ path: shot('horse-screen') });
    await bar.screenshot({ path: shot('horse-action-row') });
    await measure('horse page Feed', page.getByTestId('action-feed'));

    // 1b. The horse page's own gold button: List for Sale with no price written.
    await page.getByTestId('action-list-for-sale').click();
    const confirm = page.locator('.horse-page-button--primary', { hasText: 'Confirm' });
    await expect(confirm).toBeVisible({ timeout: 30000 });
    await settle();
    await page.screenshot({ path: shot('list-for-sale-screen') });
    await confirm.locator('..').screenshot({ path: shot('list-for-sale-buttons') });
    await measure('List for Sale Confirm', confirm);
    await page.getByLabel(/price/i).fill('500');
    await settle();
    await confirm.locator('..').screenshot({ path: shot('list-for-sale-buttons-ready') });

    // 2. A shop: the Horse Trader with no money.
    await page.goto('/marketplace/horse-trader');
    const buy = page.getByTestId('buy-horse-button');
    await expect(buy).toBeVisible({ timeout: 30000 });
    await settle();
    await buy.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot('horse-trader-screen') });
    await measure('Horse Trader Buy Horse', buy);

    // 3. A form: a new thread with nothing written yet, beside Cancel.
    await page.goto('/message-board');
    await page.getByTestId('new-post-button').click();
    const post = page.getByTestId('submit-new-thread');
    await expect(post).toBeVisible({ timeout: 30000 });
    await settle();
    await page.screenshot({ path: shot('new-thread-screen') });
    await post.locator('..').screenshot({ path: shot('new-thread-buttons') });
    await measure('new thread Post Thread', post);
    if (state === 'after') {
      for (const [name, css] of Object.entries({
        surface: 'background: var(--bg-surface) !important',
        noEdge: 'box-shadow: none !important',
        deep: 'background: var(--bg-deep-space) !important',
      })) {
        const tag = await page.addStyleTag({
          content: `[data-testid=submit-new-thread] { ${css} }`,
        });
        await page.waitForTimeout(600);
        await post.locator('..').screenshot({ path: shot(`option-${name}`) });
        await tag.evaluate((el) => (el as Element).remove());
      }
    }
  });
}
