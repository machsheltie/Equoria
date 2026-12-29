// Throwaway: pictures of the Guide and About Trainers words. Never merged.
import { test, expect, type Locator } from '@playwright/test';
import fs from 'fs';
import { createSeededPlayerSession } from './fixtures/seededPlayer';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const state = process.env.PICTURE_STATE ?? 'after';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

for (const screen of [
  { width: 1366, height: 768 },
  { width: 390, height: 844 },
]) {
  test(`pictures at ${screen.width}`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const player = await createSeededPlayerSession(browser);
    await player.context.close();
    const db = (await loadE2ePrisma()) as Db;

    // Step 11 is past the guided tour, so its card stays out of the pictures.
    const { settings } = await db.user.findUniqueOrThrow({ where: { id: player.userId } });
    await db.user.update({
      where: { id: player.userId },
      data: {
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
    const shot = (name: string) => `shots/${state}-${screen.width}-${name}.png`;

    // On screen, scrolled to the middle so the bottom menu hides nothing; then on its own.
    const take = async (target: Locator, name: string) => {
      await expect(target).toBeVisible({ timeout: 30000 });
      await settle();
      await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(800);
      await page.screenshot({ path: shot(`${name}-screen`) });
      // A tall window, so the menu fixed to the bottom does not cover the words.
      await page.setViewportSize({ width: screen.width, height: 2400 });
      await page.waitForTimeout(1200);
      await target.screenshot({ path: shot(`${name}-alone`) });
      await page.setViewportSize(screen);
    };

    await page.goto('/guide#staff-levels');
    await take(
      page.locator('#staff-levels p').filter({ hasText: "A rider's stars set the weekly price" }),
      '1-guide-staff-levels'
    );

    await page.goto('/trainers');
    await page.getByTestId('hire-tab').click();
    await take(page.locator('.returning-staff__notice'), '2-hire-notice');
    await take(page.locator('aside').filter({ hasText: 'About Trainers' }), '3-about-trainers');
  });
}
