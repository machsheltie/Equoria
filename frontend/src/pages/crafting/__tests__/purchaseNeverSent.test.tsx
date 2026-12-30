/**
 * A purchase that was never sent is never reported as bought (Equoria-decsn).
 *
 * When the shop's answer is lost, the count of the material may say that it was bought. A
 * purchase whose security token or sign-in renewal never came looked the same (status 0),
 * so the same purchase made in another tab turned it into a success.
 *
 * Real hook and API client; the stubbed shop keeps its own books. Only setTimeout is faked.
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { useBuyMaterial, useCraftingMaterials } from '@/hooks/api/useCrafting';
import authSessionState from '@/lib/authSessionState';
import { BUY, base, gate, newClient, openShop } from './materialShop.testHelpers';

const realSetTimeout = globalThis.setTimeout;
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => realSetTimeout(resolve, 5));
  });

let silence: ReturnType<typeof gate>;

beforeEach(() => {
  window.sessionStorage.clear();
  authSessionState.clear();
  silence = gate();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  silence.open();
  await pass(60_000);
  vi.useRealTimers();
  authSessionState.clear();
});

const tokenUrl = `${base}/api/v1/auth/csrf-token`;
const renewalUrl = `${base}/api/v1/auth/refresh-token`;

const silentToken = () =>
  http.get(tokenUrl, async () => {
    await silence.opened;
    return HttpResponse.json({ csrfToken: 'late' });
  });
const givesToken = () => http.get(tokenUrl, () => HttpResponse.json({ csrfToken: 'token' }));
const accessRanOut = () => http.post(BUY, () => HttpResponse.json({}, { status: 401 }));

async function openCounter() {
  const client = newClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => ({ stock: useCraftingMaterials(), buy: useBuyMaterial() }), {
    wrapper,
  });
  await pass(1);
  await pass(1);
  expect(result.current.stock.data?.materials.cloth).toBe(2);
  return result;
}

const threeCloth = { material: 'cloth', quantity: 3, have: 2, price: 15 } as const;

describe('a purchase of materials that never went out', () => {
  it.each([
    ['its security token never comes', () => [silentToken()]],
    [
      'the sign-in renewal never answers',
      () => [
        givesToken(),
        accessRanOut(),
        http.post(renewalUrl, async () => {
          await silence.opened;
          return HttpResponse.json({}, { status: 503 });
        }),
      ],
    ],
    [
      'the sign-in renewal ends in a 504',
      () => [
        givesToken(),
        accessRanOut(),
        http.post(renewalUrl, () => HttpResponse.json({}, { status: 504 })),
      ],
    ],
  ])('%s: it fails, although another tab bought as much', async (_why, handlers) => {
    const books = openShop();
    server.use(...handlers());
    const counter = await openCounter();
    act(() => counter.current.buy.mutate(threeCloth));
    books.shelf.cloth = 5; // the other tab's three
    for (let i = 0; i < 4; i += 1) await pass(20_000);

    expect(books.sent).toEqual([]);
    expect(counter.current.buy.status).toBe('error');
  });

  it('one that went out and lost its answer is still told by the count', async () => {
    const books = openShop({
      answer: () => {
        // Saved; then the connection goes, and with it the token for a second try.
        authSessionState.invalidate();
        server.use(silentToken());
        return HttpResponse.error();
      },
    });
    server.use(givesToken());
    const counter = await openCounter();
    act(() => counter.current.buy.mutate(threeCloth));
    for (let i = 0; i < 4; i += 1) await pass(20_000);

    expect(books.sent).toHaveLength(1);
    expect(counter.current.buy.status).toBe('success');
    expect(counter.current.buy.data).toEqual({ material: 'cloth', have: 5 });
  });
});
