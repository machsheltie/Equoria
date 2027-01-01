/**
 * Prize history — four-state E2E (Equoria-x6l44)
 *
 * Regression guard for the "swallow-fetch-error-as-false-empty" defect on the
 * Prize History page (sibling of the BankPage case, Equoria-4hra5). The page
 * drives BOTH the stat cards and the transaction list off a single
 * usePrizeHistory query. On a FAILED fetch it still passed `transactions ?? []`
 * to PrizeTransactionHistory — a presentational component with no error concept
 * — so the list rendered its "No transactions yet" empty (a lie on a failed
 * fetch) alongside fabricated "0" stat cards. Per FRONTEND_ASYNC_STATE_DOCTRINE
 * §1/§4 the four canonical states are LOADING → ERROR (visible + retry) → EMPTY
 * (only via success) → SUCCESS, and a query's failure must not falsify a
 * section.
 *
 * REAL backend, REAL DB, REAL auth via storageState (tests/e2e/global-setup.ts).
 * NO route interception, NO bypass headers, NO test.skip. The error condition is
 * induced by a genuinely-unreachable network (`context.setOffline(true)`): the
 * prize-history GET fails against a real offline transport, not a stubbed 500.
 * The failure is triggered by a real user action — changing the date-range
 * filter re-queries the boundary (new query key) while offline.
 *
 * Timing note (mirrors the Equoria-4hra5 caveat): the app's global QueryClient
 * (frontend/src/App.tsx `new QueryClient()`) uses the React Query default of 3
 * retries with exponential backoff, so the error state surfaces only AFTER the
 * offline query exhausts its retries (~7s). Assertions allow generous timeouts.
 *
 * Sentinel-positive: on the pre-fix tree the error case renders "No transactions
 * yet" (the false empty), so this spec FAILS RED before the fix and PASSES after.
 */
import { test as base, expect } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import {
  removeSeededPrizeResult,
  seedPrizeResult,
  type SeededPrizeResult,
} from './fixtures/prizeHistory';
import { seedOwnedHorses } from './fixtures/ownedHorses';

// Equoria-g3n8c / Equoria-0vhop (item 1): the filter this spec drives only
// renders when the player HAS prize history, and nothing in an E2E run creates
// any for the shared account. The spec therefore runs as its own player
// (tests/e2e/fixtures/seededPlayer.ts) whose onboarding starter horse is given
// one completed-show result (tests/e2e/fixtures/prizeHistory.ts). The
// assertions are unchanged.
const test = base.extend<
  object,
  { seededPlayer: SeededPlayerSession; seededPrize: SeededPrizeResult }
>({
  seededPlayer: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
  seededPrize: [
    async ({ seededPlayer }, use) => {
      const res = await seededPlayer.request.get('/api/v1/horses');
      expect(res.ok(), `GET /api/v1/horses for the seeded player returned ${res.status()}`).toBe(
        true
      );
      const body = (await res.json()) as { data?: Array<{ id: number }> } | Array<{ id: number }>;
      const horses = Array.isArray(body) ? body : (body.data ?? []);
      expect(horses.length, 'the seeded player must own its onboarding starter horse').toBe(1);
      const seeded = await seedPrizeResult(horses[0].id, seededPlayer.userId);
      await use(seeded);
      await removeSeededPrizeResult(seeded);
    },
    { scope: 'worker' },
  ],
  storageState: async ({ seededPlayer, seededPrize: _seededPrize }, use) => {
    // Depends on seededPrize so the result exists before the page opens.
    await use(seededPlayer.storageStatePath);
  },
});

