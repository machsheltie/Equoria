/**
 * The login page tells a player that she was signed out (Equoria-0rp5v, Q-DESK-1125):
 * one sentence for every end she did not ask for herself, and none on any other visit.
 *
 * Real LoginPage, AuthProvider, ProtectedRoute, app QueryClient and transport; MSW
 * answers the network. jsdom has one tab: another tab is what it leaves in storage and
 * the event the browser sends about it.
 */

import { lazy, Suspense } from 'react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useQuery, type QueryClient } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import { apiClient } from '@/lib/http/apiClient';
import { signedInKey } from '@/lib/keptPage';
import { pendingSignOut } from '@/lib/pendingSignOut';
import { createAppQueryClient } from '@/lib/queryClient';
import { rosterOwner } from '@/lib/rosterPlace';
import { forceLogoutStorageKey } from '@/lib/sessionEnd';
import LoginPage from '../LoginPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const sentence = 'You were signed out. Log in to keep playing.';
const player = { id: 'ada', username: 'ada', email: 'ada@example.com', role: 'user' };
const page = window.location;

type Answer = () => Response | Promise<Response>;
const ok = (data: Record<string, unknown> = {}) => HttpResponse.json({ success: true, data });
const refusal = (status: number, code?: string) =>
  HttpResponse.json({ success: false, message: 'server words', code }, { status });

/** What the server says to every request that carries a sign-in, or null: signed in. */
let refused: Answer | null;
let login: Answer;
let logout: Answer;
let profileRefusals: number;
/** Runs before a profile request is answered. */
let beforeProfile: () => void | Promise<void>;
/** Where the page was sent by a full page load. */
let sentTo: string[];
let letGo: (() => void)[];
let client: QueryClient;

const guarded = (data: Record<string, unknown>) => (refused ? refused() : ok(data));
/** Resolves only on `letGo`. */
const hold = () => new Promise<void>((resolve) => letGo.push(resolve));
const releaseAll = () => letGo.splice(0).forEach((go) => go());
const expired = () => refusal(401);

function StablePage() {
  const { logout: pressLogOut } = useAuth();
  const ledger = useQuery({
    queryKey: ['stable-ledger'],
    queryFn: () => apiClient.get<{ hay: number }>('/api/v1/stable-ledger'),
  });
  return (
    <main>
      <p>hay {ledger.data?.hay ?? '-'}</p>
      <button type="button" onClick={() => void ledger.refetch()}>
        Count the hay
      </button>
      <button type="button" onClick={pressLogOut}>
        Log out
      </button>
    </main>
  );
}

/** The game opened at /stable, as after a page load: a new client, a new router. */
function openStable(Login: ComponentType = LoginPage) {
  window.history.replaceState(null, '', '/stable');
  client = createAppQueryClient();
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<p>opening</p>}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route
                path="/stable"
                element={
                  <ProtectedRoute>
                    <StablePage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
async function play(Login?: ComponentType) {
  openStable(Login);
  await screen.findByText('hay 12');
}
const countTheHay = () => fireEvent.click(screen.getByRole('button', { name: 'Count the hay' }));
const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));

const reason = () => screen.queryByText(sentence);
/** The login page is up and nothing more is on its way to change it. */
async function onLoginPage() {
  await screen.findByRole('heading', { name: 'Welcome Back' });
  await settled();
}
/** The page draws the status element empty and fills it in the next step: wait for the words. */
async function expectReason() {
  await onLoginPage();
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(sentence));
}
async function expectNoReason() {
  await onLoginPage();
  expect(reason()).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
}

function submitLogin() {
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: player.email } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'SecurePass123' } });
  fireEvent.click(screen.getByRole('button', { name: /^enter$/i }));
}

/** jsdom cannot open another page: the addresses it is sent to are collected. */
function collectPageLoads() {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() {
        return page.href;
      },
      set href(address: string) {
        sentTo.push(address);
      },
      get pathname() {
        return page.pathname;
      },
      get search() {
        return page.search;
      },
      get hash() {
        return page.hash;
      },
      origin: page.origin,
      assign: (address: string) => void sentTo.push(address),
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  refused = null;
  login = expired;
  logout = () => {
    refused = expired;
    return ok({ message: 'bye' });
  };
  profileRefusals = 0;
  beforeProfile = () => {};
  sentTo = [];
  letGo = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      await beforeProfile();
      if (refused) profileRefusals += 1;
      return guarded({ user: player });
    }),
    http.get(`${base}/api/v1/auth/verification-status`, () => guarded({ verified: true })),
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'c' })),
    http.get(`${base}/api/v1/stable-ledger`, () => guarded({ hay: 12 })),
    http.post(`${base}/api/v1/auth/refresh-token`, expired),
    http.post(`${base}/api/v1/auth/login`, () => login()),
    http.post(`${base}/api/v1/auth/logout`, () => logout())
  );
});

