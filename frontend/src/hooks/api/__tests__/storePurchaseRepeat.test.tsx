/**
 * One press of Buy at the Horse Trader, the Tack Shop or the Feed Shop names itself with an
 * Idempotency-Key, and keeps that key until the shop is known to have done it, so a second
 * press after a lost answer is not charged again (Equoria-vnu9z). Only the shop's answer to
 * that purchase ends the key: one made now at once, "already bought" (`repeated`) once the open
 * page has it to show. Real hooks and transport, MSW answers the network.
 */

import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, type UseMutationResult } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { noteSignedIn, noteSignedOut } from '@/lib/keptPage';
import { usePurchaseFeed } from '@/hooks/api/useFeedShop';
import { useBuyStoreHorse } from '@/hooks/api/useHorseTrader';
import { usePurchaseTackItem } from '@/hooks/api/useTackShop';

const shown = 5000;
const left = 4000;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const lost = () => HttpResponse.error();
const refusedWith = (status: number) => () =>
  HttpResponse.json({ success: false, message: 'No' }, { status });
const refused = refusedWith(400);

/**
 * The query library tells the page of an answer on a timer. Waited for inside `act`, the page
 * has drawn the answer and run its effects when `act` ends.
 */
const drawn = () => new Promise((resolve) => setTimeout(resolve, 0));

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
      await drawn();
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
    /** Buy pressed once more on the page of the last `pressWithKeptKey`, and its answer. */
    let pressAgain: () => Promise<unknown>;
    let lastAnswer: () => unknown;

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
      pressAgain = () =>
        act(async () => {
          await page.result.current.mutateAsync(shop.press);
          await drawn();
        });
      lastAnswer = () => page.result.current.data;
      await pressAgain();
      return keys;
    }

    it('is told of a purchase the page had already shown, and the next press buys', async () => {
      const keys = await pressWithKeptKey(
        () => shop.done(shown, true),
        () => shop.done(left)
      );
      expect(keys).toEqual([kept]);
      expect(lastAnswer()).toMatchObject({ repeated: true });

      await pressAgain();
      expect(keys).toHaveLength(2);
      expect(keys[1]).not.toBe(kept);
      expect(lastAnswer()).not.toHaveProperty('repeated');
    });

    it('does not buy again when the page had not shown that purchase yet', async () => {
      expect(await pressWithKeptKey(() => shop.done(left, true))).toEqual([kept]);
    });

    it('does not buy twice when the kept key had bought nothing', async () => {
      expect(await pressWithKeptKey(() => shop.done(shown))).toEqual([kept]);
    });
  }
);

/** One for each test: what the page remembers of an unanswered purchase outlives a test. */
let playersSoFar = 0;

/**
 * The shop charged a press and its answer was lost. The same button is the same press, whatever
 * the page did meanwhile, until the shop has answered it: that press is told that nothing was
 * charged, and the one after it buys.
 */
