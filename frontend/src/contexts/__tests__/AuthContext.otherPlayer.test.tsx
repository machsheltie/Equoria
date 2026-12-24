/**
 * An open page moves to the player who is signed in now, as soon as the browser
 * hears of it, and a signed-in player's own page is never disturbed (Equoria-111ea).
 *
 * Real AuthProvider, hooks, transport and app QueryClient; MSW answers the network.
 * jsdom cannot open another page: `location.assign` is watched instead, and that the
 * new page is the next player's is tests/e2e/two-players-one-browser.spec.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import { isAnotherPlayersPage } from '@/lib/keptPage';
import { createAppQueryClient } from '@/lib/queryClient';
import { endSession } from '@/lib/sessionEnd';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const nameKey = 'equoria:signedInPlayer';
const originalLocation = window.location;

let client: QueryClient;
/** Who the server says is signed in, or null. */
let signedIn: string | null;
let assign: ReturnType<typeof vi.fn>;

const isHidden = () => document.documentElement.dataset.hidePage === 'true';

function Coins() {
  const { user } = useAuth();
  return <p>{user ? `${user.username}'s page` : 'nobody'}</p>;
}

async function openPage() {
  const shown = signedIn ? `${signedIn}'s page` : 'nobody';
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Coins />
      </AuthProvider>
    </QueryClientProvider>
  );
  await screen.findByText(shown);
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

/** What another tab wrote, and the event it sends here; `written` if it comes late. */
function inAnotherTab(name: string | null, written = name) {
  if (name === null) localStorage.removeItem(nameKey);
  else localStorage.setItem(nameKey, name);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: nameKey, newValue: written }));
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  client = createAppQueryClient();
  signedIn = 'ada';
  assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, assign },
  });
  const refused = () => HttpResponse.json({ success: false }, { status: 401 });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      signedIn
        ? HttpResponse.json({
            success: true,
            data: { user: { id: signedIn, username: signedIn, email: 'a@example.com' } },
          })
        : refused()
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      signedIn ? HttpResponse.json({ success: true, data: { verified: true } }) : refused()
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, refused)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  endSession(client, 'expired'); // the next test's page starts with nobody
  delete document.documentElement.dataset.hidePage;
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('another player signed in in another tab', () => {
  it('the open page is hidden at once and the start page opens, once', async () => {
    await openPage();
    inAnotherTab('bea');
    expect(isHidden()).toBe(true);
    inAnotherTab('bea');
    expect(assign.mock.calls).toEqual([['/']]);
  });

  it('the hidden page is loaded again on Back, also for its own player', async () => {
    await openPage();
    inAnotherTab('bea');
    inAnotherTab('ada');
    expect(isAnotherPlayersPage(false)).toBe(true);
  });

  it('after the first one logged out there', async () => {
    await openPage();
    inAnotherTab(null);
    expect(isHidden()).toBe(false);
    inAnotherTab('bea');
    expect(isHidden()).toBe(true);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['', () => {}],
    [
      ', also when the browser lets nobody read its storage',
      () => {
        const blocked = () => {
          throw new DOMException('blocked', 'SecurityError');
        };
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
      },
    ],
  ])('no event came: the next profile read moves the page%s', async (_label, happens) => {
    await openPage();
    happens();
    signedIn = 'bea';
    await act(async () => client.refetchQueries({ queryKey: ['profile'] }));
    expect(isHidden()).toBe(true);
    expect(assign.mock.calls).toEqual([['/']]);
  });
});

describe('nothing happens to the page', () => {
  it.each([
    ['its own player signs in again', () => inAnotherTab('ada')],
    ['its player logs out in another tab', () => inAnotherTab(null)],
    ['an event arrives late and its player is back', () => inAnotherTab('ada', 'bea')],
    [
      'something else is stored',
      () =>
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'equoria:lastVisit', newValue: 'bea' })
        ),
    ],
  ])('%s', async (_label, happens) => {
    await openPage();
    happens();
    await act(async () => client.refetchQueries({ queryKey: ['profile'] }));
    expect(isHidden()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByText("ada's page")).toBeInTheDocument();
  });

  it('nobody is on it yet', async () => {
    signedIn = null;
    await openPage();
    inAnotherTab('bea');
    expect(isHidden()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
