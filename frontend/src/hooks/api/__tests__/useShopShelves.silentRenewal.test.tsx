/**
 * The players' shelf while the sign-in renewal gets no answer (Equoria-decsn).
 *
 * The shelf limits its own waits to 20 seconds (answerInTime), so its limit ends before the
 * transport's. A wait that ran out there must not be asked again by itself either: asked
 * four times over, the shelf showed its error after about 88 seconds, and its buttons stayed
 * shut about 108 seconds after a press.
 *
 * Real hooks, transport and app QueryClient, read by the same hooks as on the Tack Shop page;
 * the network is answered by MSW. Only setTimeout is faked.
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import { useInventory } from '@/hooks/api/useInventory';
import authSessionState from '@/lib/authSessionState';
import { refreshAccessToken } from '@/lib/http/apiClient';
import { createAppQueryClient } from '@/lib/queryClient';
import { useShelfAction, useShelfBusy, useShopShelves } from '../useShopShelves';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let accessValid: boolean;
/** Ends the silence: the renewal that is out gets its answer. */
let answerRenewal: () => void;
let refreshCalls: number;
let shelfReads: number;
let buyCalls: number;
let client: QueryClient;

const guarded = (data: unknown) =>
  accessValid
    ? HttpResponse.json({ success: true, data })
    : HttpResponse.json({ success: false, message: 'Token expired' }, { status: 401 });

beforeEach(() => {
  accessValid = true;
  refreshCalls = 0;
  shelfReads = 0;
  buyCalls = 0;
  authSessionState.clear();
  client = createAppQueryClient();
  const silence = new Promise<void>((resolve) => {
    answerRenewal = resolve;
  });

  server.use(
    http.get(`${base}/api/v1/auth/csrf-token`, () =>
      HttpResponse.json({ success: true, csrfToken: 'token' })
    ),
    http.get(`${base}/api/v1/auth/profile`, () => guarded({ user: { id: 'u1', money: 1000 } })),
    http.get(`${base}/api/v1/inventory`, () => guarded({ items: [], total: 0 })),
    http.get(`${base}/api/v1/shop-shelves/tack-shop`, () => {
      shelfReads += 1;
      return guarded({ shelves: [], sellable: [] });
    }),
    http.post(`${base}/api/v1/shop-shelves/buy`, () => {
      buyCalls += 1;
      return guarded({});
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      refreshCalls += 1;
      await silence;
      accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
});

afterEach(async () => {
  // No renewal and no waiting retry may reach the next test.
  answerRenewal();
  if (vi.isFakeTimers()) await pass(200_000);
  vi.useRealTimers();
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  await refreshAccessToken();
  client.clear();
});

const realSetTimeout = globalThis.setTimeout;
const moment = () => new Promise((resolve) => realSetTimeout(resolve, 5));

/** From here on nothing that waits for a time goes on until `pass`. */
const stopTheClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i += 1) await moment();
  });

/** Lets requests travel; React Query tells the hooks on a short timer of its own. */
async function untilShown(isTrue: () => boolean) {
  for (let i = 0; i < 400 && !isTrue(); i += 1) {
    await act(async () => {
      await moment();
      await vi.advanceTimersByTimeAsync(1);
    });
  }
  expect(isTrue()).toBe(true);
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const lostConnection = { statusCode: 0, status: 'error' };

describe("the players' shelf while the renewal gets no answer", () => {
  it('opening it shows the error after 20 seconds and does not ask again by itself', async () => {
    accessValid = false;
    stopTheClock();
    const { result } = renderHook(() => useShopShelves(), { wrapper });
    await untilShown(() => refreshCalls === 1);
    await pass(19_000);
    expect(result.current.isPending).toBe(true);

    await pass(1_000);
    await untilShown(() => result.current.isError);
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.error).toMatchObject(lostConnection);
    await pass(120_000);
    expect(shelfReads).toBe(1);
    expect(refreshCalls).toBe(1);
  });

  it('after a press the buttons open again once the shelf has waited its own 20 seconds', async () => {
    const { result } = renderHook(
      () => {
        useProfile();
        useInventory();
        return { shelf: useShopShelves(), action: useShelfAction(), busy: useShelfBusy() };
      },
      { wrapper }
    );
    await waitFor(() => expect(result.current.shelf.isSuccess).toBe(true));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    accessValid = false;
    stopTheClock();

    act(() => result.current.action.mutate({ goodId: 'halter', kind: 'buy', pieceId: 'p1' }));
    await untilShown(() => refreshCalls === 1);
    // The press gives up, and the shelf is read again, which waits for the same renewal.
    await pass(20_000);
    await untilShown(() => shelfReads === 2);
    await pass(19_000);
    expect(result.current.busy).toBe(true);

    await pass(1_000);
    await untilShown(() => !result.current.busy);
    expect(result.current.action.error).toMatchObject(lostConnection);
    expect(result.current.shelf.isError).toBe(true);
    await pass(120_000);
    expect(shelfReads).toBe(2);
    expect(buyCalls).toBe(1);
    expect(refreshCalls).toBe(1);

    // The renewal answers at last: the next look at the shelf works.
    answerRenewal();
    await untilShown(() => accessValid);
    act(() => void result.current.shelf.refetch());
    await untilShown(() => result.current.shelf.isSuccess);
    expect(refreshCalls).toBe(1);
  });
});
