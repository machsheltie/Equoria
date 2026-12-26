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

import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import { apiClient, refreshAccessToken } from '@/lib/http/apiClient';
import type { ApiError } from '@/lib/http/types';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import {
  forceLogoutStorageKey,
  isRenewalUnavailableError,
  isSessionExpiredError,
  subscribeSessionEnd,
} from '@/lib/sessionEnd';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { ComposeModal } from '@/pages/messages/ComposeModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'user-1', username: 'rider', email: 'rider@example.com', role: 'user' };

/** What POST /auth/refresh-token answers: an HTTP status, or a dropped connection. */
type RefreshAnswer = number | 'dropped';

let accessValid: boolean;
let refreshAnswer: RefreshAnswer;
/** What stands between the page and GET /auth/profile, before any sign-in check. */
let profileFault: RefreshAnswer | null;
/** The server's 403 to every request that carries a sign-in, or null. */
let forbidden: Record<string, unknown> | null;
let refreshCalls: number;
let profileCalls: number;
let loginVisits: number;
let ledgerCalls: number;
let client: QueryClient;
let sessionEnds: string[];
let unsubscribe: () => void;

function guarded(body: Record<string, unknown>) {
  if (accessValid && forbidden) return HttpResponse.json(forbidden, { status: 403 });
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
  profileFault = null;
  forbidden = null;
  refreshCalls = 0;
  profileCalls = 0;
  loginVisits = 0;
  ledgerCalls = 0;
  sessionEnds = [];
  unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
  authSessionState.clear();
  client = createAppQueryClient();

  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      profileCalls += 1;
      if (profileFault === 'dropped') return HttpResponse.error();
      if (profileFault !== null) {
        return HttpResponse.json(
          { success: false, message: 'profile answer' },
          { status: profileFault }
        );
      }
      return guarded({ user: player });
    }),
    http.get(`${base}/api/v1/auth/verification-status`, () => guarded({ verified: true })),
    http.get(`${base}/api/v1/stable-ledger`, () => {
      ledgerCalls += 1;
      return guarded({ hay: 12 });
    }),
    http.post(`${base}/api/v1/stable-ledger/feed`, () => guarded({ fed: true })),
    http.get(`${base}/api/v1/users/search`, () => guarded({ users: [] })),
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
  window.dispatchEvent(new Event('online'));
  // The transport shares one renewal per tab, so a renewal still in flight here
  // (a signed-out page asks for the profile once more) would be joined by the
  // next test and give it this test's answer. Let it end first.
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  await refreshAccessToken();
  unsubscribe();
  client.clear();
});

function LoginProbe() {
  // Counted in the same step that draws the page. A plain effect runs a moment later,
  // so a test that has just found the page could still read 0 (Equoria-rbbpl).
  useLayoutEffect(() => {
    loginVisits += 1;
  }, []);
  return <div data-testid="login-page">{JSON.stringify(useLocation().state ?? null)}</div>;
}

function AddressProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <button type="button" data-testid="address" onClick={() => navigate('/barn')}>
      {pathname + search}
    </button>
  );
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

