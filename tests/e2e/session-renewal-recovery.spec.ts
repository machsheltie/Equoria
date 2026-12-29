import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const profile = '**/api/v1/auth/profile';
const staffMe = '**/api/v1/staff/me';

async function observeCommittedQueryErrors(page: Page) {
  await page.addInitScript(() => {
    type QueryClient = {
      getQueryState(
        key: string[]
      ): { status: string; fetchStatus: string; error: { statusCode?: number } | null } | undefined;
    };
    type Fiber = {
      child: Fiber | null;
      sibling: Fiber | null;
      memoizedProps?: { client?: QueryClient };
    };

    function findQueryClient(fiber: Fiber | null): QueryClient | undefined {
      if (!fiber) return;
      const client = fiber.memoizedProps?.client;
      if (typeof client?.getQueryState === 'function') return client;
      return findQueryClient(fiber.child) ?? findQueryClient(fiber.sibling);
    }

    // NotFoundPage looks identical while either request is pending. Sample
    // the actual query cache on React commits, after responses reach the app.
    Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
      value: {
        supportsFiber: true,
        renderers: new Map<number, unknown>(),
        inject(renderer: unknown) {
          const id = this.renderers.size + 1;
          this.renderers.set(id, renderer);
          return id;
        },
        onCommitFiberRoot(_id: number, root: { current: Fiber }) {
          const client = findQueryClient(root.current);
          if (!client) return;
          const queries = [['profile'], ['staff', 'me']];
          for (const key of queries) {
            const state = client.getQueryState(key);
            if (
              state?.status === 'error' &&
              state.fetchStatus === 'idle' &&
              state.error?.statusCode !== undefined
            ) {
              document.documentElement.setAttribute(
                `data-${key.join('-')}-error`,
                String(state.error.statusCode)
              );
            }
          }
        },
      },
    });
  });
}

async function registerUnverifiedPlayer(page: Page) {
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
}

for (const width of [390, 1440]) {
  test.describe(`verification at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, storageState: { cookies: [], origins: [] } });

    test('answers two offline presses and opens the resend page on reconnect', async ({
      page,
      context,
    }) => {
      await registerUnverifiedPlayer(page);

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

test.describe('verification on offline startup', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('shows the offline card when the connection was lost before the app starts', async ({
    page,
  }) => {
    await registerUnverifiedPlayer(page);
    await page.addInitScript(() => {
      // Let the document and scripts arrive, with the offline signal already sent.
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    let profileRequests = 0;
    await page.route(profile, (route) => {
      profileRequests += 1;
      return route.abort('internetdisconnected');
    });
    await page.goto('/verify-email');

    const card = page.getByRole('alert');
    await expect(card.getByRole('heading', { name: "You're Offline" })).toBeVisible();
    expect(profileRequests).toBe(1);
    await card.getByRole('button', { name: 'Try Again', exact: true }).click();
    await expect(card.getByRole('button', { name: 'Trying Again...' })).toBeVisible();
    await expect(
      card.getByText(/^Still offline\. Check your Wi-Fi or mobile data\./)
    ).toBeVisible();
    expect(profileRequests).toBe(1);

    await page.unroute(profile);
    await page.evaluate(() => {
      Reflect.deleteProperty(navigator, 'onLine');
      window.dispatchEvent(new Event('online'));
    });
    await expect(page.getByRole('button', { name: 'Resend Verification Email' })).toBeVisible();
    await expect(page).toHaveURL(/\/verify-email$/);
  });
});

test('the steward address matches an unknown address during an outage and for a player', async ({
  page,
}) => {
  await observeCommittedQueryErrors(page);
  const notFound = page.getByTestId('not-found-page');
  // This page looks the same before its own profile read is answered. Left
  // unanswered, that 200 would arrive below and pass for the steward page's.
  const signedIn = page.waitForResponse(profile);
  await page.goto('/unknown-renewal-test-address');
  await signedIn;
  await expect(notFound).toBeVisible();
  const unknown = await notFound.innerHTML();

  await page.route(profile, (route) => route.fulfill({ status: 503, json: { status: 'error' } }));
  const unavailable = page.waitForResponse(profile);
  await page.goto('/steward');
  expect((await unavailable).status()).toBe(503);
  await expect(page.locator('html')).toHaveAttribute('data-profile-error', '503');
  await expect(notFound).toBeVisible();
  expect(await notFound.innerHTML()).toBe(unknown);
  await expect(page).toHaveURL(/\/steward$/);

  await page.unroute(profile);
  const refused = page.waitForResponse(staffMe);
  await page.reload();
  expect((await refused).status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('data-staff-me-error', '404');
  await expect(notFound).toBeVisible();
  expect(await notFound.innerHTML()).toBe(unknown);
  await expect(page).toHaveURL(/\/steward$/);
});
