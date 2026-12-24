/**
 * A page that does not know its player yet (Equoria-qzsgh): kept by the browser,
 * or overtaken by another tab, while the server's answer was on its way.
 *
 * Every test opens a new document: the game's own modules are loaded afresh, as
 * `lib/keptPage.ts` reads at load who was signed in. Real check, transport, app
 * QueryClient, AuthProvider and ProtectedRoute; MSW answers the network. That a
 * browser really brings such a page back is tests/e2e/kept-page-after-sign-out.spec.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const playerOf = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  role: 'user',
});
const profileOf = (id: string) =>
  HttpResponse.json({ success: true, data: { user: playerOf(id) } });
const noSignIn = () => HttpResponse.json({ success: false }, { status: 401 });
const banned = () =>
  HttpResponse.json(
    { success: false, code: 'accountBanned', message: 'This account has been banned.' },
    { status: 403 }
  );
const unavailable: [string, () => Response][] = [
  ['dropped connection', () => HttpResponse.error()],
  ['503', () => HttpResponse.json({ success: false }, { status: 503 })],
  ['429', () => HttpResponse.json({ success: false }, { status: 429 })],
];

const signedInKey = 'equoria:signedInPlayer';
const inBrowser = () => localStorage.getItem(signedInKey);
const inTab = () => sessionStorage.getItem('equoria:rosterOwner');
const isHidden = () => document.documentElement.dataset.hidePage === 'true';

/** Every answer the server has not given yet, oldest first. */
let held: ((_answer: Response) => void)[];
let client: QueryClient;
let verificationCalls: number;
/** Every text the page had, however briefly. */
let drawn: string[];
let watcher: MutationObserver;