function openStable(address = '/stable?view=barn') {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[address]}>
          <AddressProbe />
          <Routes>
            <Route path="/login" element={<LoginProbe />} />
            <Route
              path="/barn"
              element={
                <ProtectedRoute>
                  <div data-testid="barn-page" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/letters"
              element={
                <ProtectedRoute>
                  <ComposeModal onClose={() => {}} />
                </ProtectedRoute>
              }
            />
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

/** She looks at another tab and comes back: the profile is asked for again. */
const leaveAndReturn = () => {
  const state = vi.spyOn(document, 'visibilityState', 'get');
  for (const visibility of ['hidden', 'visible'] as const) {
    state.mockReturnValue(visibility);
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }
  state.mockRestore();
};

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

/** Owner ruling Q-DESK-1087: a short outage at a reload keeps her on the page. */
describe('a page opened while the profile itself cannot be read (Equoria-33ivq)', () => {
  it.each<RefreshAnswer>(['dropped', 429, 500, 502, 503, 504])(
    'profile answers %s: no /login, asked once, and Try Again opens the page',
    async (answer) => {
      profileFault = answer;
      openStable();

      const tryAgain = await screen.findByRole('button', { name: 'Try Again' });
      await act(async () => {
        await delay(100);
      });
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByTestId('address')).toHaveTextContent('/stable?view=barn');
      expect(screen.queryByTestId('stable-page')).not.toBeInTheDocument();
      expect(profileCalls).toBe(1);
      expect(refreshCalls).toBe(0);

      profileFault = null;
      fireEvent.click(tryAgain);
      expect(await screen.findByText('hay 12')).toBeInTheDocument();
      expect(screen.getByTestId('address')).toHaveTextContent('/stable?view=barn');
      expect(loginVisits).toBe(0);
    }
  );

  it.each([401, 403])('profile refused with %i: /login at once, no card', async (status) => {
    profileFault = status;
    refreshAnswer = 401;
    openStable();
    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({ from: '/stable?view=barn' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loginVisits).toBe(1);
  });

  it('an outage after the sign-in was refused does not bring the card', async () => {
    openStable();
    await screen.findByText('hay 12');
    await waitFor(() => expect(client.isFetching()).toBe(0));

    accessValid = false;
    refreshAnswer = 401;
    profileFault = 503;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['stable-ledger'] });
    });
    await screen.findByTestId('login-page');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(sessionEnds).toEqual(['expired']);

    fireEvent.click(screen.getByTestId('address'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('barn-page')).not.toBeInTheDocument();
    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
  });

  // The profile itself answers 401 and the renewal it needs meets the outage.
  it.each(hiccups)('a renewal answering %s after that does not bring it either', async (answer) => {
    openStable();
    await screen.findByText('hay 12');
    await waitFor(() => expect(client.isFetching()).toBe(0));

    accessValid = false;
    refreshAnswer = 401;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['stable-ledger'] });
    });
    await screen.findByTestId('login-page');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(sessionEnds).toEqual(['expired']);

    refreshAnswer = answer;
    const [profilesBefore, refreshesBefore] = [profileCalls, refreshCalls];
    await act(async () => leaveAndReturn());
    await waitFor(() => expect(refreshCalls).toBe(refreshesBefore + 1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(profileCalls).toBe(profilesBefore + 1);

    fireEvent.click(screen.getByTestId('address'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('barn-page')).not.toBeInTheDocument();
    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent('/login');
  });
});

