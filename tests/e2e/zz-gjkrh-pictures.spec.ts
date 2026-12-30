/** Throwaway: Equoria-gjkrh pictures of a card whose button could not read the profile. Never landed. */
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { createSeededPlayerSession } from './fixtures/seededPlayer';

const out = 'gjkrh-out';

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 400_000 });

test('pictures', async ({ browser }) => {
  fs.mkdirSync(out, { recursive: true });
  const seeded = await createSeededPlayerSession(browser, { username: 'MapleHollow' });
  const storageState = await seeded.context.storageState();
  await seeded.context.close();

  const cards = [
    ['email-verified', 'Email Verified!', 'Enter the Realm'],
    ['already-verified', 'Already Verified', 'Continue to Home'],
    ['verification-failed', 'Verification Failed', 'Continue to Home'],
  ] as const;
  const failures = [
    ['server-busy', 'Something went wrong on our end. Try again in a moment.'],
    ['offline', "Can't reach the stable. Check your connection and try again."],
  ] as const;

  for (const size of [
    { key: '1366', width: 1366, height: 900 },
    { key: '390', width: 390, height: 844 },
  ]) {
    for (const [card, heading, label] of cards) {
      for (const [failure, words] of failures) {
        const context = await browser.newContext({
          baseURL: 'http://localhost:3000',
          storageState,
          viewport: { width: size.width, height: size.height },
        });
        const page = await context.newPage();
        let busy = false;
        await page.route('**/api/v1/auth/profile', async (route) => {
          if (busy) {
            await route.fulfill({ status: 503, json: { status: 'error', message: 'busy' } });
            return;
          }
          const answer = await route.fetch();
          const body = await answer.json();
          Object.assign(body.data.user, { completedOnboarding: false, onboardingStep: 0 });
          await route.fulfill({ response: answer, json: body });
        });
        if (card !== 'verification-failed') {
          await page.route('**/api/v1/auth/verify-email*', (route) =>
            card === 'email-verified'
              ? route.fulfill({
                  status: 200,
                  json: {
                    success: true,
                    data: {
                      verified: true,
                      user: { id: 'x', email: 'maple.hollow@example.com', username: 'MapleHollow' },
                    },
                  },
                })
              : route.fulfill({
                  status: 400,
                  json: { success: false, message: 'Verification token has already been used' },
                })
          );
        }
        await page.goto(`/verify-email?token=${'0'.repeat(64)}`, { waitUntil: 'load' });
        await page.getByRole('heading', { name: heading }).waitFor({ timeout: 60_000 });
        const button = page.getByRole('button', { name: label });
        await button.waitFor();
        await page.waitForTimeout(1500);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        if (failure === 'offline') await context.setOffline(true);
        else busy = true;
        await button.click();
        await expect(page.getByRole('alert')).toHaveText(words);
        await expect(button).toBeEnabled();
        expect(new URL(page.url()).pathname).toBe('/verify-email');
        await page.mouse.move(2, 2);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.waitForTimeout(600);
        const wide = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        console.log('SHOWS', card, failure, size.key, 'overflow', wide);
        await page.screenshot({ path: `${out}/${card}-${failure}-${size.key}.png` });
        await context.close();
      }
    }
  }
});
