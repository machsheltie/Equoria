/**
 * A page the browser kept whole and brings back (Equoria-qzsgh): hidden and
 * loaded again unless its own player is still the one signed in.
 *
 * Real check, transport, app QueryClient, AuthProvider and ProtectedRoute; MSW
 * answers the network. This test page cannot be kept or loaded again, so the
 * event is sent by hand and "loaded again" is not seen here: that, and that
 * nothing hidden can be read, is tests/e2e/kept-page-after-sign-out.spec.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { endSession } from '@/lib/sessionEnd';
import { KeptPageCheck } from './KeptPageCheck';
import { ProtectedRoute } from './ProtectedRoute';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const profileOf = (id: string) =>
  HttpResponse.json({
    success: true,
    data: { user: { id, username: id, email: `${id}@example.com`, role: 'user' } },
  });

const noSignIn = () => HttpResponse.json({ success: false }, { status: 401 });

/** What the server says to GET /auth/profile, and how often it was asked. */
let profileAnswer: () => Response | Promise<Response>;
let profileCalls: number;
let logoutAnswer: () => Response | Promise<Response>;
let client: QueryClient;

/** Where the browser and this tab keep who is signed in. */
const inBrowser = () => localStorage.getItem('equoria:signedInPlayer');
const signInElsewhere = (id: string) => localStorage.setItem('equoria:signedInPlayer', id);

const isHidden = () => document.documentElement.dataset.hidePage === 'true';

/** The browser shows this page: `kept` whole, or loaded in the ordinary way. */
function show(kept = true) {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: kept });
  window.dispatchEvent(event);
}
const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));

function BankPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <>
      <p>{user?.username}&apos;s Bank</p>
      <button type="button" onClick={logout}>
        Log out
      </button>
      <button type="button" onClick={() => navigate('/bank/pay')}>
        Pay
      </button>
    </>
  );
}

async function openBank() {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/bank']}>
          <KeptPageCheck />
          <Routes>
            <Route path="/login" element={<p>Log In</p>} />
            <Route
              path="/bank/*"
              element={
                <ProtectedRoute>
                  <BankPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await screen.findByText("ada's Bank");
  await settled();
  profileCalls = 0;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  client = createAppQueryClient();
  profileAnswer = () => profileOf('ada');
  profileCalls = 0;
  logoutAnswer = () => HttpResponse.json({ success: true, data: { message: 'Logged out' } });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      profileCalls += 1;
      return profileAnswer();
    }),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      HttpResponse.json({ success: true, data: { verified: true } })
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, noSignIn),
    http.post(`${base}/api/v1/auth/logout`, () => logoutAnswer())
  );
});

afterEach(async () => {
  await settled();
  profileAnswer = noSignIn;
  act(() => endSession(client, 'expired')); // the next test's page starts with nobody
  await settled();
  client.clear();
});

describe('a kept page whose player is gone is hidden before anything is drawn', () => {
  const gone: [string, () => unknown][] = [
    ['another player signed in in another tab', () => signInElsewhere('bea')],
    [
      'another player signed in in this tab',
      () => sessionStorage.setItem('equoria:rosterOwner', 'bea'),
    ],
    ['she signed out in another tab', () => localStorage.removeItem('equoria:signedInPlayer')],
    [
      'the browser lets nobody read its storage',
      () =>
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
          throw new DOMException('blocked', 'SecurityError');
        }),
    ],
  ];
  it.each(gone)('%s', async (_name, happens) => {
    await openBank();
    happens();
    // No waiting and no act(): it must be hidden when the event returns.
    show();
    expect(isHidden()).toBe(true);
    vi.restoreAllMocks();
    // A move inside the page while it waits to be loaded again.
    fireEvent.click(screen.getByRole('button', { name: 'Pay' }));
    expect(isHidden()).toBe(true);
  });

  it('she logged out on it, also when she has signed in again since', async () => {
    await openBank();
    profileAnswer = noSignIn;
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(inBrowser()).toBeNull());
    signInElsewhere('ada');
    show();
    expect(isHidden()).toBe(true);
  });
});

it('Log Out was pressed and has not been answered: hidden (Equoria-vsjlv)', async () => {
  await openBank();
  let answer = () => {};
  const out = new Promise<void>((resolve) => (answer = resolve));
  logoutAnswer = async () => {
    await out;
    return HttpResponse.json({ success: true, data: { message: 'Logged out' } });
  };
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await waitFor(() => expect(client.isMutating()).toBe(1));
  show();
  expect(isHidden()).toBe(true);
  profileAnswer = noSignIn;
  answer();
  await waitFor(() => expect(client.isMutating()).toBe(0));
});

it('a page that met another player while she was still on it is hidden, also for them', async () => {
  await openBank();
  profileAnswer = () => profileOf('bea');
  await act(async () => client.refetchQueries({ queryKey: ['profile'] }));
  await act(async () => client.refetchQueries({ queryKey: ['profile'] }));
  expect(inBrowser()).toBe('bea');
  show();
  expect(isHidden()).toBe(true);
});

describe('a kept page whose player is still signed in', () => {
  it('stays as it is, and asks the server once', async () => {
    await openBank();
    show();
    expect(isHidden()).toBe(false);
    await waitFor(() => expect(profileCalls).toBe(1));
    await settled();
    expect(isHidden()).toBe(false);
    expect(screen.getByText("ada's Bank")).toBeInTheDocument();
  });

  it.each([
    ['dropped connection', () => HttpResponse.error()],
    ['503', () => HttpResponse.json({ success: false }, { status: 503 })],
    ['429', () => HttpResponse.json({ success: false }, { status: 429 })],
  ])('%s: she keeps her page and her sign-in', async (_name, answer) => {
    await openBank();
    profileAnswer = answer;
    show();
    await waitFor(() => expect(profileCalls).toBe(1));
    await settled();
    expect(isHidden()).toBe(false);
    expect(screen.getByText("ada's Bank")).toBeInTheDocument();
    expect(inBrowser()).toBe('ada');
  });

  it('a ban the server tells of only now signs her out', async () => {
    await openBank();
    profileAnswer = () =>
      HttpResponse.json(
        { success: false, code: 'accountBanned', message: 'This account has been banned.' },
        { status: 403 }
      );
    show();
    expect(await screen.findByText('Log In')).toBeInTheDocument();
    expect(screen.queryByText("ada's Bank")).not.toBeInTheDocument();
    expect(inBrowser()).toBeNull();
  });

  it('the server names another player: hidden', async () => {
    await openBank();
    profileAnswer = () => profileOf('bea');
    show();
    await waitFor(() => expect(isHidden()).toBe(true));
  });
});

it('a page loaded in the ordinary way is left alone', async () => {
  await openBank();
  signInElsewhere('bea');
  show(false);
  expect(isHidden()).toBe(false);
  expect(profileCalls).toBe(0);
});

it('an answer for her that arrives after she was signed out does not name her again', async () => {
  await openBank();
  let answer = () => {};
  profileAnswer = async () => {
    await new Promise<void>((resolve) => (answer = resolve));
    return profileOf('ada');
  };
  void client.refetchQueries({ queryKey: ['profile'] });
  await waitFor(() => expect(profileCalls).toBe(1));
  profileAnswer = noSignIn;
  await act(async () => endSession(client, 'expired'));
  signInElsewhere('bea');
  await act(async () => {
    answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(inBrowser()).toBe('bea');
});
