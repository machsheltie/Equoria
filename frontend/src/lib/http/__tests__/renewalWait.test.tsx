/**
 * A sign-in renewal that gets no answer (Equoria-decsn).
 *
 * Every request of a page shares one renewal, and that renewal had no time limit: while
 * it was silent every other request waited with it, so no button worked until a reload.
 * A request now stops waiting after 20 seconds. The renewal itself is never cut off and
 * never sent a second time meanwhile: the server ends the whole sign-in when the same
 * refresh cookie arrives twice.
 *
 * Real transport, app QueryClient, AuthProvider and ProtectedRoute; the network is
 * answered by MSW. Only setTimeout is faked, once the page is open. (The other renewal
 * tests are in sessionRenewal.test.tsx, two tabs in crossTabRefresh.test.ts.)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider } from '@/contexts/AuthContext';
import { useSeasonalTheme } from '@/hooks/api/useStaffSeasonal';
import authSessionState from '@/lib/authSessionState';
import { apiClient, refreshAccessToken } from '@/lib/http/apiClient';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';
import { createAppQueryClient } from '@/lib/queryClient';
import {
  isRenewalUnavailableError,
  isSignInOverError,
  subscribeSessionEnd,
} from '@/lib/sessionEnd';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'user-1', username: 'rider', email: 'rider@example.com', role: 'user' };
const lostConnection = "Can't reach the stable. Check your connection and try again.";

let accessValid: boolean;
/** What the renewal answers once it does. */
let refreshStatus: number;
/** Ends the silence: the renewal that is out gets its answer, later ones get theirs at once. */
let answerRenewal: () => void;
let refreshCalls: number;
let ledgerCalls: number;
let themeCalls: number;
let feedCalls: number;
let sessionEnds: string[];
let client: QueryClient;
let unsubscribe: () => void;

const guarded = (body: Record<string, unknown>) =>
  accessValid
    ? HttpResponse.json({ success: true, data: body })
    : HttpResponse.json({ success: false, message: 'Token expired' }, { status: 401 });

beforeEach(() => {
  accessValid = true;
  refreshStatus = 200;
  refreshCalls = 0;
  ledgerCalls = 0;
  themeCalls = 0;
  feedCalls = 0;
  sessionEnds = [];
  unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
  authSessionState.clear();
  client = createAppQueryClient();
  const silence = new Promise<void>((resolve) => {
    answerRenewal = resolve;
  });

  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => guarded({ user: player })),
    http.get(`${base}/api/v1/auth/verification-status`, () => guarded({ verified: true })),
    http.get(`${base}/api/v1/stable-ledger`, () => {
      ledgerCalls += 1;
      return guarded({ hay: 12 });
    }),
    http.post(`${base}/api/v1/stable-ledger/feed`, () => {
      feedCalls += 1;
      return guarded({ fed: true });
    }),
    http.get('*/themes/:monthKey', () => {
      themeCalls += 1;
      return guarded({ name: 'Spring' });
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      refreshCalls += 1;
      await silence;
      if (refreshStatus !== 200) {
        return HttpResponse.json(
          { success: false, message: 'renewal answer' },
          { status: refreshStatus }
        );
      }
      accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
});

afterEach(async () => {
  // No renewal and no waiting retry may reach the next test.
  answerRenewal();
  if (vi.isFakeTimers()) await pass(60_000);
  vi.useRealTimers();
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  await refreshAccessToken();
  unsubscribe();
  client.clear();
});

const realSetTimeout = globalThis.setTimeout;
const moment = () => new Promise((resolve) => realSetTimeout(resolve, 5));

/** From here on nothing that waits for a time goes on until `pass`. */
const stopTheClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i += 1) await moment();
  });

/** Lets requests travel, without moving the stopped clock unless told to. */
async function until(isTrue: () => boolean, msPerLook = 0) {
  for (let i = 0; i < 400 && !isTrue(); i += 1) {
    await act(async () => {
      await moment();
      if (msPerLook > 0) await vi.advanceTimersByTimeAsync(msPerLook);
    });
  }
  expect(isTrue()).toBe(true);
}

/** The same for what the page shows: React Query tells it on a short timer of its own. */
const untilShown = (isTrue: () => boolean) => until(isTrue, 1);

