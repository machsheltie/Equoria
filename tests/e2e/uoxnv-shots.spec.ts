/** Throwaway: Equoria-uoxnv pictures of sign-up step 3. Never landed. */
import { test, expect } from '@playwright/test';
import { confirmEmailInBrowser } from './helpers/emailConfirmation';

const sizes = [
  { key: 'wide', width: 1366, height: 900 },
  { key: 'phone', width: 390, height: 844 },
];

test.use({ storageState: { cookies: [], origins: [] } });

for (const size of sizes) {
  test(`ready step ${size.key}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: size.width, height: size.height });
    const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const password = 'Password123!';
    const email = `e2e_shot_${stamp}@example.com`;

    await page.goto('/register', { waitUntil: 'domcontentloaded' });
    await page.fill('input[name="firstName"]', 'Picture');
    await page.fill('input[name="lastName"]', 'Tester');
    await page.fill('input[name="username"]', `e2e_shot_${stamp}`);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="dateOfBirth"]', '1990-01-01');
    await page.fill('input[name="password"]', password);
    await page.fill('input[name="confirmPassword"]', password);
    await page.click('button[type="submit"]');
    await confirmEmailInBrowser(page, email);
    await page.waitForURL(/\/onboarding$/, { timeout: 30000 });

    const next = page.locator('[data-testid="onboarding-next"]');
    await next.click();
    const selector = page.locator('[data-testid="breed-selector"]');
    await selector.waitFor({ timeout: 20000 });
    await selector.locator('[role="radio"][data-breed-option]').first().click();
    await selector.getByRole('button', { name: /Mare/i }).click();
    await page.locator('[data-testid="horse-name-input"]').fill('Stardust');
    await expect(next).toBeEnabled();
    await next.click();
    await expect(page.locator('h1')).toContainText("You're Ready!", { timeout: 10000 });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(1000);

    const data = (await page.screenshot({ type: 'jpeg', quality: 80, fullPage: true })).toString(
      'base64'
    );
    for (let at = 0, part = 0; at < data.length; at += 8000, part += 1)
      console.log(`SHOT ${size.key} ${part} ${data.slice(at, at + 8000)} END`);
  });
}
