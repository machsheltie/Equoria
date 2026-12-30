/** Throwaway: Equoria-gjkrh pictures of a pressed button at work, and a real double press. Never landed. */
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

  const single: Record<string, string[]> = {};
  for (const press of ['single', 'double'] as const)
    for (const size of [
      { key: '1366', width: 1366, height: 900 },
      { key: '390', width: 390, height: 844 },
    ]) {
      for (const [card, heading, label] of cards) {
        const context = await browser.newContext({
          baseURL: 'http://localhost:3000',
          storageState,
          viewport: { width: size.width, height: size.height },
        });
        const page = await context.newPage();
        const addresses: string[] = [];
        let documents = 0;
        page.on('request', (request) => {
          if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents += 1;
        });
        page.on('framenavigated', (frame) => {
          if (frame === page.mainFrame())
            addresses.push(frame.url().replace('http://localhost:3000', '') + ' #' + documents);
        });
        let hold = false;
        let reads = 0;
        let letGo = () => {};
        const held = new Promise<void>((resolve) => {
          letGo = resolve;
        });
        await page.route('**/api/v1/auth/profile', async (route) => {
          reads += 1;
          if (hold) await held;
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
        await page.mouse.move(2, 2);
        await page.screenshot({ path: `${out}/${card}-before-${size.key}.png` });

        const readsBefore = reads;
        addresses.length = 0;
        hold = true;
        if (press === 'single') await button.click();
        else await button.dblclick();
        await expect(button).toHaveAttribute('aria-busy', 'true');
        await page.mouse.move(2, 2);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${out}/${card}-at-work-${size.key}.png` });
        const pressed = reads - readsBefore;
        expect(pressed).toBe(1);
        letGo();
        await page.waitForURL('**/onboarding');
        await page.waitForTimeout(1500);
        console.log(
          'SHOWS',
          press,
          card,
          size.key,
          'reads',
          pressed,
          'addresses',
          addresses.join(' | ')
        );
        expect(addresses.filter((address) => address.startsWith('/ '))).toHaveLength(1);
        if (press === 'single') single[card + size.key] = addresses;
        else expect(addresses).toEqual(single[card + size.key]);
        await context.close();
      }
    }
});
