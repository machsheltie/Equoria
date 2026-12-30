/**
 * Cross-tab session refresh (Equoria-jwfzj).
 *
 * The server treats a refresh token as single-use (tokenRotationService): of
 * two refreshes that present the SAME refresh cookie, one wins and the other
 * is answered 401 (concurrent rotation) or, if it lands after the winner
 * committed, trips reuse detection and revokes the whole token family.
 *
 * Within one tab `refreshAccessToken` is single-flight. Two tabs of the same
 * browser share ONE cookie jar but not module state: when the access cookie
 * expires, both tabs 401 together and both POST /auth/refresh-token with the
 * same refresh cookie. The loser's transport reported "session expired", which
 * ended that tab's session and sent the player to /login even though the
 * cookie jar held a perfectly good rotated session.
 *
 * Each "tab" below is a separate module instance (own refreshPromise and
 * authSessionState); they share one cookie jar and one rotating refresh
 * endpoint at the fetch boundary (MSW), with the same single-use semantics as
 * the real backend. Cross-tab ordering is by the Web Locks API, a browser
 * primitive, so the test installs a spec-faithful in-memory LockManager.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

type Tab = {
  get: <T>(endpoint: string) => Promise<T>;
};

/** Spec-faithful enough LockManager: exclusive locks granted in request order. */
function installFakeLockManager() {
  const tails = new Map<string, Promise<unknown>>();
  const manager = {
    request: async <T>(name: string, callback: () => Promise<T>): Promise<T> => {
      const previous = tails.get(name) ?? Promise.resolve();
      const run = previous.then(
        () => callback(),
        () => callback()
      );
      tails.set(
        name,
        run.catch(() => undefined)
      );
      return run;
    },
  };
  Object.defineProperty(navigator, 'locks', { value: manager, configurable: true });
}

let jarRefresh: string;
let jarAccessValid: boolean;
let serverRefreshValid: string;
let familyRevoked: boolean;
let rotations: number;
let refreshArrivals: number;

/**
 * One cookie jar + one rotating refresh endpoint, mirroring the backend's
 * semantics: the cookie is read when the request is SENT, the server decides
 * when it ARRIVES, the jar is updated when the response is received.
 */
function installSharedBrowserAndServer() {
  server.use(
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      refreshArrivals += 1;
      const sentWith = jarRefresh;
      await delay(30); // network latency: the other tab's request overlaps ours
      if (familyRevoked || sentWith !== serverRefreshValid) {
        // A token that was already rotated: reuse detection revokes the family.
        if (sentWith !== serverRefreshValid) familyRevoked = true;
        return HttpResponse.json(
          { status: 'error', message: 'Invalid refresh token' },
          { status: 401 }
        );
      }
      rotations += 1;
      serverRefreshValid = `refresh-${rotations}`;
      jarRefresh = serverRefreshValid;
      jarAccessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true, csrfToken: 'csrf' } });
    }),
    http.get(`${base}/api/v1/horses`, () => {
      if (!jarAccessValid) {
        return HttpResponse.json({ status: 'error', message: 'Token expired' }, { status: 401 });
      }
      return HttpResponse.json({ success: true, data: { horses: [] } });
    })
  );
}

async function openTab(): Promise<Tab> {
  // A new tab is a new module graph: its own refreshPromise and session state.
  vi.resetModules();
  const mod = await import('../apiClient');
  return { get: (endpoint) => mod.apiClient.get(endpoint) };
}

beforeEach(() => {
  jarRefresh = 'refresh-0';
  serverRefreshValid = 'refresh-0';
  jarAccessValid = false; // the access cookie has just expired in both tabs
  familyRevoked = false;
  rotations = 0;
  refreshArrivals = 0;
  installFakeLockManager();
  installSharedBrowserAndServer();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'locks');
  try {
    window.localStorage.clear();
  } catch {
    // jsdom storage is always available; the guard mirrors production.
  }
});