const nextAnswer = () => new Promise<Response>((resolve) => held.push(resolve));
const underWay = (count: number) => waitFor(() => expect(held).toHaveLength(count));
async function answer(which: number, response: Response) {
  await act(async () => {
    held[which](response);
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

/** The browser brings this page back whole. */
function comeBack() {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  window.dispatchEvent(event);
}

async function openDocument(path: string) {
  vi.resetModules();
  const { KeptPageCheck } = await import('./KeptPageCheck');
  const { ProtectedRoute } = await import('./ProtectedRoute');
  const { AuthProvider, useAuth } = await import('@/contexts/AuthContext');
  const { useLogin } = await import('@/hooks/useAuth');
  const { createAppQueryClient } = await import('@/lib/queryClient');
  client = createAppQueryClient();

  function BankPage() {
    return <p>{useAuth().user?.username}&apos;s Bank</p>;
  }
  function LoginPage() {
    const { mutate } = useLogin();
    return (
      <button type="button" onClick={() => mutate({ email: 'ada@example.com', password: 'x' })}>
        Enter
      </button>
    );
  }
  const page = render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <KeptPageCheck />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/bank"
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
  watcher = new MutationObserver(() => drawn.push(page.container.textContent ?? ''));
  watcher.observe(page.container, { childList: true, subtree: true, characterData: true });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  held = [];
  drawn = [];
  verificationCalls = 0;
  server.use(
    http.get(`${base}/api/v1/auth/profile`, nextAnswer),
    http.post(`${base}/api/v1/auth/login`, nextAnswer),
    http.get(`${base}/api/v1/auth/verification-status`, () => {
      verificationCalls += 1;
      return HttpResponse.json({ success: true, data: { verified: true } });
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, noSignIn)
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  watcher.disconnect();
  await act(async () => {
    client.clear();
    held.forEach((give) => give(HttpResponse.error()));
  });
});

/** Ada opens her Bank and leaves before the server has said who she is. */
async function leaveBeforeTheAnswer() {
  localStorage.setItem(signedInKey, 'ada');
  await openDocument('/bank');
  await underWay(1);
}

describe('a page kept before its player was known', () => {
  const gone: [string, () => unknown][] = [
    ['she signed out', () => localStorage.removeItem(signedInKey)],
    ['another player signed in', () => localStorage.setItem(signedInKey, 'bea')],
    [
      'another player signed in, and only the tab could write it down',
      () => sessionStorage.setItem('equoria:rosterOwner', 'bea'),
    ],
    [
      'the browser lets nobody read its storage',
      () =>
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
          throw new DOMException('blocked', 'SecurityError');
        }),
    ],
  ];
  it.each(gone)('%s: hidden before anything is drawn', async (_name, happens) => {
    await leaveBeforeTheAnswer();
    happens();
    comeBack();
    expect(isHidden()).toBe(true);
  });

  it('nobody knew who was signed in when it was opened: hidden', async () => {
    await openDocument('/bank');
    await underWay(1);
    comeBack();
    expect(isHidden()).toBe(true);
  });

  it('she is still signed in: left as it is, and the answer it waited for is used', async () => {
    await leaveBeforeTheAnswer();
    sessionStorage.setItem('equoria:rosterOwner', 'ada'); // by the page she went to
    comeBack();
    expect(isHidden()).toBe(false);
    await answer(0, profileOf('ada'));
    expect(screen.getByText("ada's Bank")).toBeInTheDocument();
    expect(isHidden()).toBe(false);
    expect(held).toHaveLength(1);
  });

  it.each(unavailable)(
    'she is still signed in, %s: neither hidden nor signed out',
    async (_n, no) => {
      await leaveBeforeTheAnswer();
      comeBack();
      await answer(0, no());
      expect(isHidden()).toBe(false);
      expect(inBrowser()).toBe('ada');
      expect(held).toHaveLength(1);
    }
  );
});

describe('the login page, kept', () => {
  async function openLogin() {
    await openDocument('/login');
    await underWay(1);
    await answer(0, noSignIn());
  }

  it('is left alone when it waits for nothing', async () => {
    await openLogin();
    localStorage.setItem(signedInKey, 'bea');
    comeBack();
    expect(isHidden()).toBe(false);
  });

  it('is hidden when a sign-in was still under way on it', async () => {
    await openLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    await underWay(2);
    comeBack();
    expect(isHidden()).toBe(true);
  });
});

it('she logs in and the server is too busy to say who she is: the page is hers', async () => {
  await openDocument('/login');
  await underWay(1);
  await answer(0, noSignIn());
  fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
  await underWay(2);
  await answer(1, HttpResponse.json({ success: true, data: { user: playerOf('ada') } }));
  await underWay(3);
  const readBefore = verificationCalls;
  await answer(2, HttpResponse.json({ success: false }, { status: 503 }));
  expect(inBrowser()).toBe('ada');
  expect(verificationCalls).toBe(readBefore); // nothing of hers is read again
  comeBack();
  expect(isHidden()).toBe(false);
});

describe('an answer that comes after the sign-in it was asked for', () => {
  it('another player signed in in another tab: the first is neither named nor drawn', async () => {
    await leaveBeforeTheAnswer();
    await waitFor(() => expect(client.isFetching()).toBe(1));
    expect(verificationCalls).toBe(0); // nothing is asked for her before she is known
    client.setQueryData(['horses'], ['Juniper']);
    localStorage.setItem(signedInKey, 'bea');
    await answer(0, profileOf('ada'));
    expect([inBrowser(), inTab()]).toEqual(['bea', null]);
    await underWay(2);
    await answer(1, profileOf('bea'));
    // What else was read for the first player is gone; the next one's is read once.
    expect(client.getQueryData(['horses'])).toBeUndefined();
    expect(verificationCalls).toBe(1);
    expect(screen.getByText("bea's Bank")).toBeInTheDocument();
    expect(drawn.filter((text) => text.includes('ada'))).toEqual([]);
    expect([inBrowser(), inTab()]).toEqual(['bea', 'bea']);
  });

  it('she signed out in another tab: she is not named again', async () => {
    await leaveBeforeTheAnswer();
    localStorage.removeItem(signedInKey);
    await answer(0, profileOf('ada'));
    await underWay(2);
    await answer(1, noSignIn());
    expect(await screen.findByRole('button', { name: 'Enter' })).toBeInTheDocument();
    expect(drawn.filter((text) => text.includes('ada'))).toEqual([]);
    expect([inBrowser(), inTab()]).toEqual([null, null]);
  });

  it.each([
    ['refused', noSignIn],
    ['banned', banned],
  ])('%s, and another player has signed in: they stay signed in', async (_name, over) => {
    await leaveBeforeTheAnswer();
    localStorage.setItem(signedInKey, 'bea');
    await answer(0, over());
    expect(inBrowser()).toBe('bea');
    await underWay(2);
    await answer(1, profileOf('bea'));
    expect(screen.getByText("bea's Bank")).toBeInTheDocument();
  });
});

describe('a page just loaded meets the end of the sign-in', () => {
  it.each([
    ['it ran out', noSignIn],
    ['staff banned her', banned],
  ])('%s: this browser no longer names her', async (_name, over) => {
    await leaveBeforeTheAnswer();
    await answer(0, over());
    expect(await screen.findByRole('button', { name: 'Enter' })).toBeInTheDocument();
    expect(inBrowser()).toBeNull();
  });

  it.each(unavailable)('%s is not an end: she is still named', async (_name, no) => {
    await leaveBeforeTheAnswer();
    await answer(0, no());
    expect(inBrowser()).toBe('ada');
  });
});
