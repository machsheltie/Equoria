/**
 * One press of Buy at the Horse Trader, the Tack Shop or the Feed Shop names itself with an
 * Idempotency-Key, and keeps that key until the shop is known to have done it, so a second
 * press after a lost answer is not charged again (Equoria-vnu9z). The Leathersmith's keys
 * (pressKey.ts, sendPress.ts); real hooks and transport, MSW answers the network.
 */

import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, type UseMutationResult } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { usePurchaseFeed } from '@/hooks/api/useFeedShop';
import { useBuyStoreHorse } from '@/hooks/api/useHorseTrader';
import { usePurchaseTackItem } from '@/hooks/api/useTackShop';

const shown = 5000;
const left = 4000;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const lost = () => HttpResponse.error();
const refused = () => HttpResponse.json({ success: false, message: 'No' }, { status: 400 });

type Purchase = UseMutationResult<any, any, any, unknown>;

interface Shop {
  shop: string;
  path: string;
  use: () => Purchase;
  press: Record<string, unknown>;
  otherPress: Record<string, unknown>;
  done: (_money: number, _repeated?: boolean) => Response;
}

const shops: Shop[] = [
  {
    shop: 'Horse Trader',
    path: '*/api/v1/marketplace/store/buy',
    use: useBuyStoreHorse as () => Purchase,
    press: { breedId: 1, sex: 'Mare' },
    otherPress: { breedId: 1, sex: 'Stallion' },
    done: (money, repeated) =>
      ok({ horse: { id: 7, name: 'Comet' }, pricePaid: 1000, newBalance: money, repeated }),
  },
  {
    shop: 'Tack Shop',
    path: '*/api/v1/tack-shop/purchase',
    use: usePurchaseTackItem as () => Purchase,
    press: { itemId: 'saddle-a' },
    otherPress: { itemId: 'saddle-b' },
    done: (money, repeated) =>
      ok({ item: { name: 'Saddle' }, cost: 1000, remainingMoney: money, repeated }),
  },
  {
    shop: 'Feed Shop',
    path: '*/api/v1/feed-shop/purchase',
    use: usePurchaseFeed as () => Purchase,
    press: { feedTier: 'basic', packs: 1 },
    otherPress: { feedTier: 'basic', packs: 2 },
    done: (money, repeated) =>
      ok({ remainingMoney: money, inventoryItem: { id: 'feed-basic' }, repeated }),
  },
];

describe.each(shops)('$shop: the key of one press (Equoria-vnu9z)', (shop) => {
  let keys: (string | null)[];
  let bodies: unknown[];

  beforeEach(() => {
    window.sessionStorage.clear();
    keys = [];
    bodies = [];
  });

  /** The shop gives these answers in turn. */
  function answering(...answers: (() => Response)[]) {
    server.use(
      http.post(shop.path, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        bodies.push(await request.json());
        const answer = answers[keys.length - 1];
        return answer ? answer() : lost();
      })
    );
  }

  function open() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    client.setQueryData(['profile'], { user: { id: 1, money: shown } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return renderHook(() => shop.use(), { wrapper });
  }

  async function press(
    page: ReturnType<typeof open>,
    variables: Record<string, unknown> = shop.press
  ) {
    await act(async () => {
      await page.result.current.mutateAsync(variables).catch(() => undefined);
    });
    await waitFor(() => expect(page.result.current.isPending).toBe(false));
  }

  it('sends the same key again after a lost answer, and a new one once it is done', async () => {
    answering(
      lost,
      () => shop.done(left, true),
      () => shop.done(3000)
    );
    const page = open();
    await press(page);
    await press(page);
    await press(page);

    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys).toHaveLength(3);
    // The key travels in the header only.
    expect(bodies).toEqual([shop.press, shop.press, shop.press]);
  });

  it('keeps the key of a refused press, and gives something else a key of its own', async () => {
    answering(refused, refused, refused);
    const page = open();
    await press(page);
    await press(page, shop.otherPress);
    await press(page);

    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });
});

describe.each(shops)(
  '$shop: a key kept from before the page was loaded (Equoria-vnu9z)',
  (shop) => {
    const name = {
      'Horse Trader': 'equoria-store-horse:1:Mare',
      'Tack Shop': 'equoria-tack-purchase:saddle-a',
      'Feed Shop': 'equoria-feed-purchase:basic:1',
    }[shop.shop] as string;
    const kept = '00000000-0000-4000-8000-000000000000';

    async function pressWithKeptKey(...answers: (() => Response)[]) {
      const keys: (string | null)[] = [];
      server.use(
        http.post(shop.path, ({ request }) => {
          keys.push(request.headers.get('Idempotency-Key'));
          return (answers[keys.length - 1] ?? lost)();
        })
      );
      window.sessionStorage.clear();
      window.sessionStorage.setItem(name, kept);
      const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
      client.setQueryData(['profile'], { user: { id: 1, money: shown } });
      const page = renderHook(() => shop.use(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      });
      await act(async () => {
        await page.result.current.mutateAsync(shop.press);
      });
      return keys;
    }

    it('buys again when the page already showed what that press had paid for', async () => {
      const keys = await pressWithKeptKey(
        () => shop.done(shown, true),
        () => shop.done(left)
      );

      expect(keys).toHaveLength(2);
      expect(keys[0]).toBe(kept);
      expect(keys[1]).not.toBe(kept);
    });

    it('does not buy again when the page had not shown that purchase yet', async () => {
      expect(await pressWithKeptKey(() => shop.done(left, true))).toEqual([kept]);
    });

    it('does not buy twice when the kept key had bought nothing', async () => {
      expect(await pressWithKeptKey(() => shop.done(shown))).toEqual([kept]);
    });
  }
);