describe('refreshAccessToken across two tabs sharing one cookie jar', () => {
  it('keeps both tabs signed in when their access cookies expire together', async () => {
    const tabA = await openTab();
    const tabB = await openTab();

    const [a, b] = await Promise.allSettled([
      tabA.get('/api/v1/horses'),
      tabB.get('/api/v1/horses'),
    ]);

    // Neither tab is told its session expired, and the family is not revoked.
    expect(a.status).toBe('fulfilled');
    expect(b.status).toBe('fulfilled');
    expect(familyRevoked).toBe(false);
  });

  it('does not spend a second rotation when the other tab already refreshed', async () => {
    const tabA = await openTab();
    const tabB = await openTab();

    await Promise.all([tabA.get('/api/v1/horses'), tabB.get('/api/v1/horses')]);

    // The tab that waited for the lock sees the other tab's refresh and just
    // replays its request with the new cookie.
    expect(rotations).toBe(1);
    expect(refreshArrivals).toBe(1);
  });

  it('still ends the session when the refresh token is genuinely dead', async () => {
    serverRefreshValid = 'revoked-elsewhere'; // jar holds a token the server no longer honours
    const tabA = await openTab();

    const result = await tabA.get('/api/v1/horses').then(
      () => null,
      (error: unknown) => error as { statusCode?: number; sessionExpired?: boolean }
    );

    expect(result).toMatchObject({ statusCode: 401, sessionExpired: true });
  });
});

describe('two tabs while the renewal of one gets no answer (Equoria-decsn)', () => {
  const realSetTimeout = globalThis.setTimeout;
  const moment = () => new Promise((resolve) => realSetTimeout(resolve, 5));

  /** Lets requests travel, without moving the stopped clock. */
  async function settle() {
    for (let i = 0; i < 10; i += 1) await moment();
  }

  async function until(isTrue: () => boolean) {
    for (let i = 0; i < 400 && !isTrue(); i += 1) await moment();
    expect(isTrue()).toBe(true);
  }

  function press(tab: Tab) {
    const pressed: { result: unknown } = { result: 'waiting' };
    tab.get('/api/v1/horses').then(
      () => (pressed.result = 'answered'),
      (error: unknown) => (pressed.result = error)
    );
    return pressed;
  }

  let answerRenewal: () => void;

  beforeEach(() => {
    const silence = new Promise<void>((resolve) => {
      answerRenewal = resolve;
    });
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, async () => {
        refreshArrivals += 1;
        const sentWith = jarRefresh;
        await silence;
        if (familyRevoked || sentWith !== serverRefreshValid) {
          familyRevoked = true;
          return HttpResponse.json({ message: 'Invalid refresh token' }, { status: 401 });
        }
        rotations += 1;
        serverRefreshValid = `refresh-${rotations}`;
        jarRefresh = serverRefreshValid;
        jarAccessValid = true;
        return HttpResponse.json({ success: true, data: { rotated: true } });
      })
    );
  });

  afterEach(async () => {
    answerRenewal();
    await settle();
    vi.useRealTimers();
  });

  it('both stop waiting, and after the late answer both are signed in with one rotation', async () => {
    const tabA = await openTab();
    const tabB = await openTab();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const a = press(tabA);
    await until(() => refreshArrivals === 1);
    // B waits for the lock A holds: its own renewal has not gone out.
    const b = press(tabB);
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    expect(b.result).toMatchObject({ statusCode: 0, renewalUnavailable: true });
    expect(a.result).toMatchObject({ statusCode: 0, renewalUnavailable: true });
    expect(refreshArrivals).toBe(1);

    answerRenewal();
    await until(() => jarAccessValid);
    const [laterA, laterB] = [press(tabA), press(tabB)];
    await until(() => laterA.result === 'answered' && laterB.result === 'answered');
    await settle();
    expect(refreshArrivals).toBe(1);
    expect(rotations).toBe(1);
    expect(familyRevoked).toBe(false);
  });

  it('an action that waited for the renewal of the other tab is sent with the token of now', async () => {
    const posts: { access: boolean; token: string | null }[] = [];
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, () =>
        HttpResponse.json({ csrfToken: jarAccessValid ? 'csrf-new' : 'csrf-old' })
      ),
      http.post(`${base}/api/v1/horses/feed`, ({ request }) => {
        const token = request.headers.get('X-CSRF-Token');
        posts.push({ access: jarAccessValid, token });
        if (!jarAccessValid) return HttpResponse.json({}, { status: 401 });
        return token === 'csrf-new'
          ? HttpResponse.json({ success: true, data: { fed: true } })
          : HttpResponse.json({ code: 'invalidCsrfToken' }, { status: 403 });
      })
    );
    const tabA = await openTab();
    vi.resetModules();
    const { apiClient: tabB } = await import('../apiClient');
    const a = press(tabA);
    await until(() => refreshArrivals === 1);
    const b = tabB.post('/api/v1/horses/feed', {});
    await until(() => posts.length === 1);
    await settle();

    answerRenewal();
    expect(await b).toEqual({ fed: true });
    await until(() => a.result === 'answered');
    expect(posts[0]).toEqual({ access: false, token: 'csrf-old' });
    expect(posts.at(-1)).toEqual({ access: true, token: 'csrf-new' });
    expect(refreshArrivals).toBe(1);
  });
});
