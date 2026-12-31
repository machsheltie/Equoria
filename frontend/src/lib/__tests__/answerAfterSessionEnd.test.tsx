/**
 * An answer to a coin action that comes after the sign-in ended on an open page
 * (Equoria-k6d3c). The page is not loaded anew then, so the next player signs in on the
 * same document while the answer is still on its way.
 *
 * Real pages, hooks, transport, app QueryClient, AuthProvider and ProtectedRoute; MSW
 * answers the network. The Bank's pay, a groom's pay and an old ban are covered in
 * lib/http/__tests__/requestBelongsToPlayer.test.tsx.
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { RingPanel } from '@/components/marketplace/RingPanel';
import { saleHorse } from '@/components/marketplace/__tests__/saleCatalogHarness';
import RiderList from '@/components/rider/RiderList';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useLogin } from '@/hooks/useAuth';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { endSession, subscribeSessionEnd } from '@/lib/sessionEnd';
import TackShopPage from '@/pages/TackShopPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
/** Only ever in the late answer to the first player's action. */
const lateBalance = 777_777;

const beauty = saleHorse({ name: 'Elegant Beauty' });
const saddle = {
  id: 'dressage-saddle',
  category: 'saddle',
  name: 'Dressage Saddle',
  description: 'A saddle made for Dressage.',
  cost: 500,
  tier: 'quality',
  disciplines: ['Dressage'],
};
const rider = {
  id: 41,
  firstName: 'Tess',
  lastName: 'Vane',
  name: 'Tess Vane',
  personality: 'methodical',
  personalityLabel: 'Methodical',
  starLevel: 'novice',
  weeklyRate: 200,
  bio: 'Steady in the saddle.',
};

let client: QueryClient;
let signedIn: string | null;
let coins: Record<string, number>;
/** What the server answers when a sign-in is to be renewed. */
let renewal: () => Response;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = () => HttpResponse.json({ success: false }, { status: 401 });
const userOf = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  money: coins[id],
  role: 'user',
});

interface CoinAction {
  path: string;
  /** Where it is sent. */
  url: string;
  button: () => Promise<HTMLElement>;
  done: () => Response;
}

const buyHorse: CoinAction = {
  path: '/ring',
  url: `${base}/api/v1/marketplace/buy/${beauty.id}`,
  button: () => screen.findByRole('button', { name: 'Buy for 3,250 EQ' }),
  done: () =>
    ok({
      horseName: beauty.name,
      salePrice: 3250,
      sellerUsername: 'Alder Hollow',
      saleId: 1,
      newBalance: lateBalance,
    }),
};
const buyTack: CoinAction = {
  path: '/tack',
  url: `${base}/api/v1/tack-shop/purchase`,
  button: () => screen.findByTestId(`buy-${saddle.id}`),
  done: () => ok({ item: saddle, remainingMoney: lateBalance }),
};
const hireRider: CoinAction = {
  path: '/riders',
  url: `${base}/api/v1/riders/free-agents/hire`,
  button: () => screen.findByTestId(`returning-rider-${rider.id}-hire`),
  done: () => ok({ rider, cost: 200, remainingMoney: lateBalance }),
};

/** The answer to an action, kept waiting until `release`. */
function holdAnswer(url: string, answer: (_tries: number) => Response) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let arrive = () => {};
  const asked = new Promise<void>((resolve) => (arrive = resolve));
  /** Whose name each try carried. */
  const names: (string | null)[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      names.push(request.headers.get('X-Equoria-Player'));
      arrive();
      await released;
      return answer(names.length);
    })
  );
  return { asked, release, names };
}

function LogIn() {
  const login = useLogin();
  const navigate = useNavigate();
  const enter = (email: string, path: string) =>
    login.mutate({ email, password: 'x' }, { onSuccess: () => void navigate(path) });
  return (
    <>
      <p>Log In</p>
      {['ada', 'bea'].flatMap((id) =>
        [buyHorse, buyTack, hireRider].map(({ path }) => (
          <button key={id + path} type="button" onClick={() => enter(id, path)}>
            {`Enter ${path} as ${id}`}
          </button>
        ))
      )}
    </>
  );
}

function Ring() {
  return (
    <RingPanel horse={beauty} isStarred={false} onStar={() => {}} onPurchased={() => undefined} />
  );
}

/** What stands on every page: whose it is, her coins, and a read the server may refuse. */
function Page({ children }: { children: ReactNode }) {
  const { user, refetchProfile } = useAuth();
  return (
    <ProtectedRoute>
      <p data-testid="top">
        {user?.username}: {user?.money}
      </p>
      <button type="button" onClick={() => void refetchProfile()}>
        Look again
      </button>
      {children}
    </ProtectedRoute>
  );
}

const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
/** Time for an answer to arrive and be used. */
const aMoment = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 80)));
const pressNamed = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/**
 * Every change from now on to what the page keeps. All of them, because the read that
 * follows a purchase soon puts a wrong balance right again.
 */
