/**
 * A renewal belongs to the sign-in that started it (Equoria-decsn).
 *
 * The renewal of a player whose sign-in went silent can still be out when the next player
 * signs in in the same tab. The new player's requests joined it, and its late refusal
 * signed them out although their own refresh cookie was good.
 *
 * Real transport, log-in hook and app QueryClient; the network is answered by MSW, with
 * the one refresh cookie a browser keeps. Only setTimeout is faked. (Other tabs:
 * otherTabSignIn.test.ts.)
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { useLogin } from '@/hooks/useAuth';
import { authApi } from '@/lib/api/auth';
import authSessionState from '@/lib/authSessionState';
import { apiClient } from '@/lib/http/apiClient';
import {
  announceSignIn,
  currentSignIn,
  noteNewSignIn,
  renewalWatch,
  watchRenewals,
} from '@/lib/http/currentSignIn';
import type { ApiError } from '@/lib/http/types';
import { createAppQueryClient } from '@/lib/queryClient';
import { subscribeSessionEnd } from '@/lib/sessionEnd';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const nextPlayer = { id: 'user-2', username: 'groom', email: 'groom@example.com' };

let refreshCookie: 'old' | 'new';
let accessValid: boolean;
/** The cookie each renewal was sent with. */
let renewals: string[];
let answerOldRenewal: () => void;
let sessionEnds: string[];
let client: QueryClient;
let unsubscribe: () => void;

beforeEach(() => {
  refreshCookie = 'old';
  accessValid = false;
  renewals = [];
  sessionEnds = [];
  unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
  authSessionState.clear();
  client = createAppQueryClient();
  const silence = new Promise<void>((resolve) => {
    answerOldRenewal = resolve;
  });
  server.use(
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'token' })),
    http.post(`${base}/api/v1/auth/login`, () => {
      refreshCookie = 'new';
      accessValid = true;
      return HttpResponse.json({ success: true, data: { user: nextPlayer, csrfToken: 'token' } });
    }),
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ success: true, data: { user: nextPlayer } })
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      HttpResponse.json({ success: true, data: { verified: true } })
    ),
    http.get(`${base}/api/v1/stable-ledger`, () =>
      accessValid
        ? HttpResponse.json({ success: true, data: { hay: 12 } })
        : HttpResponse.json({ success: false }, { status: 401 })
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      const sentWith = refreshCookie;
      renewals.push(sentWith);
      if (sentWith === 'old') {
        await silence;
        return HttpResponse.json({ success: false }, { status: 401 });
      }
      accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  answerOldRenewal();
  await pass(60_000);
  vi.useRealTimers();
  unsubscribe();
  client.clear();
});

const realSetTimeout = globalThis.setTimeout;
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => realSetTimeout(resolve, 5));
  });

/** A request, and what became of it so far. */
function press() {
  const pressed: { result: 'waiting' | 'answered' | ApiError } = { result: 'waiting' };
  apiClient.get('/api/v1/stable-ledger').then(
    () => (pressed.result = 'answered'),
    (error: ApiError) => (pressed.result = error)
  );
  return pressed;
}

const Bare = ({ children }: { children: ReactNode }) => <>{children}</>;

/** The next player signs in; then their access cookie runs out as well. */
async function nextPlayerSignsIn(Page: (_: { children: ReactNode }) => ReactNode = Bare) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <Page>{children}</Page>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useLogin(), { wrapper });
  act(() => result.current.mutate({ email: nextPlayer.email, password: 'secret' }));
  await pass(1);
  await pass(1);
  expect(client.getQueryData(['profile'])).toMatchObject({ user: nextPlayer });
  accessValid = false;
}