describe.each(shops)('$shop: a press after one whose answer was lost', (shop) => {
  const price = 1000;

  afterEach(() => noteSignedOut());

  /** A shop that keeps its books as the server does; the answers whose turn is in `lostTurns` are lost. */
  function open(...lostTurns: number[]) {
    const player = String((playersSoFar += 1));
    noteSignedIn(player);
    const books = { money: shown, paid: [] as string[], sends: 0, answers: Promise.resolve() };
    server.use(
      http.post(shop.path, async ({ request }) => {
        books.sends += 1;
        const turn = books.sends;
        const mark = request.headers.get('Idempotency-Key') + JSON.stringify(await request.json());
        const repeated = books.paid.includes(mark);
        if (!repeated) {
          books.paid.push(mark);
          books.money -= price;
        }
        await books.answers;
        return lostTurns.includes(turn) ? lost() : shop.done(books.money, repeated || undefined);
      })
    );
    window.sessionStorage.clear();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const profile = (money: number, id = player) => ({ user: { id, money } });
    client.setQueryData(['profile'], profile(shown));
    const openPage = () =>
      renderHook(() => shop.use(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      });
    let page = openPage();
    /** The page has the shop's word that this press had been paid before. */
    const isTold = () => expect(page.result.current.data).toMatchObject({ repeated: true });
    const isNotTold = () => expect(page.result.current.data).not.toHaveProperty('repeated');
    /** The player leaves the shop, and with it the failure, and comes back. */
    const leaveAndReturn = () => {
      page.unmount();
      page = openPage();
    };
    const send = (variables: Record<string, unknown> = shop.press) =>
      page.result.current.mutateAsync(variables).catch(() => undefined);
    /** Until the page has drawn what became of it: a failure here can be faster than a redraw. */
    const press = async (variables: Record<string, unknown> = shop.press) => {
      await act(async () => {
        await send(variables);
        await drawn();
      });
      await waitFor(() =>
        expect(page.result.current).toMatchObject({ variables, isPending: false })
      );
    };
    /** A read of the profile, answered with the balance `money` gives at that time. */
    const askBalance = (money: () => Promise<number>) =>
      client.fetchQuery({ queryKey: ['profile'], queryFn: async () => profile(await money()) });
    const readBalance = (money = async () => books.money) =>
      act(async () => {
        await askBalance(money);
      });
    const page_ = { press, send, isTold, isNotTold, leaveAndReturn };
    return { ...page_, player, profile, books, client, askBalance, readBalance };
  }

  it('is told after a newer purchase was answered, and the next press buys', async () => {
    const { books, press, isTold, isNotTold } = open(1);
    await press();
    await press(shop.otherPress);
    await press();
    expect(books.paid).toHaveLength(2);
    isTold();

    await press();
    expect(books.paid).toHaveLength(3);
    isNotTold();
  });

  it('is charged once when the purchase pressed after it was not answered either', async () => {
    const { books, press, readBalance } = open(1, 2);
    await press();
    await press(shop.otherPress);
    await readBalance();
    await press();
    expect(books.sends).toBe(3);
    expect(books.paid).toHaveLength(2);

    // The answer was of the older purchase, so it says nothing of the newer one.
    await press(shop.otherPress);
    expect(books.sends).toBe(4);
    expect(books.paid).toHaveLength(2);
  });

  it('is told of both purchases that were not answered after the page was left, then buys', async () => {
    const { books, press, readBalance, leaveAndReturn, isTold, isNotTold } = open(1, 2);
    await press();
    await press(shop.otherPress);
    await readBalance();
    leaveAndReturn();
    await press();
    isTold();
    await press(shop.otherPress);
    isTold();
    expect(books.paid).toHaveLength(2);

    await press();
    isNotTold();
    await press(shop.otherPress);
    isNotTold();
    expect(books.paid).toHaveLength(4);
  });

  it('is told after a newer purchase was refused and the balance was read, then buys', async () => {
    const { books, press, readBalance, isTold, isNotTold } = open(1);
    await press();
    server.use(http.post(shop.path, refused, { once: true }));
    await press(shop.otherPress);
    expect(books.sends).toBe(1);
    await readBalance();
    await press();
    expect(books.paid).toHaveLength(1);
    isTold();

    await press();
    expect(books.paid).toHaveLength(2);
    isNotTold();
  });

  it.each([429, 500, 503])(
    'is charged once when the purchase pressed after it met a busy shop (%i)',
    async (status) => {
      const { books, press, readBalance } = open(1);
      await press();
      server.use(http.post(shop.path, refusedWith(status), { once: true }));
      await press(shop.otherPress);
      expect(books.sends).toBe(1);
      await readBalance();
      await press();
      expect(books.sends).toBe(2);
      expect(books.paid).toHaveLength(1);
    }
  );

  it.each([429, 500, 503])(
    'pressed again after a busy answer (%i) to a newer purchase, it is still the older one',
    async (status) => {
      const { books, press } = open(1, 2);
      await press();
      await press(shop.otherPress);
      server.use(http.post(shop.path, refusedWith(status), { once: true }));
      await press(shop.otherPress);
      await press();
      expect(books.paid).toHaveLength(2);

      // Only the older purchase was answered, so the newer one is still the same press.
      await press(shop.otherPress);
      expect(books.sends).toBe(4);
      expect(books.paid).toHaveLength(2);
    }
  );

  it('is charged once when the page was left while it was sent again, and that was lost too', async () => {
    const { books, send, press, readBalance, leaveAndReturn } = open(1, 2);
    await press();
    await readBalance();
    let answer: () => void = () => undefined;
    books.answers = new Promise((resolve) => (answer = resolve));
    let again: Promise<unknown> = Promise.resolve();
    act(() => {
      again = send();
    });
    await waitFor(() => expect(books.sends).toBe(2));
    // The balance is another one than at the first press, but not than at the one on its way.
    leaveAndReturn();
    await act(async () => {
      answer();
      await again;
    });
    await press();
    expect(books.sends).toBe(3);
    expect(books.paid).toHaveLength(1);
  });

  it('is charged once when only an older purchase was answered after it', async () => {
    const { books, send, press, readBalance } = open(2);
    let answer: () => void = () => undefined;
    books.answers = new Promise((resolve) => (answer = resolve));
    const older = send(shop.otherPress);
    await waitFor(() => expect(books.sends).toBe(1));
    books.answers = Promise.resolve();
    await press();
    await act(async () => {
      answer();
      await older;
    });
    await readBalance();
    await press();
    expect(books.sends).toBe(3);
    expect(books.paid).toHaveLength(2);
  });

  it('is charged once while its failure is shown, also after the balance was read again', async () => {
    const { books, press, readBalance } = open(1);
    await press();
    await readBalance();
    await press();
    expect(books.paid).toHaveLength(1);
  });

  it('is told after the page was left and EQ came in unseen, then buys', async () => {
    const { books, press, readBalance, leaveAndReturn, isTold, isNotTold } = open(1);
    await press();
    await readBalance();
    leaveAndReturn();
    books.money += 50;
    await press();
    expect(books.paid).toHaveLength(1);
    isTold();

    await press();
    expect(books.paid).toHaveLength(2);
    isNotTold();
  });

  it('is told after a second lost answer, and the next press buys', async () => {
    const { books, press, readBalance, leaveAndReturn, isTold, isNotTold } = open(1, 2);
    await press();
    await readBalance();
    leaveAndReturn();
    await press();
    await press();
    expect(books.paid).toHaveLength(1);
    isTold();

    await press();
    expect(books.paid).toHaveLength(2);
    isNotTold();
  });

  it('is charged once when the balance was asked for before the answer was lost', async () => {
    const { books, press, askBalance, leaveAndReturn } = open(1);
    let answer: (_money: number) => void = () => undefined;
    const reading = askBalance(() => new Promise((resolve) => (answer = resolve)));
    await press();
    await act(async () => {
      answer(shown);
      await reading;
    });
    leaveAndReturn();
    await press();
    expect(books.paid).toHaveLength(1);
  });

  it("is charged once when the balance told was another player's", async () => {
    const { books, client, profile, press, leaveAndReturn } = open(1);
    await press();
    act(() => {
      client.setQueryData(['profile'], profile(70, 'another'));
    });
    leaveAndReturn();
    await press();
    expect(books.paid).toHaveLength(1);
  });

  it('another player has a key of their own, and leaves the first one alone', async () => {
    const { player, books, client, profile, press, leaveAndReturn } = open(1);
    const signIn = (id: string, money: number) => {
      noteSignedOut();
      noteSignedIn(id);
      act(() => {
        client.setQueryData(['profile'], profile(money, id));
      });
      leaveAndReturn();
    };
    await press();
    signIn('another', 70);
    await press();
    expect(books.paid).toHaveLength(2);

    signIn(player, shown);
    await press();
    expect(books.paid).toHaveLength(2);
  });

  it('is charged once when the page was left and the balance read is as before', async () => {
    const { books, press, readBalance, leaveAndReturn } = open(1);
    await press();
    leaveAndReturn();
    await readBalance(async () => shown);
    await press();
    expect(books.paid).toHaveLength(1);
  });

  it('is charged once when the next press is lost too, the balance read while it ran', async () => {
    const { books, send, press, askBalance } = open(1, 2);
    await press();
    let answer: () => void = () => undefined;
    books.answers = new Promise((resolve) => (answer = resolve));
    await act(async () => {
      const again = send();
      await askBalance(async () => books.money);
      answer();
      await again;
    });
    await press();
    expect(books.sends).toBe(3);
    expect(books.paid).toHaveLength(1);
  });

  it('is told after three lost answers although the balance changed, then buys', async () => {
    const { books, press, readBalance, leaveAndReturn, isTold, isNotTold } = open(1, 2, 3);
    await press();
    await readBalance();
    await press();
    leaveAndReturn();
    await press();
    expect(books.paid).toHaveLength(1);

    books.money += 50;
    await readBalance();
    leaveAndReturn();
    await press();
    expect(books.paid).toHaveLength(1);
    isTold();

    await press();
    expect(books.paid).toHaveLength(2);
    isNotTold();
  });

  it('is charged once when EQ came in between a refusal and the press that was lost', async () => {
    const { books, client, profile, press, leaveAndReturn } = open(1);
    server.use(http.post(shop.path, refused, { once: true }));
    await press();
    expect(books.sends).toBe(0);
    act(() => {
      client.setQueryData(['profile'], profile(shown + 50));
    });
    await press();
    leaveAndReturn();
    await press();
    expect(books.sends).toBe(2);
    expect(books.paid).toHaveLength(1);
  });

  it('is charged once when something else of the profile changed', async () => {
    const { books, client, profile, press, leaveAndReturn } = open(1);
    await press();
    act(() => {
      client.setQueryData(['profile'], { user: { ...profile(shown).user, preferences: {} } });
    });
    leaveAndReturn();
    await press();
    expect(books.paid).toHaveLength(1);
  });
});

