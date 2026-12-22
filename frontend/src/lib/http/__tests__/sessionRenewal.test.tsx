/**
 * A sign-in renewal that could not be done just now is not a sign-out
 * (Equoria-zvgzh).
 *
 * The transport treated EVERY failed POST /auth/refresh-token as a dead
 * session, so a dropped connection, a 429 or a 502/503 during a deploy sent a
 * player whose sign-in was still good to /login. Only the server's own refusal
 * ends the session.
 *
 * Real transport, real app QueryClient, real AuthProvider and real
 * ProtectedRoute; the network is answered by MSW.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import { apiClient, refreshAccessToken } from '@/lib/http/apiClient';
import type { ApiError } from '@/lib/http/types';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import {
  isRenewalUnavailableError,
  isSessionExpiredError,
  subscribeSessionEnd,
} from '@/lib/sessionEnd';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'user-1', username: 'rider', email: 'rider@example.com', role: 'user' };

/** What POST /auth/refresh-token answers: an HTTP status, or a dropped connection. */
type RefreshAnswer = number | 'dropped';

let accessValid: boolean;
let refreshAnswer: RefreshAnswer;
let refreshCalls: number;
let ledgerCalls: number;
let client: QueryClient;
let sessionEnds: string[];
let unsubscribe: () => void;

function guarded(body: Record<string, unknown>) {
  return accessValid
    ? HttpResponse.json({ success: true, data: body })
    : HttpResponse.json(
        { success: false, message: 'Token expired', status: 'error' },
        { status: 401 }
      );
}

beforeEach(() => {
  accessValid = true;
  refreshAnswer = 200;
  refreshCalls = 0;
  ledgerCalls = 0;
  sessionEnds = [];
  unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
  authSessionState.clear();
  client = createAppQueryClient();

  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => guarded({ user: player })),
    http.get(`${base}/api/v1/auth/verification-status`, () => guarded({ verified: true })),
    http.get(`${base}/api/v1/stable-ledger`, () => {
      ledgerCalls += 1;
      return guarded({ hay: 12 });
    }),
    http.post(`${base}/api/v1/stable-ledger/feed`, () => guarded({ fed: true })),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      refreshCalls += 1;
      const answer = refreshAnswer;
      await delay(20);
      if (answer === 'dropped') return HttpResponse.error();
      if (answer !== 200) {
        return HttpResponse.json(
          { success: false, message: 'renewal answer' },
          { status: answer, headers: answer === 429 ? { 'Retry-After': '30' } : {} }
        );
      }
      accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
});

afterEach(async () => {
  // The transport shares one renewal per tab, so a renewal still in flight here
  // (a signed-out page asks for the profile once more) would be joined by the
  // next test and give it this test's answer. Let it end first.
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  await refreshAccessToken();
  unsubscribe();
  client.clear();
});

function LoginProbe() {
  return <div data-testid="login-page">{JSON.stringify(useLocation().state ?? null)}</div>;
}

