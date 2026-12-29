import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
} from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import { readTestCredentials } from './credentials';
import { assertSharedSessionHealthy } from './sessionKeepAlive';
import { loadE2ePrisma } from './e2eTestStack.mjs';
import { safeAnswer } from './safeAnswer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const storageStatePath = path.resolve(__dirname, '..', '..', '..', 'storageState.json');

export type AuthedSession = {
  context: BrowserContext;
  request: APIRequestContext;
  csrfToken: string;
};

// Probe the restored storageState session and, if its short-lived access-token
// cookie has expired, sign in again through the real production login route so
// the context's cookie jar carries a live accessToken. Called before the CSRF
// token is fetched so the token is bound to the authenticated identity.
async function ensureLiveSession(request: APIRequestContext): Promise<void> {
  const probe = await request.get('/api/v1/auth/profile');
  if (probe.ok()) {
    return;
  }
  expect(
    probe.status(),
    `GET /api/v1/auth/profile returned ${probe.status()} for the global-setup storageState — ` +
      `expected 200 (live session) or 401 (expired access token), got ${await probe.text()}`
  ).toBe(401);

  const { email, password } = readTestCredentials();
  const login = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(
    await safeAnswer(login),
    'POST /api/v1/auth/login while renewing the expired global-setup session'
  ).toEqual({ status: 200 });

  const recheck = await request.get('/api/v1/auth/profile');
  expect(
    recheck.ok(),
    `GET /api/v1/auth/profile still returned ${recheck.status()} after a successful ` +
      `re-login — the login response did not set a usable accessToken cookie: ${await recheck.text()}`
  ).toBe(true);
}

// Spawn a fresh BrowserContext loaded with the global-setup storageState
// (logged-in + onboarded user) so its APIRequestContext carries auth cookies.
// The bare worker-scope `request` fixture does NOT load project storageState,
// which is why setup POSTs from `test.beforeAll(async ({ request }) => ...)`
// receive 401 'Access token is required'. Use this helper instead.
//
// Caller MUST `await session.context.close()` in afterAll to free the context.
export async function createAuthedSession(browser: Browser): Promise<AuthedSession> {
  // Fail for the REAL reason if the keep-alive is not renewing the shared
  // session: a stale storageState would otherwise surface as a generic 401 or,
  // worse, as a logged-out page. global-teardown.ts applies the same check to
  // the whole run for the specs that only use the plain page fixture.
  assertSharedSessionHealthy(storageStatePath);

  const context = await browser.newContext({ storageState: storageStatePath });
  const request = context.request;

  // Equoria-oye1a: the storageState accessToken cookie has a 15-minute maxAge
  // (ACCESS_TOKEN_TTL_MS, backend/utils/cookieConfig.mjs). global-setup writes
  // storageState ONCE, and the full E2E suite runs for ~22 minutes, so every
  // spec that builds an API context from that file more than 15 minutes into
  // the run received 401 'Access token is required' on its very first call
  // (CI run 34831357540: rider-dismiss, rider-trainer-unassign x2,
  // training-flow — all at T+17m or later; lethal-white-warning, the last
  // passing consumer, ran at T+12m).
  //
  // The browser `page` fixture self-heals because the frontend's 401
  // interceptor silently refreshes; a raw APIRequestContext has no such
  // interceptor. So re-establish the session HERE, through the real
  // production login route, with the real global-setup credentials. No bypass
  // header, no route interception, no mock — the same POST the login form
  // makes. Fail loud if it does not produce an authenticated context.
  await ensureLiveSession(request);

  // 21R-AUTH-7 removed /api/auth backward-compat mount; canonical path is /api/v1/auth
  const tokenResponse = await request.get('/api/v1/auth/csrf-token');
  expect(
    tokenResponse.ok(),
    `GET /api/v1/auth/csrf-token returned ${tokenResponse.status()} — is global-setup storageState valid?`
  ).toBe(true);
  const tokenJson = (await tokenResponse.json()) as { csrfToken?: string };
  const csrfToken = tokenJson.csrfToken;
  expect(typeof csrfToken, 'csrfToken must be present in /api/v1/auth/csrf-token response').toBe(
    'string'
  );
  expect(csrfToken!.length, 'csrfToken must be non-empty').toBeGreaterThan(20);

  return { context, request, csrfToken: csrfToken! };
}

// Issue a state-mutating request through the authed session. Attaches
// X-CSRF-Token + JSON Content-Type. Returns the raw APIResponse so callers
// can inspect status/body. Pair with createAuthedSession().
export async function csrfMutate(
  session: AuthedSession,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  data?: unknown
) {
  return session.request.fetch(url, {
    method,
    data,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': session.csrfToken,
    },
  });
}
type PoolRider = {
  id: number;
  firstName: string;
  lastName: string;
  starLevel: string;
  weeklyRate: number;
};

const fixtureName = 'EquoriaE2eFixture';

export async function makeE2ePoolRider(lastName: string): Promise<number> {
  const prisma = await loadE2ePrisma();
  const rider = await prisma.rider.create({
    data: {
      firstName: fixtureName,
      lastName,
      personality: 'methodical',
      starLevel: 'rookie',
      freeAgentSince: new Date(),
      // This returning rider fixture starts with empty pay history and needs no replacement.
      hiredAt: new Date('2026-03-01T12:00:00.000Z'),
    },
    select: { id: true },
  });
  return rider.id;
}

export async function removeE2ePoolRider(riderId: number, userId: string) {
  const prisma = await loadE2ePrisma();
  await prisma.rider.deleteMany({
    where: {
      id: riderId,
      OR: [{ userId }, { userId: null }],
      assignments: { none: { OR: [{ userId: null }, { userId: { not: userId } }] } },
      salaryPayments: { none: { userId: { not: userId } } },
    },
  });
}

// Q-DESK-873 B moved hires from private offers to the shared rider pool.
export async function hirePoolRider(
  request: APIRequestContext,
  post: (_path: string, _data: { riderId: number }) => Promise<APIResponse>,
  fixtureId?: number
): Promise<PoolRider> {
  const attempted = new Set<number>();
  for (let attempt = 0; attempt < 5; attempt++) {
    let candidates: PoolRider[] = [];
    // Pool fill starts asynchronously. A rider may also leave between list and hire.
    await expect
      .poll(
        async () => {
          const response = await request.get('/api/v1/riders/free-agents?level=rookie&limit=100');
          expect(response.status(), 'list riders for hire').toBe(200);
          const { data } = (await response.json()) as { data: { riders: PoolRider[] } };
          candidates = data.riders
            .filter(
              (rider) =>
                rider.starLevel === 'rookie' &&
                !attempted.has(rider.id) &&
                (fixtureId === undefined ? rider.firstName !== fixtureName : rider.id === fixtureId)
            )
            .sort((a, b) => a.weeklyRate - b.weeklyRate);
          return candidates.length;
        },
        { message: 'the shared pool must offer a rookie rider' }
      )
      .toBeGreaterThan(0);
    const candidate = candidates[0];

    attempted.add(candidate.id);
    const response = await post('/api/v1/riders/free-agents/hire', { riderId: candidate.id });
    if (fixtureId === undefined && (response.status() === 404 || response.status() === 409))
      continue;
    expect(response.status(), `hire rider: ${await response.text()}`).toBe(201);
    const { data } = (await response.json()) as { data: { rider: { id: number } } };
    expect(Number.isInteger(data.rider.id) && data.rider.id > 0).toBe(true);
    expect(data.rider.id).toBe(candidate.id);
    return candidate;
  }
  throw new Error('Five riders left the pool before the hire completed');
}