function watchChanges() {
  const changes: unknown[] = [];
  client.getQueryCache().subscribe(({ type, query }) => {
    if (type === 'added' || type === 'updated') changes.push([query.queryKey, query.state.data]);
  });
  return changes;
}

async function open(path: string) {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<LogIn />} />
            <Route
              path={buyHorse.path}
              element={
                <Page>
                  <Ring />
                </Page>
              }
            />
            <Route
              path={buyTack.path}
              element={
                <Page>
                  <TackShopPage />
                </Page>
              }
            />
            <Route
              path={hireRider.path}
              element={
                <Page>
                  <RiderList />
                </Page>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.getByTestId('top')).toHaveTextContent(`ada: ${coins.ada}`));
  await settled();
}

/** Ada presses, her sign-in runs out on another request, and `next` signs in there. */
async function pressThenSignIn(
  { path, url, button, done }: CoinAction,
  next: string,
  answer: (_tries: number) => Response = done
) {
  await open(path);
  const late = holdAnswer(url, answer);
  fireEvent.click(await button());
  await late.asked;

  signedIn = null;
  pressNamed('Look again');
  await screen.findByText('Log In');
  pressNamed(`Enter ${path} as ${next}`);
  await waitFor(() => expect(screen.getByTestId('top')).toHaveTextContent(next));
  await button();
  await settled();
  return late;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  client = createAppQueryClient();
  signedIn = 'ada';
  coins = { ada: 10_000, bea: 5_000 };
  renewal = refused;
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      signedIn ? ok({ user: userOf(signedIn) }) : refused()
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      signedIn ? ok({ verified: true }) : refused()
    ),
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'token' })),
    http.post(`${base}/api/v1/auth/refresh-token`, () => renewal()),
    http.post(`${base}/api/v1/auth/login`, async ({ request }) => {
      signedIn = ((await request.json()) as { email: string }).email;
      return ok({ user: userOf(signedIn) });
    }),
    http.get(`${base}/api/v1/tack-shop/inventory`, () =>
      ok({
        items: [saddle],
        categories: { saddle: [saddle] },
        categoryDisplayNames: { saddle: 'Saddles' },
      })
    ),
    http.get(`${base}/api/v1/riders/free-agents`, () => ok({ riders: [rider], total: 1 }))
  );
});

afterEach(async () => {
  cleanup();
  endSession(client, 'expired'); // the next test's page starts with nobody
  await settled();
});

describe('the answer to a coin action of a player whose sign-in ended', () => {
  it.each([
    ['a horse bought', buyHorse],
    ['tack bought', buyTack],
    ['a rider hired', hireRider],
  ])('%s: nothing on the next player’s page changes', async (_label, action) => {
    const late = await pressThenSignIn(action, 'bea');
    const changes = watchChanges();

    late.release();
    await aMoment();

    expect(changes).toEqual([]);
    expect(screen.getByTestId('top')).toHaveTextContent('bea: 5000');
    expect(late.names).toEqual(['ada']);
  });

  it('a refused purchase: the horse is not off sale for the next player', async () => {
    const late = await pressThenSignIn(buyHorse, 'bea', () =>
      HttpResponse.json(
        { success: false, message: 'Horse is not for sale', code: 'notForSale' },
        { status: 400 }
      )
    );
    const changes = watchChanges();

    late.release();
    await aMoment();

    expect(changes).toEqual([]);
    expect(await buyHorse.button()).toBeEnabled();
  });

  it.each([
    ['the renewal is refused', refused, ['ada']],
    ['the next player’s sign-in is renewed', () => ok({ rotated: true }), ['ada', 'ada']],
  ])('an old 401 does not end the next player’s sign-in: %s', async (_label, answer, names) => {
    // Sent again with the next player's cookies, it still names the first one.
    const late = await pressThenSignIn(buyHorse, 'bea', (tries) =>
      tries === 1
        ? refused()
        : HttpResponse.json({ success: false, code: 'differentPlayer' }, { status: 409 })
    );
    renewal = answer;
    const ended = vi.fn();
    const unsubscribe = subscribeSessionEnd(ended);

    late.release();
    await waitFor(() => expect(late.names).toEqual(names));
    await aMoment();
    unsubscribe();

    expect(ended).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.hidePage).toBeUndefined();
    expect(screen.queryByText('Log In')).not.toBeInTheDocument();
    expect(client.getQueryData(['profile'])).toEqual({ user: userOf('bea') });
  });

  it('the same player signed in again: her balance is read again and right', async () => {
    const late = await pressThenSignIn(buyHorse, 'ada');
    coins.ada = 6_750;

    late.release();

    await waitFor(() => expect(screen.getByTestId('top')).toHaveTextContent('ada: 6750'));
    await settled();
    expect(screen.getByTestId('top')).toHaveTextContent('ada: 6750');
  });
});
