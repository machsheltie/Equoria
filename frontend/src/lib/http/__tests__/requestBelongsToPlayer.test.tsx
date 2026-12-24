/**
 * A request belongs to the player whose page sent it (Equoria-111ea): it names her,
 * and its answer is never given to a page that is somebody else's by then.
 *
 * Real transport, hooks, app QueryClient, AuthProvider and ProtectedRoute; MSW
 * answers the network.
 *
 * Equoria-6ylxn.2 (old contract: Pay Groom sent no amount): it now sends `price`, the
 * amount its button shows. Only that input changed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useEquipItem } from '@/hooks/api/useInventory';
import { staffPayKeys, usePayGroom } from '@/hooks/api/useStaffPay';
import { useLogin, useRegister } from '@/hooks/useAuth';
import authSessionState from '@/lib/authSessionState';
import { apiClient } from '@/lib/http/apiClient';
import { noteSignedIn } from '@/lib/keptPage';
import { createAppQueryClient } from '@/lib/queryClient';
import { endSession, subscribeSessionEnd } from '@/lib/sessionEnd';
import BankPage from '@/pages/BankPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const originalLocation = window.location;
const coins: Record<string, number> = { ada: 1_000, bea: 50 };
/** Only ever in the late answer to the first player's action. */
const lateBalance = 777_777;

let client: QueryClient;
let signedIn: string | null;
let assign: ReturnType<typeof vi.fn>;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = () => HttpResponse.json({ success: false }, { status: 401 });
const userOf = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  money: coins[id],
  role: 'user',
});

/** The server's answer to an address, kept waiting until `release`. */
function holdAnswer(path: string, answer: () => Response) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let arrive = () => {};
  const asked = new Promise<void>((resolve) => (arrive = resolve));
  server.use(
    http.post(`${base}${path}`, async () => {
      arrive();
      await released;
      return answer();
    })
  );
  return { asked, release };
}

/** Every balance the page's player is given from now on. */
function watchBalance() {
  const seen: (number | undefined)[] = [];
  client.getQueryCache().subscribe(({ query }) => {
    if (query.queryKey[0] !== 'profile') return;
    seen.push((query.state.data as { user?: { money?: number } } | undefined)?.user?.money);
  });
  return seen;
}

function Actions() {
  const { user } = useAuth();
  const pay = usePayGroom();
  const equip = useEquipItem();
  return (
    <>
      <p>{user?.username}&apos;s page</p>
      <button type="button" onClick={() => pay.mutate({ groomId: 7, price: 300 })}>
        Pay groom
      </button>
      <button type="button" onClick={() => equip.mutate({ inventoryItemId: 'saddle', horseId: 1 })}>
        Equip
      </button>
    </>
  );
}

/** The two ways to sign in, and the address to go back to afterwards. */
function SignIn() {
  const login = useLogin();
  const register = useRegister();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const enter = (email: string) => login.mutate({ email, password: 'x' });
  return (
    <>
      <p>Log In, then {from}</p>
      <p data-testid="login">{login.status}</p>
      <p data-testid="register">{register.status}</p>
      <button type="button" onClick={() => enter('ada')}>
        Enter as ada
      </button>
      <button type="button" onClick={() => enter('bea')}>
        Enter as bea
      </button>
      <button
        type="button"
        onClick={() => register.mutate({ username: 'bea', email: 'bea', password: 'x' })}
      >
        Join as bea
      </button>
    </>
  );
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
/** Time for an answer to arrive and be used. */
const aMoment = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

async function open(path: string) {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[{ pathname: path, state: { from: '/foals/3' } }]}>
          <Routes>
            <Route path="/login" element={<SignIn />} />
            <Route
              path="/bank"
              element={
                <ProtectedRoute>
                  <BankPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff"
              element={
                <ProtectedRoute>
                  <Actions />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await waitFor(() => expect(localStorage.getItem('equoria:signedInPlayer')).toBe('ada'));
  await settled();
}

/** The first player's sign-in ends, and somebody signs in on the same document. */
async function signInAfterwards(id: string) {
  signedIn = null;
  act(() => endSession(client, 'expired'));
  await screen.findByText(/^Log In/);
  await settled();
  press(`Enter as ${id}`);
  await waitFor(() => expect(screen.getByTestId('login')).toHaveTextContent('success'));
  await settled();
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
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      signedIn ? ok({ user: userOf(signedIn) }) : refused()
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      signedIn ? ok({ verified: true }) : refused()
    ),
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'token' })),
    http.post(`${base}/api/v1/auth/refresh-token`, refused),
    http.post(`${base}/api/v1/auth/login`, async ({ request }) => {
      signedIn = ((await request.json()) as { email: string }).email;
      return ok({ user: userOf(signedIn) });
    }),
    http.post(`${base}/api/v1/auth/register`, () => {
      signedIn = 'bea';
      return ok({ user: userOf('bea'), sessionIssued: true });
    }),
    http.get(`${base}/api/v1/bank/claim-status`, () =>
      ok({ canClaim: true, nextClaimDate: null, rewardAmount: 5_000 })
    )
  );
});

