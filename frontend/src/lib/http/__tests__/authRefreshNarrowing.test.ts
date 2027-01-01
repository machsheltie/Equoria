/**
 * apiClient 401 narrowing for pre-session authentication operations
 * (Finding 7 / Equoria-6p398.7).
 *
 * The transport's generic 401 handler assumes every 401 means "the access
 * token expired" and answers it with POST /auth/refresh-token followed by one
 * replay of the original request. That is correct for a PROTECTED request made
 * by a logged-in player, and wrong for the PRE-SESSION endpoint:
 *
 *   POST /api/v1/auth/login          — 401 means "those credentials are wrong"
 *
 * It has no session to refresh, so the refresh always fails, the failure wipes
 * the cached CSRF state, and the useful authentication error is replaced by
 * "Session expired. Please log in again." (The second-factor challenge endpoint
 * that also stood here went with authenticator-app sign-in, owner ruling
 * 2026-10-29, q305.)
 *
 * Network is exercised through the REAL transport at the fetch boundary via
 * MSW (src/test/msw/server.ts) — the same boundary the existing api-client and
 * LoginPage suites already use. Nothing Equoria-owned is mocked.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { apiClient } from '../apiClient';
import { groomsApi } from '../../api/grooms';
import { trainersApi } from '../../api/trainers';
import { createAppQueryClient } from '../../queryClient';
import { subscribeSessionEnd } from '../../sessionEnd';
import authSessionState from '../../authSessionState';
import type { ApiError } from '../types';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let refreshCalls = 0;
let loginCalls = 0;
let horsesCalls = 0;
let changePasswordCalls = 0;

beforeEach(() => {
  changePasswordCalls = 0;
  refreshCalls = 0;
  loginCalls = 0;
  horsesCalls = 0;
  authSessionState.clear();
});

/**
 * Truthful pre-session refresh behaviour: there is no refresh cookie yet, so
 * the backend rejects the refresh. This is the state a browser is actually in
 * while it is still trying to log in.
 */
function stubRefreshRejected() {
  server.use(
    http.post(`${base}/api/v1/auth/refresh-token`, () => {
      refreshCalls += 1;
      return HttpResponse.json(
        { status: 'error', message: 'Invalid refresh token' },
        { status: 401 }
      );
    })
  );
}

describe('apiClient — 401 handling for pre-session authentication operations', () => {
  it('surfaces the login rejection instead of replacing it with "Session expired"', async () => {
    stubRefreshRejected();
    server.use(
      http.post(`${base}/api/v1/auth/login`, () => {
        loginCalls += 1;
        return HttpResponse.json(
          { success: false, message: 'Invalid credentials' },
          { status: 401 }
        );
      })
    );

    const error = await apiClient
      .post('/api/v1/auth/login', { email: 'someone@example.com', password: 'nope' })
      .then(
        () => null,
        (caught: ApiError) => caught
      );

    expect(error?.statusCode).toBe(401);
    expect(error?.message).toBe('Invalid credentials');
    expect(error?.message).not.toMatch(/session expired/i);
    expect(refreshCalls, 'login has no session to refresh').toBe(0);
    expect(loginCalls, 'the rejected credentials must not be replayed').toBe(1);
  });

  it('still refreshes and retries a protected request that answers 401', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ success: true, message: 'Token refreshed' });
      }),
      http.get(`${base}/api/v1/horses`, () => {
        horsesCalls += 1;
        if (horsesCalls === 1) {
          return HttpResponse.json(
            { status: 'error', message: 'Access token expired' },
            { status: 401 }
          );
        }
        return HttpResponse.json({ success: true, data: [{ id: 7 }] });
      })
    );

    const horses = await apiClient.get<{ id: number }[]>('/api/v1/horses');

    expect(horses).toEqual([{ id: 7 }]);
    expect(refreshCalls, 'a protected 401 must still drive one refresh').toBe(1);
    expect(horsesCalls, 'the protected request must still be retried once').toBe(2);
  });

  it('still reports an expired session when the refresh of a protected request fails', async () => {
    stubRefreshRejected();
    server.use(
      http.get(`${base}/api/v1/horses`, () => {
        horsesCalls += 1;
        return HttpResponse.json(
          { status: 'error', message: 'Invalid or expired token' },
          { status: 401 }
        );
      })
    );

    const error = await apiClient.get('/api/v1/horses').then(
      () => null,
      (caught: ApiError) => caught
    );

    expect(error?.statusCode).toBe(401);
    expect(error?.message).toMatch(/session expired/i);
    expect(refreshCalls).toBe(1);
  });
});