afterEach(async () => {
  await act(async () => {
    releaseAll();
    await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  });
  cleanup();
  client.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: page });
  window.history.replaceState(null, '', '/');
});

describe('she was signed out', () => {
  it('her sign-in ran out during play', async () => {
    await play();
    refused = expired;
    countTheHay();
    await expectReason();
    // One sentence for every case: the words the redirect carries are not shown.
    expect(document.body).not.toHaveTextContent(/session|expired|server words/i);
  });

  it('staff stopped the account during play', async () => {
    await play();
    refused = () => refusal(403, 'accountBanned');
    countTheHay();
    await expectReason();
  });

  it('the password was changed in another tab', async () => {
    await play();
    refused = expired;
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: forceLogoutStorageKey, newValue: '1' })
      );
    });
    await expectReason();
    expect(document.body).not.toHaveTextContent(/another tab/i);
  });

  it('she comes back after days: the browser still names her, the renewal is refused', async () => {
    localStorage.setItem(signedInKey, player.id);
    refused = expired;
    openStable();
    await expectReason();
  });

  it('the login page arrives after a second refusal has redirected again', async () => {
    // App loads the page on demand, and the router keeps the old one up until it is there.
    const arrives = hold();
    await play(lazy(() => arrives.then(() => ({ default: LoginPage }))));
    refused = expired;
    countTheHay();
    await waitFor(() => expect(profileRefusals).toBe(1));
    await settled();
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByRole('heading', { name: 'Welcome Back' })).toBeNull();

    await act(async () => releaseAll());
    await expectReason();
  });

  it('another tab removes the name while this one is still asking', async () => {
    localStorage.setItem(signedInKey, player.id);
    refused = expired;
    beforeProfile = () => localStorage.removeItem(signedInKey);
    openStable();
    await expectReason();
    expect(profileRefusals).toBe(2);
  });

  it('the status element is on the page before its words, so they are announced', async () => {
    localStorage.setItem(signedInKey, player.id);
    refused = expired;
    const filled: Node[] = [];
    const observer = new MutationObserver((records) =>
      records.forEach(({ target }) => {
        const element = target instanceof Element ? target : target.parentElement;
        if (element?.getAttribute('role') === 'status') filled.push(element);
      })
    );
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    openStable();
    await expectReason();
    observer.disconnect();
    expect(filled).toContain(screen.getByRole('status'));
  });
});

describe('any other visit', () => {
  it('never signed in, opens a page of the game', async () => {
    refused = expired;
    openStable();
    await expectNoReason();
  });

  it('logged out, then opens a page of the game', async () => {
    collectPageLoads();
    await play();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    cleanup();

    openStable();
    await expectNoReason();
    // The tab still knows whose stable it showed: that is no word that she was signed out.
    expect(rosterOwner()).toBe(player.id);
  });

  it('a request is refused while her own log-out is under way', async () => {
    collectPageLoads();
    await play();
    logout = async () => {
      await hold();
      return ok({ message: 'bye' });
    };
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(letGo).toHaveLength(1));
    expect(pendingSignOut()?.state).toBe('asked');
    refused = expired;
    countTheHay();
    await expectNoReason();
  });

  it('the server is away: no login page, no sentence', async () => {
    localStorage.setItem(signedInKey, player.id);
    refused = () => refusal(503);
    openStable();
    expect(await screen.findByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    expect(reason()).toBeNull();
  });
});

describe('once she tries to log in', () => {
  beforeEach(async () => {
    localStorage.setItem(signedInKey, player.id);
    refused = expired;
    openStable();
    await expectReason();
  });

  it('a wrong password: only the error, and the sentence stays away during the next try', async () => {
    submitLogin();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reason()).toBeNull();

    login = async () => {
      await hold();
      return expired();
    };
    submitLogin();
    await waitFor(() => expect(letGo).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Entering…' })).toBeInTheDocument();
    expect(reason()).toBeNull();
  });

  it('the emailed code, then back to sign in', async () => {
    login = () =>
      HttpResponse.json(
        { success: true, data: { codeRequired: true, challengeToken: 'challenge-1' } },
        { status: 202 }
      );
    submitLogin();
    fireEvent.click(await screen.findByRole('button', { name: 'Back to Sign In' }));
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
