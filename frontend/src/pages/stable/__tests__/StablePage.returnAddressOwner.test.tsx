/**
 * The address to return to after signing in belongs to the player marked on the history
 * entry it was read from, not to whoever the tab showed last (Equoria-736ds).
 *
 * Real ProtectedRoute, AuthProvider, StablePage, LoginPage, hooks and API client; MSW
 * only at the HTTP boundary.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
} from 'react-router';
import { server } from '@/test/msw/server';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider } from '@/contexts/AuthContext';
import { useSessionGuard } from '@/hooks/useSessionGuard';
import { endSession } from '@/lib/sessionEnd';
import LoginPage from '@/pages/LoginPage';
import StablePage from '../StablePage';
import { horse } from './stablePageHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = (id: string, emailVerified = true) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified,
});

/** Who the server says is signed in; null once the session is over. */
let signedIn: string | null = 'playerA';
/** Who the next sign-in is. */
let nextPlayer = 'playerA';
let queries = new QueryClient();
let address = '';
let entryState: unknown = null;
let goTo: ReturnType<typeof useNavigate>;

function AddressBar() {
  const location = useLocation();
  address = location.pathname + location.search;
  entryState = location.state;
  goTo = useNavigate();
  return null;
}

const newQueries = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** A new document: the page before it is gone with all it was waiting for. */
function open(entries: InitialEntry[]) {
  cleanup();
  queries.clear();
  queries = newQueries();
  render(
    <QueryClientProvider client={queries}>
      <AuthProvider>
        <MemoryRouter initialEntries={entries}>
          <AddressBar />
          <Routes>
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <StablePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/horses/:id"
              element={
                <ProtectedRoute>
                  <p>A horse page</p>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

async function signIn(id: string) {
  nextPlayer = id;
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/email/i), 'rider@example.com');
  await user.type(screen.getByLabelText(/^password/i), 'Password1!pass');
  await user.click(screen.getByRole('button', { name: /sign in|log ?in|enter/i }));
  await waitFor(() => expect(address).not.toBe('/login'));
}

const sessionEnds = () =>
  act(async () => {
    signedIn = null;
    endSession(queries, 'expired');
  });

const returnAddress = () => entryState as { from?: string; fromPlayerId?: string } | null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  signedIn = 'playerA';
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      signedIn
        ? HttpResponse.json({ success: true, data: { user: player(signedIn) } })
        : HttpResponse.json({ message: 'Signed out' }, { status: 401 })
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, () =>
      HttpResponse.json({ message: 'Signed out' }, { status: 401 })
    ),
    http.post(`${base}/api/v1/auth/login`, () => {
      signedIn = nextPlayer;
      return HttpResponse.json({
        success: true,
        data: { status: 'authenticated', user: player(nextPlayer) },
      });
    }),
    http.get(`${base}/api/v1/horses`, () =>
      HttpResponse.json({
        success: true,
        data: [horse(40, 'Horse 40')],
        pageInfo: { hasMore: false },
      })
    ),
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 3, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
});

afterEach(() => {
  cleanup();
  queries.clear();
});

describe('whose page the return address is', () => {
  it("Back to an earlier player's search while signed out opens the plain stable", async () => {
    open(['/?search=40']);
    await waitFor(() => expect(entryState).toMatchObject({ rosterOwner: 'playerA' }));
    const entryOfA = { pathname: '/', search: '?search=40', state: entryState };

    // A logs out; B signs in, then logs out too.
    signedIn = null;
    open(['/login']);
    await signIn('playerB');
    await waitFor(() => expect(sessionStorage.getItem('equoria:rosterOwner')).toBe('playerB'));

    signedIn = null;
    open([entryOfA, '/login']);
    await screen.findByLabelText(/email/i);
    await act(async () => void goTo(-1));
    await waitFor(() => expect(returnAddress()?.from).toBe('/?search=40'));
    await signIn('playerB');

    expect(address).toBe('/');
    expect(await screen.findByRole('searchbox')).toHaveValue('');
  });

  it('a session that ends on an entry marked as another player names that player', async () => {
    signedIn = 'playerB';
    open([{ pathname: '/horses/1', state: { rosterOwner: 'playerA' } }]);
    await screen.findByText('A horse page');
    await waitFor(() => expect(sessionStorage.getItem('equoria:rosterOwner')).toBe('playerB'));

    await sessionEnds();

    await waitFor(() => expect(address).toBe('/login'));
    expect(returnAddress()).toMatchObject({ from: '/horses/1', fromPlayerId: 'playerA' });
  });

  it('an unverified player is sent to verify with the marked player named', async () => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerB');
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player('playerB', false) } })
      )
    );
    queries = newQueries();
    const { result } = renderHook(() => useSessionGuard({ requireEmailVerification: true }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queries}>
          <AuthProvider>
            <MemoryRouter initialEntries={[{ pathname: '/', state: { rosterOwner: 'playerA' } }]}>
              {children}
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      ),
    });

    await waitFor(() => expect(result.current.redirectPath).toBe('/verify-email'));
    expect(result.current.redirectState?.fromPlayerId).toBe('playerA');
  });

  it('a player whose session ran out returns to their own search', async () => {
    open(['/?search=40']);
    await waitFor(() => expect(entryState).toMatchObject({ rosterOwner: 'playerA' }));

    await sessionEnds();
    await waitFor(() => expect(address).toBe('/login'));
    await signIn('playerA');

    expect(address).toBe('/?search=40');
    expect(await screen.findByRole('searchbox')).toHaveValue('40');
  });

  it('a page with no mark is returned to by the same player', async () => {
    open(['/horses/1']);
    await screen.findByText('A horse page');
    await waitFor(() => expect(sessionStorage.getItem('equoria:rosterOwner')).toBe('playerA'));

    await sessionEnds();
    await waitFor(() => expect(address).toBe('/login'));
    expect(returnAddress()).toMatchObject({ fromPlayerId: 'playerA' });
    await signIn('playerA');

    expect(address).toBe('/horses/1');
  });
});