describe('a new sign-in while the renewal of the last one gets no answer', () => {
  it('renews by itself instead of waiting for the old renewal', async () => {
    const before = press();
    await pass(1);
    await pass(20_000);
    expect(before.result).toMatchObject({ statusCode: 0 });
    await nextPlayerSignsIn();

    const after = press();
    await pass(1);
    expect(renewals).toEqual(['old', 'new']);
    expect(after.result).toBe('answered');
  });

  it('is told to the other tabs once the player is on the page', async () => {
    window.localStorage.clear();
    const signInMark = () => window.localStorage.getItem('equoria:signInMark');
    await nextPlayerSignsIn(({ children }) => <AuthProvider>{children}</AuthProvider>);
    const mark = signInMark();
    expect(mark).not.toBeNull();
    // Nothing of the player or the sign-in itself.
    expect(mark).toMatch(/^[\d.e-]+$/);
  });

  it('is not ended by the late refusal of the old renewal', async () => {
    const before = press();
    await pass(1);
    await nextPlayerSignsIn();
    void client.prefetchQuery({
      queryKey: ['stable-ledger'],
      queryFn: () => apiClient.get('/api/v1/stable-ledger'),
    });
    await pass(1);

    answerOldRenewal();
    await pass(1_000);
    await pass(1_000);
    expect(sessionEnds).toEqual([]);
    expect(client.getQueryData(['profile'])).toEqual({ user: nextPlayer });
    // The old request was not done, and says nothing about the sign-in of now.
    expect(before.result).toMatchObject({ statusCode: 0, renewalUnavailable: true });
  });
});

describe('a registration while the renewal of the last sign-in gets no answer', () => {
  it.each([
    ['that signs the new player in renews by itself', true, ['old', 'new']],
    ['that opens no session leaves the renewal shared', false, ['old']],
  ])('%s', async (_what, sessionIssued, sent) => {
    server.use(
      http.post(`${base}/api/v1/auth/register`, () => {
        if (sessionIssued) refreshCookie = 'new';
        return HttpResponse.json({ success: true, data: { user: nextPlayer, sessionIssued } });
      })
    );
    press();
    await pass(1);
    await pass(20_000);
    await act(async () => {
      await authApi.register({ username: 'groom', email: nextPlayer.email, password: 'secret' });
    });

    press();
    await pass(1);
    expect(renewals).toEqual(sent);
  });
});

describe('what the other tabs are told', () => {
  const signInMark = () => window.localStorage.getItem('equoria:signInMark');

  it('is nothing when a page opens with a player already signed in', async () => {
    accessValid = true;
    announceSignIn(); // whatever an earlier log-in left untold
    window.localStorage.clear();
    renderHook(() => null, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <AuthProvider>{children}</AuthProvider>
        </QueryClientProvider>
      ),
    });
    await pass(1);
    await pass(1);
    expect(client.getQueryData(['profile'])).toEqual({ user: nextPlayer });
    expect(signInMark()).toBeNull();
  });

  it('is not news to the tab that tells it, nor is emptied storage', () => {
    noteNewSignIn();
    const signIn = currentSignIn();
    announceSignIn();
    expect(currentSignIn()).toBe(signIn);
    window.localStorage.clear();
    expect(currentSignIn()).toBe(signIn);
  });
});

describe('a refusal that arrives late', () => {
  it('ends nothing for a player the page learned of after that renewal went out', async () => {
    const before = press();
    await pass(1);
    await pass(20_000);
    expect(before.result).toMatchObject({ statusCode: 0 });
    // Nobody was signed in on this page when the renewal went out.
    client.setQueryData(['profile'], { user: nextPlayer });

    answerOldRenewal();
    await pass(1_000);
    await pass(1_000);
    expect(sessionEnds).toEqual([]);
    expect(client.getQueryData(['profile'])).toEqual({ user: nextPlayer });
  });

  it('is not told to the app once somebody has signed in meanwhile', async () => {
    const end = vi.fn();
    watchRenewals(() => end);
    const refused = renewalWatch(currentSignIn());
    refused();
    noteNewSignIn();
    await pass(1);
    expect(end).not.toHaveBeenCalled();
  });
});