/**
 * Change-password (Equoria-9dtyj): a wrong current password used to answer
 * 401, so the transport refreshed and re-sent it and the backend checked (and
 * counted) the password twice. It now answers a coded 400; a genuinely expired
 * access token still answers 401 and must still refresh and retry once.
 */
describe('apiClient — change-password refusals and expired sessions', () => {
  const body = { oldPassword: 'NotMyPassword1!', newPassword: 'BrandNewPassword9!' };

  it('sends a wrong current password once and never refreshes for it', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ success: true, message: 'Token refreshed' });
      }),
      http.post(`${base}/api/v1/auth/change-password`, () => {
        changePasswordCalls += 1;
        return HttpResponse.json(
          {
            success: false,
            message: 'Current password is incorrect',
            code: 'currentPasswordIncorrect',
          },
          { status: 400 }
        );
      })
    );

    const error = await apiClient.post('/api/v1/auth/change-password', body).then(
      () => null,
      (caught: ApiError) => caught
    );

    expect(error?.statusCode).toBe(400);
    expect(error?.code).toBe('currentPasswordIncorrect');
    expect(changePasswordCalls, 'one attempt is one backend password check').toBe(1);
    expect(refreshCalls).toBe(0);
  });

  it('still refreshes and retries once when the access token has expired', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ success: true, message: 'Token refreshed' });
      }),
      http.post(`${base}/api/v1/auth/change-password`, () => {
        changePasswordCalls += 1;
        if (changePasswordCalls === 1) {
          return HttpResponse.json(
            { status: 'error', message: 'Access token expired' },
            { status: 401 }
          );
        }
        return HttpResponse.json({ success: true, message: 'Password changed successfully.' });
      })
    );

    await apiClient.post('/api/v1/auth/change-password', body);

    expect(refreshCalls).toBe(1);
    expect(changePasswordCalls).toBe(2);
  });
});

/** The email-change request (Equoria-wkpns): same contract as change-password. */
describe('apiClient — email-change refusals and expired sessions', () => {
  const body = { email: 'new-rider@example.com', password: 'NotMyPassword1!' };
  let emailChangeCalls = 0;

  beforeEach(() => {
    emailChangeCalls = 0;
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        refreshCalls += 1;
        return HttpResponse.json({ success: true, message: 'Token refreshed' });
      })
    );
  });

  it('sends a wrong password once and never refreshes for it', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/email-change/request`, () => {
        emailChangeCalls += 1;
        return HttpResponse.json(
          { success: false, message: 'refused', code: 'currentPasswordIncorrect' },
          { status: 400 }
        );
      })
    );

    const error = await apiClient.post('/api/v1/auth/email-change/request', body).then(
      () => null,
      (caught: ApiError) => caught
    );

    expect(error?.code).toBe('currentPasswordIncorrect');
    expect(emailChangeCalls, 'one wrong password is one request').toBe(1);
    expect(refreshCalls).toBe(0);
  });

  it('still refreshes and retries once when the access token has expired', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/email-change/request`, () => {
        emailChangeCalls += 1;
        if (emailChangeCalls === 1) {
          return HttpResponse.json(
            { status: 'error', message: 'Access token expired' },
            { status: 401 }
          );
        }
        return HttpResponse.json({ success: true, message: 'Confirm the change.' });
      })
    );

    await apiClient.post('/api/v1/auth/email-change/request', body);

    expect(refreshCalls).toBe(1);
    expect(emailChangeCalls).toBe(2);
  });
});

/**
 * Only the renewal's own two addresses skip the renewal (Equoria-srg56). The
 * marketplace Refresh addresses end in /refresh too, and were taken for them,
 * so a player whose short sign-in had run out was sent to login.
 */