/** A request, and what became of it so far. */
function press() {
  const pressed: { result: 'waiting' | 'answered' | ApiError } = { result: 'waiting' };
  apiClient.get('/api/v1/stable-ledger').then(
    () => (pressed.result = 'answered'),
    (error: ApiError) => (pressed.result = error)
  );
  return pressed;
}

/** The access cookie has run out and a renewal is out, silent. */
async function pressIntoSilence() {
  accessValid = false;
  const pressed = press();
  await until(() => refreshCalls === 1);
  return pressed;
}

const timedOut = { statusCode: 0, status: 'error', renewalUnavailable: true };

describe('the transport: a renewal that gets no answer', () => {
  beforeEach(() => void stopTheClock());

  it('the request stops waiting after 20 seconds, in the words of a lost connection', async () => {
    const pressed = await pressIntoSilence();
    await pass(19_999);
    expect(pressed.result).toBe('waiting');

    await pass(1);
    expect(pressed.result).toMatchObject(timedOut);
    expect(isRenewalUnavailableError(pressed.result)).toBe(true);
    expect(isSignInOverError(pressed.result)).toBe(false);
    expect(userMessageFor(pressed.result).message).toBe(lostConnection);
  });

  it('a later press waits its own 20 seconds for the same renewal: no second one is sent', async () => {
    const first = await pressIntoSilence();
    await pass(20_000);

    const second = press();
    await until(() => ledgerCalls === 2);
    await pass(19_999);
    expect(second.result).toBe('waiting');
    await pass(1);
    expect(refreshCalls).toBe(1);
    expect(first.result).toMatchObject(timedOut);
    expect(second.result).toMatchObject(timedOut);

    // Joined by a third press, the same renewal answers at last.
    const third = press();
    await until(() => ledgerCalls === 3);
    answerRenewal();
    await until(() => third.result === 'answered');
    expect(refreshCalls).toBe(1);

    // It has ended, so the next time the access cookie runs out a new one goes out.
    accessValid = false;
    const fourth = press();
    await until(() => fourth.result === 'answered');
    expect(refreshCalls).toBe(2);
  });

  it('a request refused again after the renewal does not ask for a second one', async () => {
    server.use(
      http.get(`${base}/api/v1/stable-ledger`, () => {
        ledgerCalls += 1;
        return HttpResponse.json({ success: false, message: 'Token expired' }, { status: 401 });
      })
    );
    answerRenewal();
    const pressed = press();
    await until(() => pressed.result !== 'waiting');
    expect(pressed.result).toMatchObject({ statusCode: 401 });
    expect(isSignInOverError(pressed.result)).toBe(false);
    expect([ledgerCalls, refreshCalls]).toEqual([2, 1]);
  });

  it('leaves no timer behind once the renewal has answered', async () => {
    const before = vi.getTimerCount();
    const pressed = await pressIntoSilence();
    answerRenewal();
    await until(() => pressed.result === 'answered');
    expect(vi.getTimerCount()).toBe(before);
  });
});

function StablePage() {
  const ledger = useQuery({
    queryKey: ['stable-ledger'],
    queryFn: () => apiClient.get<{ hay: number }>('/api/v1/stable-ledger'),
  });
  const feed = useMutation({ mutationFn: () => apiClient.post('/api/v1/stable-ledger/feed', {}) });
  return (
    <div data-testid="stable-page">
      <span>hay {ledger.data?.hay ?? '-'}</span>
      <span data-testid="feed-status">{feed.status}</span>
      <button type="button" onClick={() => feed.mutate()}>
        feed
      </button>
    </div>
  );
}