afterEach(async () => {
  cleanup();
  endSession(client, 'expired'); // the next test's page starts with nobody
  await settled();
  delete document.documentElement.dataset.hidePage;
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('a late answer, after another player signed in on the same page', () => {
  it('a payment: her coins and lists are not touched', async () => {
    await open('/staff');
    const late = holdAnswer('/api/v1/groom-salaries/grooms/7/pay', () =>
      ok({ weekEndsAt: '2026-12-27', money: lateBalance, grooms: [] })
    );
    press('Pay groom');
    await late.asked;
    await signInAfterwards('bea');
    const seen = watchBalance();

    late.release();
    await aMoment();

    expect(seen).not.toContain(lateBalance);
    expect(client.getQueryData(['profile'])).toEqual({ user: userOf('bea') });
    expect(client.getQueryData(staffPayKeys.grooms())).toBeUndefined();
  });

  it('the week’s pay, which the Bank asks for without a hook', async () => {
    await open('/bank');
    const late = holdAnswer('/api/v1/bank/claim', () =>
      ok({ amount: 5_000, newBalance: lateBalance, nextClaimDate: '2026-12-27' })
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Collect/ }));
    await late.asked;
    await signInAfterwards('bea');
    const seen = watchBalance();

    late.release();
    await aMoment();

    expect(seen).not.toContain(lateBalance);
    expect(client.getQueryData(['profile'])).toEqual({ user: userOf('bea') });
  });

  it('a refusal: the first player’s lists are not put back', async () => {
    await open('/staff');
    const key = ['equippable', 1];
    client.setQueryData(key, { tack: [{ id: 'adas-saddle' }], feed: [] });
    const late = holdAnswer('/api/v1/inventory/equip', () =>
      HttpResponse.json({ success: false, message: 'no' }, { status: 400 })
    );
    press('Equip');
    await late.asked;
    await signInAfterwards('bea');

    late.release();
    await aMoment();

    expect(client.getQueryData(key)).toBeUndefined();
  });

  it('an end of the first player’s sign-in does not end hers', async () => {
    await open('/staff');
    const late = holdAnswer('/api/v1/groom-salaries/grooms/7/pay', () =>
      HttpResponse.json({ success: false, code: 'accountBanned' }, { status: 403 })
    );
    press('Pay groom');
    await late.asked;
    await signInAfterwards('bea');
    const ended = vi.fn();
    const unsubscribe = subscribeSessionEnd(ended);

    late.release();
    await aMoment();
    unsubscribe();

    expect(ended).not.toHaveBeenCalled();
    expect(client.getQueryData(['profile'])).toEqual({ user: userOf('bea') });
  });

  it('the first player herself signed in again: it still counts', async () => {
    await open('/staff');
    const late = holdAnswer('/api/v1/groom-salaries/grooms/7/pay', () =>
      ok({ weekEndsAt: '2026-12-27', money: lateBalance, grooms: [] })
    );
    press('Pay groom');
    await late.asked;
    await signInAfterwards('ada');
    const seen = watchBalance();

    late.release();
    await waitFor(() => expect(seen).toContain(lateBalance));
  });
});