test.describe('Prize history — four-state (Equoria-x6l44)', () => {
  test.beforeEach(() => {
    // Offline retry/backoff (~7s) + navigation headroom.
    test.setTimeout(60000);
  });

  test('a failed prize-history (re)fetch renders an error + retry, never a false empty', async ({
    page,
    context,
  }) => {
    // 1. Load /prizes ONLINE so the initial prize-history GET succeeds and the
    //    real PrizeTransactionHistory (with its date-range filter) is mounted.
    const firstLoadOk = page.waitForResponse(
      (resp) =>
        resp.url().includes('/prize-history') &&
        resp.request().method() === 'GET' &&
        resp.status() === 200,
      { timeout: 30000 }
    );
    await page.goto('/prizes', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /prize history/i, level: 1 })).toBeVisible({
      timeout: 20000,
    });
    await firstLoadOk;

    // The date-range filter is present on the successful load.
    const dateRange = page.getByTestId('filter-date-range');
    await expect(dateRange).toBeVisible({ timeout: 15000 });

    // 2. Go offline, then change the date-range filter. That re-queries the
    //    prize-history boundary under a new query key, which fails against the
    //    genuinely-unreachable network (no route interception involved).
    await context.setOffline(true);
    await dateRange.selectOption('30days');

    // 3. The page must render the ERROR state with a retry affordance — NOT the
    //    honest empty and NOT fabricated stat cards. ErrorCard carries
    //    role="alert".
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible({ timeout: 30000 });
    await expect(alert.getByRole('button', { name: /try again/i })).toBeVisible();

    // 4. The false empty must NOT be on the page during the error, and the raw
    //    stat cards must be gone (no fabricated zeros).
    await expect(page.getByText('No transactions yet')).toHaveCount(0);
    await expect(page.getByTestId('stat-total-prize-money')).toHaveCount(0);

    // 5. Restore the network and click Retry — refetch must re-run and the
    //    section must resolve to a success-derived state (rows OR honest empty),
    //    with the error cleared. This proves `refetch` is WIRED to the retry.
    const retryOk = page.waitForResponse(
      (resp) =>
        resp.url().includes('/prize-history') &&
        resp.request().method() === 'GET' &&
        resp.status() === 200,
      { timeout: 30000 }
    );
    await context.setOffline(false);
    await page.getByRole('button', { name: /try again/i }).click();
    await retryOk;

    // Error gone; a success state is shown (either real rows or the honest
    // empty — whichever the real ledger holds), and the stat cards return.
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId('prize-transaction-history')).toBeVisible({ timeout: 15000 });
  });

  test('a successful prize-history fetch renders a non-error state (rows or honest empty)', async ({
    page,
  }) => {
    // Positive control: the fix must not break the happy path. Online load →
    // real prize-history GET 200 → the section renders a success-derived state
    // (rows OR the honest empty) and NEVER an error, and the stat cards render.
    const historyOk = page.waitForResponse(
      (resp) =>
        resp.url().includes('/prize-history') &&
        resp.request().method() === 'GET' &&
        resp.status() === 200,
      { timeout: 20000 }
    );

    await page.goto('/prizes', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /prize history/i, level: 1 })).toBeVisible({
      timeout: 20000,
    });
    await historyOk;

    // No error surfaced on a successful fetch.
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 10000 });

    // The stat cards and the history region render on success.
    await expect(page.getByTestId('stat-total-prize-money')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('prize-transaction-history')).toBeVisible({ timeout: 15000 });
  });

  test('every result can be reached, and the filters reach the server (Equoria-qwq3t)', async ({
    page,
    seededPlayer,
  }) => {
    const res = await seededPlayer.request.get('/api/v1/horses');
    const body = (await res.json()) as {
      data?: Array<{ id: number; name: string }>;
    };
    const horse = body.data![0];
    const more: SeededPrizeResult[] = [];
    try {
      // With the worker's own result: 25, all first places worth 500.
      for (let i = 0; i < 24; i += 1) {
        more.push(await seedPrizeResult(horse.id, seededPlayer.userId));
      }

      await page.goto('/prizes', { waitUntil: 'domcontentloaded' });
      const rows = page.getByTestId('prize-transaction-row');
      await expect(page.getByTestId('page-info')).toHaveText('Page 1 of 2', { timeout: 20000 });
      await expect(rows).toHaveCount(20);
      await expect(page.getByTestId('stat-total-competitions')).toContainText('25');
      await expect(page.getByTestId('stat-total-prize-money')).toContainText('12,500 EQ');

      await page.getByTestId('next-page-btn').click();
      await expect(page.getByTestId('page-info')).toHaveText('Page 2 of 2');
      await expect(rows).toHaveCount(5);

      await page.getByTestId('sort-prize').click();
      await expect(page.getByTestId('page-info')).toHaveText('Page 1 of 2');
      await expect(rows).toHaveCount(20);

      await page.getByTestId('filter-horse').selectOption({ label: horse.name });
      await page.getByTestId('filter-discipline').selectOption({ label: 'Dressage' });
      await page.getByTestId('filter-date-range').selectOption('7days');
      await expect(page).toHaveURL(
        new RegExp(`dateRange=7days&horseId=${horse.id}&discipline=Dressage`)
      );
      await expect(page.getByTestId('total-transactions')).toHaveText('25');
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      for (const seeded of more) {
        await removeSeededPrizeResult(seeded);
      }
    }
  });

  test('each filter leaves out what does not match (Equoria-0y450)', async ({
    page,
    seededPlayer,
  }) => {
    const res = await seededPlayer.request.get('/api/v1/horses');
    const body = (await res.json()) as {
      data?: Array<{ id: number; name: string; breedId: number }>;
    };
    const horse = body.data![0];
    const [other] = await seedOwnedHorses(
      seededPlayer,
      [{ breedId: horse.breedId, name: `E2E Filter ${Date.now()}`, sex: 'mare', age: 5 }],
      { requireHorseListVisibility: false }
    );
    const more: SeededPrizeResult[] = [];
    try {
      // The worker's own result passes all three filters; each of these fails one.
      more.push(await seedPrizeResult(other.id, seededPlayer.userId));
      more.push(await seedPrizeResult(horse.id, seededPlayer.userId, { discipline: 'Reining' }));
      more.push(await seedPrizeResult(horse.id, seededPlayer.userId, { daysAgo: 20 }));

      await page.goto('/prizes', { waitUntil: 'domcontentloaded' });
      const count = page.getByTestId('total-transactions');
      const rows = page.getByTestId('prize-transaction-row');
      await expect(count).toHaveText('4', { timeout: 20000 });

      await page.getByTestId('filter-horse').selectOption({ label: horse.name });
      await expect(count).toHaveText('3');
      await expect(rows).toHaveCount(3);
      await page.getByTestId('filter-discipline').selectOption({ label: 'Dressage' });
      await expect(count).toHaveText('2');
      await expect(rows).toHaveCount(2);
      await page.getByTestId('filter-date-range').selectOption('7days');
      await expect(count).toHaveText('1');
      await expect(rows).toHaveCount(1);
    } finally {
      for (const seeded of more) {
        await removeSeededPrizeResult(seeded);
      }
    }
  });

  test('the shared drop-down paints its arrow (Equoria-nb0tr)', async ({ page }) => {
    await page.goto('/prizes', { waitUntil: 'domcontentloaded' });
    const dateRange = page.getByTestId('filter-date-range');
    await expect(dateRange).toBeVisible({ timeout: 20000 });
    // The browser drops an invalid background-image whole, leaving `none`.
    await expect(dateRange).toHaveCSS('background-image', /^url\(.*svg.*\)$/);
    await expect(dateRange).toHaveCSS('background-repeat', 'no-repeat');
    // 0.75rem in from the right, half way down.
    await expect(dateRange).toHaveCSS(
      'background-position',
      /^(right 12px|calc\(100% - 12px\)) (center|50%)$/
    );
  });
});
