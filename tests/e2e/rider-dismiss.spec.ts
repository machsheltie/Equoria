/**
 * Rider Dismiss — real end-to-end MUTATION (Equoria-oey96.27 — FR-RIDER-4)
 *
 * WHAT THE RTL TWIN ALREADY COVERS (do NOT re-do here):
 *   frontend/src/components/rider/__tests__/RiderDismissControl.test.tsx
 *   — the pure GameDialog INTERACTION contract: confirm fires onDismiss(id),
 *     cancel does NOT, and the trigger is disabled while isDismissing. That runs
 *     against a STUB onDismiss prop with NO network. It proves the client-side
 *     branch logic, nothing about the real backend.
 *
 * WHAT THIS SPEC ADDS (the real end-to-end mutation the RTL twin defers):
 *     dashboard renders a real hired+assigned rider
 *       -> click the "Dismiss Rider" trigger
 *       -> confirm "Dismiss Rider" in the real GameDialog
 *       -> assert the REAL DELETE /api/v1/riders/:id/dismiss fires (2xx)
 *       -> assert the rider row is GONE from the active roster after the real
 *          GET /api/v1/riders/user/:id refetch (getUserRiders filters retired:false)
 *       -> assert the rider's active assignment was DEACTIVATED by the dismiss
 *       -> assert the same rider is available in the shared pool again.
 *
 * VERIFIED ENDPOINTS (quoted from frontend/src/lib/api/riders.ts + backend
 * modules/riders/routes/riderRoutes.mjs + controllers/riderController.mjs):
 *   DELETE /api/v1/riders/:id/dismiss        (ridersApi.dismissRider → dismissRider)
 *   refetch GET /api/v1/riders/user/:id      (useUserRiders → invalidate riderKeys.all)
 *   refetch GET /api/v1/riders/assignments   (useRiderAssignments → invalidate riderKeys.all)
 *
 * PRECONDITION STRATEGY: seed a reserved pool rider, then hire and assign it
 * through the REAL app API via the storageState-authed request
 * context and real CSRF round-trips (csrfMutate, NODE_ENV=beta):
 * Q-DESK-873 B moved hires from private offers to the shared rider pool.
 *     1. GET /api/v1/riders/free-agents
 *     2. POST /api/v1/riders/free-agents/hire { riderId }  → hired rider id
 *     3. GET  /api/v1/horses                                     → starter horse
 *     4. POST /api/v1/riders/assignments { riderId, horseId }    → active assignment id
 *   Then the UI test dismisses the rider.
 *
 * CONSTITUTION COMPLIANCE (CLAUDE.md §2/§3):
 *   - Real credentials (storageState), real backend, real DB, real CSRF.
 *   - No bypass headers, no test.skip / conditional skip on this beta path.
 *   - The mutation under test is the real DELETE, asserted via waitForResponse.
 */

import { test as base, expect, type APIRequestContext } from '@playwright/test';
import {
  createAuthedSession,
  csrfMutate,
  hirePoolRider,
  makeE2ePoolRider,
  removeE2ePoolRider,
  type AuthedSession,
} from './helpers/api';
import { readTestCredentials } from './helpers/credentials';

// Pull the data array out of the API envelope ({ success, data } or bare array).
function unwrap<T = unknown>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

async function getJson(request: APIRequestContext, url: string): Promise<unknown> {
  const res = await request.get(url);
  expect(res.ok(), `GET ${url} expected 2xx, got ${res.status()} — ${await res.text()}`).toBe(true);
  return res.json();
}

/** The onboarded starter horse id for the storageState user. */
async function getStarterHorseId(request: APIRequestContext): Promise<number> {
  const horses = unwrap<Array<{ id: number; name: string }>>(
    await getJson(request, '/api/v1/horses')
  );
  expect(
    Array.isArray(horses) && horses.length > 0,
    'Expected the storageState user to own at least one horse (the onboarding starter horse). ' +
      'Did tests/e2e/global-setup.ts complete onboarding?'
  ).toBe(true);
  // The starter horse global-setup recorded, not horses[0]: other specs give
  // this player more horses, and the first listed was a newborn foal. A horse
  // is ridden from age 3 (owner ruling, Equoria-y2ksc), so assigning a rider to
  // that foal is refused horseTooYoung. The starter horse is 3.
  const starterHorseId = readTestCredentials().testHorseId;
  expect(starterHorseId, 'global-setup must record E2E_TEST_HORSE_ID').toBeTruthy();
  expect(
    horses.some((h) => h.id === starterHorseId),
    `the storageState user must own the starter horse ${starterHorseId}`
  ).toBe(true);
  return starterHorseId as number;
}

/**
 * Hire one rider + assign to the starter horse via the real API.
 * Returns the hired rider id and the created active assignment id.
 */