describe('somebody signs in while another player is still on the page', () => {
  it.each([
    ['Enter as bea', 'login'],
    ['Join as bea', 'register'],
  ])('%s: nothing read for the first is left, the way back is kept', async (button, state) => {
    await open('/login');
    client.setQueryData(['horses'], ['Juniper']);

    press(button);
    await waitFor(() => expect(screen.getByTestId(state)).toHaveTextContent('success'));
    await settled();

    expect(client.getQueryData(['horses'])).toBeUndefined();
    expect(client.getQueryData(['profile'])).toEqual({ user: userOf('bea') });
    expect(localStorage.getItem('equoria:signedInPlayer')).toBe('bea');
    expect(screen.getByText('Log In, then /foals/3')).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('the same player signs in again: what was read for her stays', async () => {
    await open('/login');
    client.setQueryData(['horses'], ['Juniper']);
    press('Enter as ada');
    await waitFor(() => expect(screen.getByTestId('login')).toHaveTextContent('success'));
    await settled();
    expect(client.getQueryData(['horses'])).toEqual(['Juniper']);
  });
});

it('whether her email is confirmed is asked once per sign-in, always in her name', async () => {
  const names: (string | null)[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/verification-status`, ({ request }) => {
      names.push(request.headers.get('X-Equoria-Player'));
      return ok({ verified: true });
    })
  );
  await open('/staff');
  await signInAfterwards('bea');
  expect(names).toEqual(['ada', 'bea']);
});

it('what a page asks the moment she has signed in is asked in her name', async () => {
  signedIn = null;
  const names: (string | null)[] = [];
  server.use(
    // Slow, so that it is the log-in that puts her on the page.
    http.get(`${base}/api/v1/auth/profile`, async () => {
      if (!signedIn) return refused();
      await delay(100);
      return ok({ user: userOf(signedIn) });
    }),
    http.get(`${base}/api/v1/stable-ledger`, ({ request }) => {
      names.push(request.headers.get('X-Equoria-Player'));
      return ok({});
    })
  );
  const Ledger = () => {
    const { status } = useQuery({
      queryKey: ['ledger'],
      queryFn: () => apiClient.get('/api/v1/stable-ledger'),
    });
    return <p>Ledger {status}</p>;
  };
  const Page = () => (useAuth().user ? <Ledger /> : <SignIn />);
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter>
          <Page />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await settled();
  press('Enter as bea');
  await screen.findByText('Ledger success');
  expect(names).toEqual(['bea']);
});

describe('the transport', () => {
  const ledger = '/api/v1/stable-ledger';
  const nameOn = (request: Request) => request.headers.get('X-Equoria-Player');
  /** 'waiting' if the request gives neither a value nor an error. */
  const outcomeOf = (request: Promise<unknown>) =>
    Promise.race([
      request.then(
        () => 'answered',
        () => 'failed'
      ),
      delay(80).then(() => 'waiting'),
    ]);

  it('names the player on the page, and nobody when there is none', async () => {
    const names: (string | null)[] = [];
    server.use(
      http.get(`${base}${ledger}`, ({ request }) => {
        names.push(nameOn(request));
        return ok({});
      })
    );
    await apiClient.get(ledger);
    noteSignedIn('ada');
    await apiClient.get(ledger);
    expect(names).toEqual([null, 'ada']);
  });

  it('a question asked before the page knew its player is answered', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get(`${base}${ledger}`, async () => {
        await released;
        return ok({ hay: 12 });
      })
    );
    const question = apiClient.get(ledger);
    noteSignedIn('bea');
    release();
    expect(await question).toEqual({ hay: 12 });
  });

  /**
   * A page without a player asks while the browser names `before`, if anybody. The
   * first answer comes once the page is bea's.
   */
  function answerOnceSheIsKnown(
    before: string | null,
    method: 'get' | 'post',
    firstAnswer: () => Response
  ) {
    if (before !== null) localStorage.setItem('equoria:signedInPlayer', before);
    const names: (string | null)[] = [];
    server.use(
      http[method](`${base}${ledger}`, ({ request }) => {
        names.push(nameOn(request));
        if (names.length > 1) return ok({ hay: 'hers' });
        noteSignedIn('bea');
        return firstAnswer();
      })
    );
    return names;
  }

  it.each([
    ['answer', () => ok({ hay: 'somebody’s' })],
    [
      'refusal',
      () => HttpResponse.json({ success: false, code: 'accountBanned' }, { status: 403 }),
    ],
  ])('its late %s may be another’s: it is asked again in her name', async (_label, answer) => {
    const names = answerOnceSheIsKnown('ada', 'get', answer);
    expect(await apiClient.get(ledger)).toEqual({ hay: 'hers' });
    expect(names).toEqual([null, 'bea']);
  });

  it.each([
    ['nobody else was named', null],
    ['she was named all along', 'bea'],
  ])('its late refusal is given out, not hidden, when %s', async (_label, before) => {
    const names = answerOnceSheIsKnown(before, 'get', () =>
      HttpResponse.json({ success: false }, { status: 500 })
    );
    await expect(apiClient.get(ledger)).rejects.toMatchObject({ statusCode: 500 });
    expect(names).toEqual([null]);
  });

  it('an action sent before the page knew its player is never sent twice', async () => {
    const names = answerOnceSheIsKnown('ada', 'post', () => ok({ hay: 'done' }));
    expect(await apiClient.post(ledger, {})).toEqual({ hay: 'done' });
    expect(names).toEqual([null]);
  });

  it.each([
    [
      'a new CSRF token',
      () => HttpResponse.json({ success: false, code: 'invalidCsrfToken' }, { status: 403 }),
    ],
    ['a renewed sign-in', refused],
  ])('sent again after %s, it still names the player who asked', async (_label, firstAnswer) => {
    const names: (string | null)[] = [];
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () => ok({ rotated: true })),
      http.post(`${base}${ledger}`, ({ request }) => {
        names.push(nameOn(request));
        if (names.length > 1) return ok({});
        noteSignedIn('bea');
        return firstAnswer();
      })
    );
    noteSignedIn('ada');
    expect(await outcomeOf(apiClient.post(ledger, {}))).toBe('waiting');
    expect(names).toEqual(['ada', 'ada']);
  });

  it('five refusals for another player: hidden, the start page once, no error', async () => {
    server.use(
      http.get(`${base}${ledger}`, () =>
        HttpResponse.json({ success: false, code: 'differentPlayer' }, { status: 409 })
      )
    );
    noteSignedIn('ada');
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => outcomeOf(apiClient.get(ledger)))
    );
    expect(outcomes).toEqual(Array(5).fill('waiting'));
    expect(document.documentElement.dataset.hidePage).toBe('true');
    expect(assign.mock.calls).toEqual([['/']]);
  });

  it('another 409 is an ordinary refusal', async () => {
    server.use(
      http.get(`${base}${ledger}`, () =>
        HttpResponse.json({ success: false, code: 'priceChanged' }, { status: 409 })
      )
    );
    noteSignedIn('ada');
    await expect(apiClient.get(ledger)).rejects.toMatchObject({ code: 'priceChanged' });
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ['get', '/api/v1/auth/profile'],
    ['post', '/api/v1/auth/logout'],
    ['post', '/api/v1/auth/login'],
    ['post', '/api/v1/auth/login/verify-code'],
    ['post', '/api/v1/auth/register'],
    ['post', '/api/v1/auth/forgot-password'],
    ['post', '/api/v1/auth/reset-password'],
    ['get', '/api/v1/auth/verify-email'],
    ['get', '/api/v1/auth/email-change/confirm'],
  ] as const)('%s %s names nobody and is always answered', async (method, path) => {
    const names: (string | null)[] = [];
    server.use(
      http[method](`${base}${path}`, ({ request }) => {
        names.push(nameOn(request));
        noteSignedIn('bea');
        return ok({ done: true });
      })
    );
    noteSignedIn('ada');
    expect(await apiClient[method](`${path}?token=x`)).toEqual({ done: true });
    expect(names).toEqual([null]);
  });
});