describe('once the Try Again card is up', () => {
  type Outage = RefreshAnswer | 'offline';
  const outages: Outage[] = ['offline', 'dropped', 404, 429, 500, 503];
  const pressTryAgain = () => fireEvent.click(screen.getByRole('button', { name: /^Try/ }));
  const triggers: [string, () => void][] = [
    ['pressing Try Again', pressTryAgain],
    ['returning to the tab', leaveAndReturn],
  ];
  const cases = triggers.flatMap(([name, trigger]) =>
    outages.map((outage) => [name, outage, trigger] as const)
  );

  /** The card, reached the ordinary way: the page was opened and the renewal answered 503. */
  async function openCard() {
    accessValid = false;
    refreshAnswer = 503;
    openStable();
    const card = await screen.findByRole('alert');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    return card;
  }

  function begin(outage: Outage) {
    if (outage === 'offline') window.dispatchEvent(new Event('offline'));
    else profileFault = outage;
  }

  /** Do it, and let every request it causes end (none leaves an offline device). */
  async function settle(trigger: () => void, outage: Outage) {
    const before = profileCalls;
    await act(async () => trigger());
    if (outage !== 'offline') await waitFor(() => expect(profileCalls).toBe(before + 1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(async () => {
      await delay(60);
    });
    expect(profileCalls).toBe(outage === 'offline' ? before : before + 1);
  }

  async function expectStillThere(card: HTMLElement, outage: Outage) {
    // The very same card, not one put back after a spinner or a visit to /login.
    expect(screen.getByRole('alert')).toBe(card);
    if (outage === 'offline')
      await screen.findByRole('button', { name: 'Try Again' }, { timeout: 2000 });
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent('/stable?view=barn');
    expect(screen.queryByTestId('stable-page')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(player.username);
    expect(document.body).not.toHaveTextContent(player.email);
    expect(loginVisits).toBe(0);
  }

  it.each(cases)('%s while the profile meets %s keeps it', async (_name, outage, trigger) => {
    const card = await openCard();
    begin(outage);

    // Twice: the first answer replaces the error that put the card up.
    await settle(trigger, outage);
    await expectStillThere(card, outage);
    await settle(trigger, outage);
    await expectStillThere(card, outage);

    // Recovery: the same page opens, by itself when the device is online again.
    refreshAnswer = 200;
    profileFault = null;
    if (outage === 'offline') act(() => void window.dispatchEvent(new Event('online')));
    else act(trigger);
    expect(await screen.findByText('hay 12')).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent('/stable?view=barn');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loginVisits).toBe(0);
  });

  it('says it is trying while the request runs, and keeps the button in hand', async () => {
    const card = await openCard();
    const button = screen.getByRole('button', { name: 'Try Again' });
    button.focus();
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Trying Again...' })).toBe(button);
    await waitFor(() => expect(button).toHaveTextContent('Try Again'));
    expect(button).toHaveFocus();
    expect(screen.getByRole('alert')).toBe(card);
  });

  it('follows the player to another address of the game', async () => {
    await openCard();
    begin(503);
    await settle(pressTryAgain, 503);
    fireEvent.click(screen.getByTestId('address'));
    expect(screen.getByTestId('address')).toHaveTextContent('/barn');
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    expect(loginVisits).toBe(0);
  });

  it.each(refusals)('a renewal then refused with %i opens /login once', async (status) => {
    await openCard();
    begin('dropped');
    await settle(pressTryAgain, 'dropped');

    profileFault = null;
    refreshAnswer = status;
    pressTryAgain();
    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({
      from: '/stable?view=barn',
      message: 'Your session has expired. Please log in again.',
    });

    // The card does not come back on the login page's own requests.
    refreshAnswer = 503;
    await act(async () => leaveAndReturn());
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(loginVisits).toBe(1);
  });

  it.each([401, 403])('a profile then refused with %i opens /login once', async (status) => {
    await openCard();
    begin(503);
    await settle(pressTryAgain, 503);

    refreshAnswer = 200;
    profileFault = status;
    pressTryAgain();
    await screen.findByTestId('login-page');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(loginVisits).toBe(1);
  });

  it('signing out in another tab ends it, and it stays ended while the server is down', async () => {
    await openCard();
    begin(503);
    await settle(pressTryAgain, 503);

    act(
      () =>
        void window.dispatchEvent(
          new StorageEvent('storage', { key: forceLogoutStorageKey, newValue: '1' })
        )
    );
    const login = await screen.findByTestId('login-page');
    expect(login).toHaveTextContent('You were signed out in another tab.');
    await waitFor(() => expect(client.isFetching()).toBe(0));

    fireEvent.click(screen.getByTestId('address'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
  });
});

/** What backend/modules/staff conductEnforcementService standingRefusal sends. */
const accountRefusals = [
  {
    success: false,
    status: 'error',
    code: 'accountBanned',
    message: 'This account has been banned.',
  },
  {
    success: false,
    status: 'error',
    code: 'accountFrozen',
    message: 'Your account is frozen until January 2, 2027.',
    until: '2027-01-02T17:00:00.000Z',
  },
].map((body) => [body.code, body] as const);

/** Every other 403 a signed-in player can meet: about this request, not the account. */
const ordinaryRefusals = [
  'emailNotVerified',
  'invalidCsrfToken',
  'originNotAllowed',
  'noOriginBlocked',
  'staffCheckinRequired',
  'staffCapabilityRequired',
  'staffEmailUnverified',
  'staffFreshCodeInvalid',
  'staffTargetOwner',
  'forumPostingCooldown',
  'messageBlockedByRecipient',
  // About the browser, sent only to a sign-in or a sign-up.
  'accessBlocked',
  'accountLimitReached',
];

describe('staff end the account while a page is open', () => {
  const refetch = (key: string) => client.refetchQueries({ queryKey: [key] });
  const feed = () => fireEvent.click(screen.getByRole('button', { name: 'feed' }));
  const triggers: [string, () => unknown][] = [
    ['the profile is read again', () => refetch('profile')],
    ['another read', () => refetch('stable-ledger')],
    ['an action', feed],
    [
      'all of them at once',
      () => {
        feed();
        return Promise.all([
          refetch('profile'),
          refetch('stable-ledger'),
          refetch('verificationStatus'),
        ]);
      },
    ],
  ];
  const cases = accountRefusals.flatMap(([code, body]) =>
    triggers.map(([name, trigger]) => [code, name, body, trigger] as const)
  );

  it.each(cases)('%s, met by: %s: signed out once', async (_code, _name, body, trigger) => {
    openStable();
    await screen.findByText('hay 12');
    await waitFor(() => expect(client.isFetching()).toBe(0));

    forbidden = body;
    await act(async () => {
      await trigger();
    });

    // The very screen a refused renewal gives.
    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({
      from: '/stable?view=barn',
      message: 'Your session has expired. Please log in again.',
    });
    await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
    expect(client.getQueryData(['profile'])).toBeUndefined();
    expect(client.getQueryData(['stable-ledger'])).toBeUndefined();
    expect(screen.queryByText('hay 12')).not.toBeInTheDocument();

    // Left alone, nothing asks again and nobody is sent anywhere twice.
    const settled = profileCalls + ledgerCalls;
    await act(async () => {
      await delay(100);
    });
    expect(profileCalls + ledgerCalls).toBe(settled);
    expect(refreshCalls).toBe(0);
    expect(sessionEnds).toEqual(['expired']);
    expect(loginVisits).toBe(1);
  });

  it.each(accountRefusals)('%s, met by the search in a letter: signed out', async (_c, body) => {
    openStable('/letters');
    const search = await screen.findByPlaceholderText(/search by username/i);
    forbidden = body;
    fireEvent.change(search, { target: { value: 'ada' } });
    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
    expect(sessionEnds).toEqual(['expired']);
  });

  // AuthProvider sits above the pages and outlives them: it must let go of her too.
  it.each([...accountRefusals, ['a refused renewal', null] as const])(
    '%s, met by one read: going Back does not reopen a page of the game',
    async (_name, body) => {
      openStable();
      await screen.findByText('hay 12');
      await waitFor(() => expect(client.isFetching()).toBe(0));

      if (body) forbidden = body;
      else {
        accessValid = false;
        refreshAnswer = 401;
      }
      await act(async () => {
        await refetch('stable-ledger');
      });
      await screen.findByTestId('login-page');

      fireEvent.click(screen.getByTestId('address'));
      expect(screen.queryByTestId('barn-page')).not.toBeInTheDocument();
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(await screen.findByTestId('login-page')).toBeInTheDocument();
      expect(screen.queryByTestId('barn-page')).not.toBeInTheDocument();
      expect(sessionEnds).toEqual(['expired']);
    }
  );

  it.each(accountRefusals)('%s, met when the page opens: the same screen', async (_c, body) => {
    forbidden = body;
    openStable();
    const login = await screen.findByTestId('login-page');
    expect(JSON.parse(login.textContent || 'null')).toMatchObject({
      from: '/stable?view=barn',
      message: 'Your session has expired. Please log in again.',
    });
    expect(loginVisits).toBe(1);
  });

  it.each([...ordinaryRefusals, undefined])(
    'an ordinary 403 (%s) signs nobody out',
    async (code) => {
      openStable();
      await screen.findByText('hay 12');

      // The words alone decide nothing.
      forbidden = { success: false, code, message: 'This account has been banned.' };
      await act(async () => {
        await Promise.all(['profile', 'stable-ledger', 'verificationStatus'].map(refetch));
      });
      feed();
      await waitFor(() => expect(screen.getByTestId('feed-status')).toHaveTextContent('error'));

      expect(screen.getByText('hay 12')).toBeInTheDocument();
      expect(client.getQueryData(['profile'])).toEqual({ user: player });
      expect(sessionEnds).toEqual([]);
      expect(loginVisits).toBe(0);
    }
  );

  it.each(accountRefusals)(
    '%s, answered to a log-in with another account, leaves this one signed in',
    async (code, body) => {
      server.use(
        http.post(`${base}/api/v1/auth/login`, () => HttpResponse.json(body, { status: 403 }))
      );
      openStable();
      await screen.findByText('hay 12');

      const login = client.getMutationCache().build(client, {
        mutationFn: () => apiClient.post('/api/v1/auth/login', {}),
      });
      let error: unknown;
      await act(async () => {
        error = await failureOf(login.execute(undefined));
      });

      expect(error).toMatchObject({ statusCode: 403, code });
      expect(screen.getByText('hay 12')).toBeInTheDocument();
      expect(sessionEnds).toEqual([]);
    }
  );
});
