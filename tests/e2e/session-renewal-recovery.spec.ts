import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const profile = '**/api/v1/auth/profile';
const staffMe = '**/api/v1/staff/me';

for (const width of [390, 1440]) {
  test.describe(`verification at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, storageState: { cookies: [], origins: [] } });

    test('answers two offline presses and opens the resend page on reconnect', async ({
      page,
      context,
    }) => {
      const name = `rider_${randomUUID().slice(0, 12).replace('-', '')}`;
      const signup = await page.request.post('/api/v1/auth/register', {
        data: {
          firstName: 'Mara',
          lastName: 'Rider',
          username: name,
          email: `${name}@example.com`,
          password: 'Password123!',
          confirmPassword: 'Password123!',
          dateOfBirth: '1990-01-01',
        },
      });
      expect(signup.status()).toBe(201);

      // Only the outage is injected. On reconnect the real profile recognizes
      // the same player, whose email has not been confirmed.
      await page.route(profile, (route) =>
        route.fulfill({ status: 503, json: { status: 'error' } })
      );
      await page.goto('/verify-email');
      const card = page.getByRole('alert');
      const retry = card.getByRole('button', { name: 'Try Again', exact: true });
      await expect(retry).toBeVisible();
      await expect(page.getByRole('button', { name: 'Go to Login' })).toHaveCount(0);

      const requests: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/v1/auth/profile')
          requests.push(request.url());
      });
      await context.setOffline(true);
      await expect(card.getByRole('heading', { name: "You're Offline" })).toBeVisible();
      await expect(retry).toBeInViewport({ ratio: 1 });
      await retry.focus();
      for (let press = 0; press < 2; press += 1) {
        await retry.click();
        await expect(card.getByRole('button', { name: 'Trying Again...' })).toBeVisible();
        await expect(
          card.getByText(/^Still offline\. Check your Wi-Fi or mobile data\./)
        ).toBeVisible();
        await expect(retry).toBeFocused();
      }
      expect(requests).toEqual([]);

      await page.unroute(profile);
      await context.setOffline(false);
      await expect(page.getByRole('button', { name: 'Resend Verification Email' })).toBeVisible();
      await expect(page).toHaveURL(/\/verify-email$/);
    });
  });
}

test('the steward address matches an unknown address during an outage and for a player', async ({
  page,
}) => {
  const notFound = page.getByTestId('not-found-page');
  await page.goto('/unknown-renewal-test-address');
  await expect(notFound).toBeVisible();
  const unknown = await notFound.innerHTML();

  await page.route(profile, (route) => route.fulfill({ status: 503, json: { status: 'error' } }));
  const unavailable = page.waitForResponse(profile);
  await page.goto('/steward');
  expect((await unavailable).status()).toBe(503);
  await expect(notFound).toBeVisible();
  expect(await notFound.innerHTML()).toBe(unknown);
  await expect(page).toHaveURL(/\/steward$/);

  await page.unroute(profile);
  const refused = page.waitForResponse(staffMe);
  await page.reload();
  expect((await refused).status()).toBe(404);
  await expect(notFound).toBeVisible();
  expect(await notFound.innerHTML()).toBe(unknown);
  await expect(page).toHaveURL(/\/steward$/);
});