/**
 * Back can restore an earlier page as it was, and what it had drawn as "already bought" it may
 * draw again. The two pages share the tab's session storage.
 */
describe('Tack Shop: an earlier page that shows its old answer again (Equoria-vnu9z)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('leaves the key of a newer purchase, which the retry sends', async () => {
    const keys: (string | null)[] = [];
    const answers = [
      lost,
      () => ok({ item: { name: 'Saddle' }, cost: 1000, remainingMoney: left, repeated: true }),
      lost,
      lost,
    ];
    server.use(
      http.post('*/api/v1/tack-shop/purchase', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        return (answers[keys.length - 1] ?? lost)();
      })
    );
    const openPage = (isDrawn: () => boolean) => {
      const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
      client.setQueryData(['profile'], { user: { id: 1, money: shown } });
      return renderHook(() => usePurchaseTackItem(isDrawn), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      });
    };
    const press = (page: ReturnType<typeof openPage>) =>
      act(async () => {
        await page.result.current.mutateAsync({ itemId: 'saddle-a' }).catch(() => undefined);
        await drawn();
      });

    let isDrawn = true;
    const earlier = openPage(() => isDrawn);
    await press(earlier);
    await press(earlier);
    await waitFor(() => expect(earlier.result.current.data).toMatchObject({ repeated: true }));
    // The card is filtered away on the earlier page.
    isDrawn = false;
    earlier.rerender();

    const later = openPage(() => true);
    await press(later);
    expect(keys[2]).not.toBe(keys[0]);

    // Back: the earlier page shows its notice once more.
    isDrawn = true;
    earlier.rerender();

    await press(later);
    expect(keys).toHaveLength(4);
    expect(keys[3]).toBe(keys[2]);
  });
});
