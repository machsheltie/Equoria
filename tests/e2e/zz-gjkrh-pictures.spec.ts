/** Throwaway: Equoria-gjkrh pictures of a link that failed. Never landed. */
import { test, expect, type Browser } from '@playwright/test';
import fs from 'fs';
import { createSeededPlayerSession } from './fixtures/seededPlayer';

const label = process.env.SHOT_LABEL ?? 'after';
const out = 'gjkrh-out';
const empty = { cookies: [], origins: [] };

test.use({ storageState: empty });
test.describe.configure({ timeout: 240_000 });

async function unconfirmedState(browser: Browser) {
  const context = await browser.newContext({
    baseURL: 'http://localhost:3000',
    storageState: empty,
  });
  const answer = await context.request.post('/api/v1/auth/register', {
    data: {
      firstName: 'Willow',
      lastName: 'Brook',
      username: 'WillowBrook',
      email: 'willow.brook@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      dateOfBirth: '1990-01-01',
    },
  });
  expect(answer.status()).toBe(201);
  const state = await context.storageState();
  await context.close();
  return state;
}

test('pictures', async ({ browser }) => {
  fs.mkdirSync(out, { recursive: true });
  const confirmed = await createSeededPlayerSession(browser, { username: 'MapleHollow' });
  const confirmedState = await confirmed.context.storageState();
  await confirmed.context.close();

  const visitors = [
    ['confirmed-player', confirmedState],
    ['unconfirmed-player', await unconfirmedState(browser)],
    ['signed-out', empty],
  ] as const;

  for (const size of [
    { key: '1366', width: 1366, height: 900 },
    { key: '390', width: 390, height: 844 },
  ]) {
    for (const [who, storageState] of visitors) {
      const context = await browser.newContext({
        baseURL: 'http://localhost:3000',
        storageState,
        viewport: { width: size.width, height: size.height },
      });
      const page = await context.newPage();
      await page.goto(`/verify-email?token=${'0'.repeat(64)}`, { waitUntil: 'load' });
      await page
        .getByRole('heading', { name: /Verification Failed|Already Verified/ })
        .waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(1500);
      console.log(
        'SHOWS',
        label,
        who,
        size.key,
        JSON.stringify(await page.getByRole('heading').allInnerTexts()),
        JSON.stringify(await page.getByRole('button').allInnerTexts())
      );
      await page.screenshot({ path: `${out}/${label}-${who}-${size.key}.png` });
      await context.close();
    }
  }
});