function drawStable() {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/stable']}>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page" />} />
            <Route
              path="/stable"
              element={
                <ProtectedRoute>
                  <StablePage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

/** Her page is open and quiet; then the access cookie runs out and the clock stops. */
async function openStable() {
  drawStable();
  await screen.findByText('hay 12');
  await waitFor(() => expect(client.isFetching()).toBe(0));
  accessValid = false;
  stopTheClock();
}

const feedStatus = () => screen.getByTestId('feed-status').textContent;
const feed = () => fireEvent.click(screen.getByRole('button', { name: 'feed' }));

function expectStillSignedIn() {
  expect(screen.getByTestId('stable-page')).toBeInTheDocument();
  expect(client.getQueryData(['profile'])).toEqual({ user: player });
  expect(sessionEnds).toEqual([]);
}

describe('a signed-in player while the renewal gets no answer', () => {
  it('a read that waited in vain is not asked again by itself', async () => {
    await openStable();
    void client.refetchQueries({ queryKey: ['stable-ledger'] });
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);

    const read = () => client.getQueryState(['stable-ledger']);
    expect(read()).toMatchObject({ status: 'error', fetchStatus: 'idle', error: timedOut });
    await pass(60_000);
    expect(ledgerCalls).toBe(2);
    expect(refreshCalls).toBe(1);
    expectStillSignedIn();
  });

  it('nor is a read that has a retry rule of its own', async () => {
    accessValid = false;
    stopTheClock();
    const { result } = renderHook(() => useSeasonalTheme('2027-01'), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => result.current.isError);
    expect(result.current.fetchStatus).toBe('idle');
    await pass(60_000);
    expect(themeCalls).toBe(1);
  });

  it('answered after 30 seconds: the next press works and she is still signed in', async () => {
    await openStable();
    feed();
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => feedStatus() === 'error');
    expectStillSignedIn();

    await pass(10_000);
    answerRenewal();
    await untilShown(() => accessValid);
    // The press she was told had failed is never sent after all: a paid one would charge twice.
    await pass(1_000);
    expect(feedCalls).toBe(1);
    feed();
    await untilShown(() => feedStatus() === 'success');
    expect(feedCalls).toBe(2);
    expect(refreshCalls).toBe(1);
    expectStillSignedIn();
  });

  it.each([400, 401, 403])('refused with %i after 30 seconds: signed out once', async (status) => {
    refreshStatus = status;
    await openStable();
    feed();
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => feedStatus() === 'error');
    expectStillSignedIn();

    // Two reads are waiting for it when the refusal comes.
    void client.refetchQueries({ queryKey: ['stable-ledger'] });
    void client.refetchQueries({ queryKey: ['profile'] });
    await untilShown(() => ledgerCalls === 2);
    await pass(10_000);
    expect(refreshCalls).toBe(1);
    answerRenewal();
    await untilShown(() => screen.queryByTestId('login-page') !== null);
    await pass(60_000);
    expect(sessionEnds).toEqual(['expired']);
  });

  /** Her press gave up after 20 seconds, and nobody waits for the renewal any more. */
  async function giveUp() {
    await openStable();
    feed();
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => feedStatus() === 'error');
    await pass(10_000);
  }

  it.each([400, 401, 403])(
    'refused with %i when nobody waits any more: the next press signs out, once',
    async (status) => {
      refreshStatus = status;
      await giveUp();
      answerRenewal();
      await pass(1_000);
      await pass(1_000);
      expectStillSignedIn();
      expect(refreshCalls).toBe(1);

      feed();
      await untilShown(() => screen.queryByTestId('login-page') !== null);
      await pass(60_000);
      expect(sessionEnds).toEqual(['expired']);
    }
  );

  it('refused after she signed in again in another tab: nothing ends, the next press works', async () => {
    refreshStatus = 401;
    await giveUp();
    accessValid = true; // the cookies of the new sign-in, which all tabs share
    answerRenewal();
    await pass(1_000);
    await pass(1_000);
    expectStillSignedIn();

    feed();
    await untilShown(() => feedStatus() === 'success');
    expect(refreshCalls).toBe(1);
    expectStillSignedIn();
  });

  it('a page opened meanwhile offers Try Again after 20 seconds, never /login', async () => {
    accessValid = false;
    stopTheClock();
    drawStable();
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => screen.queryByRole('button', { name: 'Try Again' }) !== null);

    const tryAgain = screen.getByRole('button', { name: 'Try Again' });
    expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();

    answerRenewal();
    await untilShown(() => accessValid);
    fireEvent.click(tryAgain);
    await untilShown(() => screen.queryByText('hay 12') !== null);
    expect(refreshCalls).toBe(1);
  });

  it('refused on a page opened meanwhile: Try Again leads to /login', async () => {
    refreshStatus = 401;
    accessValid = false;
    stopTheClock();
    drawStable();
    await untilShown(() => refreshCalls === 1);
    await pass(20_000);
    await untilShown(() => screen.queryByRole('button', { name: 'Try Again' }) !== null);
    answerRenewal();
    await pass(1_000);

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await untilShown(() => screen.queryByTestId('login-page') !== null);
  });
});