function StablePage() {
  const ledger = useQuery({
    queryKey: ['stable-ledger'],
    queryFn: () => apiClient.get<{ hay: number }>('/api/v1/stable-ledger'),
  });
  const feed = useMutation({
    mutationFn: () => apiClient.post('/api/v1/stable-ledger/feed', {}),
  });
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

function openStable() {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/stable?view=barn']}>
          <Routes>
            <Route path="/login" element={<LoginProbe />} />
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

const failureOf = (request: Promise<unknown>) =>
  request.then(
    () => null,
    (error: ApiError) => error
  );

const hiccups: [RefreshAnswer, number][] = [
  ['dropped', 0],
  [429, 429],
  [500, 500],
  [502, 502],
  [503, 503],
  // Nothing at that address (a proxy answering mid-deploy) is not a refusal either.
  [404, 503],
];
const refusals = [400, 401, 403];

describe('the transport: a renewal that could not be done', () => {
  it.each(hiccups)('refresh answers %s: the request fails as %i', async (answer, statusCode) => {
    accessValid = false;
    refreshAnswer = answer;

    const error = await failureOf(apiClient.get('/api/v1/stable-ledger'));

    expect(error).toMatchObject({ statusCode, renewalUnavailable: true });
    expect(isSessionExpiredError(error)).toBe(false);
    expect(isRenewalUnavailableError(error)).toBe(true);
    // One renewal and no replay: the transport itself never loops.
    expect(refreshCalls).toBe(1);
    expect(ledgerCalls).toBe(1);

    // The next request renews.
    refreshAnswer = 200;
    await expect(apiClient.get('/api/v1/stable-ledger')).resolves.toEqual({ hay: 12 });
    expect(refreshCalls).toBe(2);
  });

  it('carries the wait the server asked for on a 429', async () => {
    accessValid = false;
    refreshAnswer = 429;
    expect(await failureOf(apiClient.get('/api/v1/stable-ledger'))).toMatchObject({
      retryAfter: 30,
    });
  });

  it.each(refusals)('refresh answers %i: the sign-in is over', async (status) => {
    accessValid = false;
    refreshAnswer = status;

    const error = await failureOf(apiClient.get('/api/v1/stable-ledger'));

    expect(error).toMatchObject({ statusCode: 401, sessionExpired: true });
    expect(isSessionExpiredError(error)).toBe(true);
    expect(isRenewalUnavailableError(error)).toBe(false);
  });

  it('two requests at once share one renewal, and both hear that it could not be done', async () => {
    accessValid = false;
    refreshAnswer = 503;

    const errors = await Promise.all([
      failureOf(apiClient.get('/api/v1/stable-ledger')),
      failureOf(apiClient.get('/api/v1/auth/profile')),
    ]);

    expect(refreshCalls).toBe(1);
    expect(errors.map(isRenewalUnavailableError)).toEqual([true, true]);
  });
});

describe('a signed-in player on a page', () => {
  it.each(hiccups)('refresh answers %s: stays on the page, next click works', async (answer) => {
    openStable();
    await screen.findByText('hay 12');

    accessValid = false;
    refreshAnswer = answer;
    fireEvent.click(screen.getByRole('button', { name: 'feed' }));
    await waitFor(() => expect(screen.getByTestId('feed-status')).toHaveTextContent('error'));
    await act(async () => {
      await client.refetchQueries({ queryKey: ['profile'] });
    });

    expect(screen.getByTestId('stable-page')).toBeInTheDocument();
    expect(screen.getByText('hay 12')).toBeInTheDocument();
    expect(client.getQueryData(['profile'])).toEqual({ user: player });
    expect(sessionEnds).toEqual([]);

    refreshAnswer = 200;
    fireEvent.click(screen.getByRole('button', { name: 'feed' }));
    await waitFor(() => expect(screen.getByTestId('feed-status')).toHaveTextContent('success'));
  });

  it.each(refusals)('refresh answers %i: signed out once', async (status) => {
    openStable();
    await screen.findByText('hay 12');

    accessValid = false;
    refreshAnswer = status;
    await act(async () => {
      await Promise.all([
        client.refetchQueries({ queryKey: ['profile'] }),
        client.refetchQueries({ queryKey: ['stable-ledger'] }),
      ]);
    });

    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({ from: '/stable?view=barn' });
    expect(sessionEnds).toEqual(['expired']);
  });

  it('stops asking after the first try and three more', async () => {
    client.setDefaultOptions({
      queries: { ...client.getDefaultOptions().queries, retryDelay: 1 },
    });
    openStable();
    await screen.findByText('hay 12');

    accessValid = false;
    refreshAnswer = 503;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['stable-ledger'] });
    });
    expect(refreshCalls).toBe(4);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    expect(refreshCalls).toBe(4);
    expect(screen.getByTestId('stable-page')).toBeInTheDocument();
  });
});

describe('a page opened while the renewal cannot be done', () => {
  it.each(hiccups)(
    'refresh answers %s: no /login, and Try Again opens the page',
    async (answer) => {
      accessValid = false;
      refreshAnswer = answer;
      openStable();

      const tryAgain = await screen.findByRole('button', { name: 'Try Again' });
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stable-page')).not.toBeInTheDocument();

      refreshAnswer = 200;
      fireEvent.click(tryAgain);
      expect(await screen.findByText('hay 12')).toBeInTheDocument();
    }
  );

  it('goes to /login when Try Again is then refused', async () => {
    accessValid = false;
    refreshAnswer = 503;
    openStable();

    const tryAgain = await screen.findByRole('button', { name: 'Try Again' });
    refreshAnswer = 401;
    fireEvent.click(tryAgain);

    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({ from: '/stable?view=barn' });
  });
});