describe('apiClient — marketplace Refresh and the renewal addresses', () => {
  const marketplaces: [string, (force: boolean) => Promise<unknown>][] = [
    ['groom-marketplace/refresh', groomsApi.refreshMarketplace],
    ['trainers/marketplace/refresh', trainersApi.refreshMarketplace],
  ];
  const profile = { user: { id: 'user-1' } };

  let accessValid: boolean;
  /** Every request that arrived, and those the server's sign-in check let through. */
  let asked: string[];
  let performed: string[];
  let sessionEnds: string[];
  let unsubscribe: () => void;
  let client: ReturnType<typeof createAppQueryClient>;

  beforeEach(() => {
    accessValid = false;
    asked = [];
    performed = [];
    sessionEnds = [];
    unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
    client = createAppQueryClient();
    client.setQueryData(['profile'], profile);
    server.use(
      ...marketplaces.map(([path]) =>
        http.post(`${base}/api/v1/${path}`, async ({ request }) => {
          const sent = `${path} ${await request.text()}`;
          asked.push(sent);
          // As on the server: a 401 is answered before anything is charged or rerolled.
          if (!accessValid) {
            return HttpResponse.json({ message: 'Access token expired' }, { status: 401 });
          }
          performed.push(sent);
          return HttpResponse.json({ success: true, data: { offers: path } });
        })
      )
    );
  });

  afterEach(() => {
    unsubscribe();
    client.clear();
  });

  function stubRenewal() {
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        refreshCalls += 1;
        accessValid = true;
        return HttpResponse.json({ success: true, message: 'Token refreshed' });
      })
    );
  }

  /** The fee the button showed; the repeat must carry it too (Equoria-6ylxn.4). */
  const shownFee = 50;

  /** The press as the pages send it: a mutation of the app's own QueryClient. */
  const press = (refresh: (force: boolean, price: number) => Promise<unknown>) =>
    client
      .getMutationCache()
      .build(client, { mutationFn: () => refresh(true, shownFee) })
      .execute(undefined);

  it.each(marketplaces)(
    '%s: renews once, repeats the request once, stays signed in',
    async (path, refresh) => {
      stubRenewal();

      await expect(press(refresh)).resolves.toEqual({ offers: path });

      const sent = `${path} {"force":true,"price":${shownFee}}`;
      expect(refreshCalls).toBe(1);
      expect(asked).toEqual([sent, sent]);
      expect(performed).toEqual([sent]);
      expect(sessionEnds).toEqual([]);
      expect(client.getQueryData(['profile'])).toEqual(profile);
    }
  );

  it('two at once share one renewal, and each is carried out once', async () => {
    stubRenewal();

    await expect(Promise.all(marketplaces.map(([, refresh]) => press(refresh)))).resolves.toEqual(
      marketplaces.map(([path]) => ({ offers: path }))
    );

    expect(refreshCalls).toBe(1);
    expect(asked).toHaveLength(4);
    expect([...performed].sort()).toEqual(
      marketplaces.map(([path]) => `${path} {"force":true,"price":${shownFee}}`)
    );
    expect(sessionEnds).toEqual([]);
  });

  it.each(marketplaces)('%s: a refused renewal still ends the sign-in', async (_path, refresh) => {
    stubRefreshRejected();

    await expect(press(refresh)).rejects.toMatchObject({ statusCode: 401, sessionExpired: true });

    expect(sessionEnds).toEqual(['expired']);
    expect(refreshCalls).toBe(1);
    expect(asked).toHaveLength(1);
    expect(performed).toEqual([]);
  });

  // A renewal that renewed itself would never stop asking.
  it.each([
    '/api/v1/auth/refresh-token',
    '/api/v1/auth/refresh',
    '/api/v1/auth/refresh-token?again=1',
  ])('a 401 from %s does not renew again', async (address) => {
    let asks = 0;
    stubRefreshRejected();
    server.use(
      http.post(`${base}${address.split('?')[0]}`, () => {
        asks += 1;
        return HttpResponse.json({ message: 'refused' }, { status: 401 });
      })
    );

    await expect(apiClient.post(address)).rejects.toMatchObject({
      statusCode: 401,
      sessionExpired: true,
    });

    expect(asks).toBe(1);
    // A renewal would show here, or above when it asks the address just overridden.
    expect(refreshCalls).toBe(0);
  });
});
