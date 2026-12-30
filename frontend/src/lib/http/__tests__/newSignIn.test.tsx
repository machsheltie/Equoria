/**
 * A renewal that starts while a log-in is being answered (Equoria-decsn).
 *
 * The cookies of a log-in arrive with the head of its answer. A request that left before,
 * refused only now, renews with the new refresh cookie, and the server takes each cookie
 * once. So nothing may break that renewal off when the log-in is done: its answer carries
 * the only refresh cookie that is still good, and the next renewal would sign her out.
 *
 * Real transport, log-in hook and app QueryClient; the network is answered by MSW, with
 * the one refresh cookie a browser keeps. Only setTimeout is faked.
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { useLogin } from '@/hooks/useAuth';
import authSessionState from '@/lib/authSessionState';
import { apiClient } from '@/lib/http/apiClient';
import { createAppQueryClient } from '@/lib/queryClient';
import { subscribeSessionEnd } from '@/lib/sessionEnd';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'user-1', username: 'rider', email: 'rider@example.com' };

/** Something the server holds back until the test lets it go. */
function hold() {
  let letGo = () => {};
  const over = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  return { letGo, over };
}

/** The refresh cookie in the browser, and the only one the server still takes. */
let cookie: string;
let goodCookie: string;
let accessValid: boolean;
/** The cookie each renewal was sent with. */
let renewals: string[];
let holds: Record<'refusal' | 'loginBody' | 'renewal', ReturnType<typeof hold>>;
let sessionEnds: string[];
let client: QueryClient;
let unsubscribe: () => void;

beforeEach(() => {
  cookie = 'of-before';
  goodCookie = 'none';
  accessValid = false;
  renewals = [];
  holds = { refusal: hold(), loginBody: hold(), renewal: hold() };
  sessionEnds = [];
  unsubscribe = subscribeSessionEnd((reason) => sessionEnds.push(reason));
  authSessionState.clear();
  client = createAppQueryClient();
  server.use(
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'token' })),
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ success: true, data: { user: player } })
    ),
    http.post(`${base}/api/v1/auth/login`, () => {
      cookie = goodCookie = 'of-login';
      accessValid = true;
      const answer = JSON.stringify({ success: true, data: { user: player, csrfToken: 'token' } });
      const body = new ReadableStream({
        async start(controller) {
          await holds.loginBody.over;
          controller.enqueue(new TextEncoder().encode(answer));
          controller.close();
        },
      });
      return new HttpResponse(body, { headers: { 'Content-Type': 'application/json' } });
    }),
    http.get(`${base}/api/v1/stable-ledger`, async () => {
      if (accessValid) return HttpResponse.json({ success: true, data: { hay: 12 } });
      await holds.refusal.over;
      return HttpResponse.json({ success: false }, { status: 401 });
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, async ({ request }) => {
      renewals.push(cookie);
      if (cookie !== goodCookie) {
        goodCookie = 'none'; // a cookie sent twice counts as stolen
        return HttpResponse.json({ success: false }, { status: 401 });
      }
      const next = `of-renewal-${renewals.length}`;
      goodCookie = next;
      await holds.renewal.over;
      // The browser takes no cookie from an answer it broke off.
      if (!request.signal.aborted) {
        cookie = next;
        accessValid = true;
      }
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  Object.values(holds).forEach(({ letGo }) => letGo());
  await pass(60_000);
  vi.useRealTimers();
  unsubscribe();
  client.clear();
});

const realSetTimeout = globalThis.setTimeout;
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => realSetTimeout(resolve, 5));
  });

const readLedger = () => apiClient.get('/api/v1/stable-ledger');

describe('a renewal that starts while a log-in is being answered', () => {
  it('keeps its cookie, so the renewal after it works and she stays signed in', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useLogin(), { wrapper });
    readLedger().catch(() => {}); // sent before the log-in, refused during it
    await pass(1);
    act(() => result.current.mutate({ email: player.email, password: 'secret' }));
    await pass(1);
    holds.refusal.letGo();
    await pass(1);
    expect(renewals).toEqual(['of-login']);

    holds.loginBody.letGo();
    await pass(1);
    await pass(1);
    expect(client.getQueryData(['profile'])).toMatchObject({ user: player });
    holds.renewal.letGo();
    await pass(1);

    // Her access cookie runs out.
    accessValid = false;
    void client.prefetchQuery({ queryKey: ['stable-ledger'], queryFn: readLedger });
    await pass(1);
    await pass(1);
    expect(renewals).toEqual(['of-login', 'of-renewal-1']);
    expect(client.getQueryData(['stable-ledger'])).toEqual({ hay: 12 });
    expect(client.getQueryData(['profile'])).toMatchObject({ user: player });
    expect(sessionEnds).toEqual([]);
  });
});