async function hireAndAssignRider(
  session: AuthedSession,
  horseId: number,
  fixtureId: number
): Promise<{ riderId: number; assignmentId: number }> {
  const { id: riderId } = await hirePoolRider(
    session.request,
    (path, body) => csrfMutate(session, 'POST', path, body),
    fixtureId
  );

  const assignRes = await csrfMutate(session, 'POST', '/api/v1/riders/assignments', {
    riderId,
    horseId,
  });
  expect(
    assignRes.ok(),
    `POST /api/v1/riders/assignments expected 2xx, got ${assignRes.status()} — ${await assignRes.text()}`
  ).toBe(true);
  const assignment = unwrap<{ id: number }>(await assignRes.json());
  expect(typeof assignment?.id, 'assign response must include the new assignment id').toBe(
    'number'
  );

  return { riderId: riderId as number, assignmentId: assignment.id };
}

const test = base.extend<{ assignedRider: { riderId: number; assignmentId: number } }>({
  assignedRider: async ({ browser }, use) => {
    const session = await createAuthedSession(browser);
    let fixture: { riderId: number; userId: string } | undefined;
    try {
      let assignedRider;
      try {
        const { user } = unwrap<{ user?: { id?: string } }>(
          await getJson(session.request, '/api/v1/auth/profile')
        );
        expect(typeof user?.id, 'auth/profile must return data.user.id').toBe('string');
        const horseId = await getStarterHorseId(session.request);
        // The shared hire helper skips reserved fixtures unless given the exact rider ID.
        const riderId = await makeE2ePoolRider('Dismiss');
        fixture = { riderId, userId: user!.id! };
        assignedRider = await hireAndAssignRider(session, horseId, riderId);
      } finally {
        await session.context.close();
      }
      await use(assignedRider);
    } finally {
      if (fixture) await removeE2ePoolRider(fixture.riderId, fixture.userId);
    }
  },
});

test.describe('Rider Dismiss — real mutation (Equoria-oey96.27, FR-RIDER-4)', () => {
  test.beforeEach(() => {
    // Hire + assign + page load + real CSRF round-trips need headroom on a
    // possibly-contended local stack.
    test.setTimeout(90_000);
  });

  test('confirming dismiss on MyRidersDashboard fires the real DELETE, removes the rider, and deactivates its assignment', async ({
    page,
    browser,
    assignedRider,
  }) => {
    const { riderId, assignmentId } = assignedRider;

    // ── Open the live Riders dashboard (Manage is the default tab) ──
    await page.goto('/riders', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Rider Hall').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-testid="my-riders-dashboard"]')).toBeVisible({
      timeout: 20_000,
    });

    // The freshly-hired rider card must be present before we act on it.
    const card = page.locator(`[data-testid="rider-card-${riderId}"]`);
    await expect(card).toBeVisible({ timeout: 20_000 });

    // ── Drive the real dismiss flow on the dashboard ──
    await card.locator(`[data-testid="dismiss-button-${riderId}"]`).click();

    const dialog = page.locator(`[data-testid="dismiss-rider-confirm-${riderId}"]`);
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    // Network-first: arm the real DELETE + the roster refetch GET BEFORE confirming.
    const deleteResp = page.waitForResponse(
      (resp) =>
        resp.url().includes(`/api/v1/riders/${riderId}/dismiss`) &&
        resp.request().method() === 'DELETE',
      { timeout: 20_000 }
    );
    const refetchResp = page.waitForResponse(
      (resp) => /\/api\/v1\/riders\/user\//.test(resp.url()) && resp.request().method() === 'GET',
      { timeout: 20_000 }
    );

    await dialog.getByRole('button', { name: /dismiss rider/i }).click();

    // Real DELETE fired and succeeded.
    const del = await deleteResp;
    expect(del.status(), 'DELETE rider dismiss must return 2xx').toBeGreaterThanOrEqual(200);
    expect(del.status()).toBeLessThan(300);

    // Roster refetch ran (cache invalidation → useUserRiders re-queries).
    await refetchResp;

    // ── Assert the rider is GONE from the active roster after refetch ──
    // getUserRiders filters retired:false, so the dismissed rider drops out.
    await expect(card).toHaveCount(0, { timeout: 20_000 });

    // ── Assert the active assignment was deactivated by the dismiss ──
    const verify = await createAuthedSession(browser);
    try {
      const assignments = unwrap<Array<{ id: number; riderId: number; isActive: boolean }>>(
        await getJson(verify.request, '/api/v1/riders/assignments')
      );
      const pool = unwrap<{ riders: Array<{ id: number }> }>(
        await getJson(verify.request, '/api/v1/riders/free-agents?level=rookie&limit=100')
      );
      expect(pool.riders.map((rider) => rider.id)).toContain(riderId);
      // getAssignments returns only isActive:true rows — the dismissed rider's
      // assignment must no longer appear there.
      expect(
        assignments.some((a) => a.id === assignmentId),
        'The dismissed rider’s previously-active assignment must be deactivated (absent from the active assignments list)'
      ).toBe(false);
      expect(
        assignments.some((a) => a.riderId === riderId),
        'No active assignment should remain for a dismissed rider'
      ).toBe(false);
    } finally {
      await verify.context.close();
    }
  });
});
