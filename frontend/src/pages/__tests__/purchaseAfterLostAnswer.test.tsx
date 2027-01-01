/**
 * The Horse Trader, the Tack Shop and the Feed Shop after a dropped connection
 * (Equoria-vnu9z): the answer to a purchase is lost, and the live event stream with it. When
 * the stream is back the page reads the balance again by itself, while its message still says
 * to try again. Pressing Buy then is the same press, charged once.
 *
 * Real pages, hooks, event stream, transport and app QueryClient; MSW answers the network.
 * Only EventSource is a stand-in, because jsdom has none.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { FakeEventSource } from '@/test/fakeEventSource';
import { useEventStream } from '@/hooks/api/useEventStream';
import { useProfile } from '@/hooks/useAuth';
import { noteSignedOut } from '@/lib/keptPage';
import { createAppQueryClient } from '@/lib/queryClient';
import FeedShopPage from '../FeedShopPage';
import HorseTraderPage from '../HorseTraderPage';
import TackShopPage from '../TackShopPage';

const start = 5000;
const tryAgain = /Check your connection and try again/;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

const saddle = {
  id: 'dressage-saddle',
  category: 'saddle',
  name: 'Dressage Saddle',
  description: 'A saddle made for Dressage.',
  cost: 500,
  tier: 'quality',
  disciplines: ['Dressage'],
};
const otherSaddle = { ...saddle, id: 'jumping-saddle', name: 'Jumping Saddle' };
const feed = {
  id: 'basic',
  name: 'Basic Feed',
  description: 'Standard nutrition.',
  packPrice: 100,
  perUnit: 1,
  statRollPct: 5,
  pregnancyBonusPct: 2,
};
const otherFeed = { ...feed, id: 'performance', name: 'Performance Feed' };

interface Shop {
  shop: string;
  Page: React.FC;
  buyPath: string;
  buyButton: string;
  /** The Buy of something else at the same price; the Horse Trader has one Buy for both sexes. */
  otherBuyButton: string;
  price: number;
  bought: (_money: number) => Record<string, unknown>;
}

const shops: Shop[] = [
  {
    shop: 'Horse Trader',
    Page: HorseTraderPage,
    buyPath: '*/api/v1/marketplace/store/buy',
    buyButton: 'buy-horse-button',
    otherBuyButton: 'buy-horse-button',
    price: 1000,
    bought: (newBalance) => ({ horse: { id: 7, name: 'Comet' }, pricePaid: 1000, newBalance }),
  },
  {
    shop: 'Tack Shop',
    Page: TackShopPage,
    buyPath: '*/api/v1/tack-shop/purchase',
    buyButton: `buy-${saddle.id}`,
    otherBuyButton: `buy-${otherSaddle.id}`,
    price: 500,
    bought: (remainingMoney) => ({ item: saddle, cost: 500, remainingMoney }),
  },
  {
    shop: 'Feed Shop',
    Page: FeedShopPage,
    buyPath: '*/api/v1/feed-shop/purchase',
    buyButton: `buy-${feed.id}`,
    otherBuyButton: `buy-${otherFeed.id}`,
    price: 100,
    bought: (remainingMoney) => ({ inventoryItem: { id: 'feed-basic' }, remainingMoney }),
  },
];

/** What stands on every page: the balance, the event stream and the way to another page. */
function Shell() {
  const { data } = useProfile();
  useEventStream({ enabled: !!data, playerId: data?.user?.id });
  return (
    <>
      <p data-testid="balance">{data?.user?.money}</p>
      <Link to="/">Shop</Link>
      <Link to="/stable">Stable</Link>
      <Outlet />
    </>
  );
}

describe.each(shops)('$shop after a dropped connection (Equoria-vnu9z)', (shop) => {
  const { Page, buyPath, buyButton, otherBuyButton, price, bought } = shop;
  let client: QueryClient;
  let money: number;
  let profileReads: number;
  /** The keys sent, and those that were charged. */
  let sent: string[];
  let charged: Set<string>;
  /** Whether the shop has saved a purchase by the time its connection is cut. */
  let savesAtOnce: boolean;
  /** How many answers are lost before the first one comes. */
  let lostAnswers: number;
  /** The press, counted from 1, that a busy server turns away with this status. */
  let busy: { turn: number; status: number } | undefined;

  /** As the server does it: one key is charged once. */
  function save(key: string) {
    const repeated = charged.has(key);
    if (!repeated) {
      charged.add(key);
      money -= price;
    }
    return repeated;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    FakeEventSource.reset();
    vi.stubGlobal('EventSource', FakeEventSource);
    client = createAppQueryClient();
    money = start;
    profileReads = 0;
    sent = [];
    charged = new Set();
    savesAtOnce = true;
    lostAnswers = 1;
    busy = undefined;
    server.use(
      http.get('*/api/v1/auth/profile', () => {
        profileReads += 1;
        return ok({ user: { id: 'ada', username: 'ada', money, role: 'user' } });
      }),
      http.get('*/api/v1/breeds', () => ok([{ id: 1, name: 'Thoroughbred' }])),
      http.get('*/api/v1/tack-shop/inventory', () =>
        ok({
          items: [saddle, otherSaddle],
          categories: { saddle: [saddle, otherSaddle] },
          categoryDisplayNames: { saddle: 'Saddles' },
        })
      ),
      http.get('*/api/v1/feed-shop/catalog', () => ok([feed, otherFeed])),
      http.post(buyPath, ({ request }) => {
        const key = request.headers.get('Idempotency-Key') ?? '';
        sent.push(key);
        if (sent.length === busy?.turn) {
          return HttpResponse.json({ success: false, message: 'Busy' }, { status: busy.status });
        }
        if (sent.length > lostAnswers) {
          const repeated = save(key);
          return ok({ ...bought(money), ...(repeated && { repeated }) });
        }
        if (savesAtOnce) save(key);
        return HttpResponse.error();
      })
    );
  });

  afterEach(async () => {
    cleanup();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    client.clear();
    noteSignedOut();
    vi.unstubAllGlobals();
  });

  async function open() {
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route element={<Shell />}>
              <Route path="/" element={<Page />} />
              <Route path="/stable" element={<p>My Stable</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await shows(start);
    await waitFor(() => expect(FakeEventSource.all).toHaveLength(1));
    act(() => FakeEventSource.last.openFor('ada'));
  }

  const shows = (balance: number) =>
    waitFor(() => expect(screen.getByTestId('balance')).toHaveTextContent(String(balance)));

  async function pressBuy(what: 'first' | 'other' = 'first') {
    // What an earlier purchase changed on the page stands by then.
    await waitFor(() => expect(client.isFetching()).toBe(0));
    const button = await screen.findByTestId(what === 'first' ? buyButton : otherBuyButton);
    const sex = screen.queryByRole('button', { name: what === 'first' ? 'Mare' : 'Stallion' });
    if (sex) fireEvent.click(sex);
    const breed = screen.queryByLabelText<HTMLInputElement>('Breed');
    if (breed && breed.value === '') {
      await waitFor(() => expect(breed).toBeEnabled());
      fireEvent.focus(breed);
      fireEvent.mouseDown(await screen.findByRole('option', { name: 'Thoroughbred' }));
    }
    await waitFor(() => expect(button).toBeEnabled());
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    const before = sent.length;
    fireEvent.click(button);
    await waitFor(() => expect(sent).toHaveLength(before + 1));
    await waitFor(() => expect(client.isMutating()).toBe(0));
  }

  /** The press whose answer is lost together with the event stream. */
  async function pressAndLoseConnection() {
    await pressBuy();
    act(() => FakeEventSource.last.drop());
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
  }

  /** The browser opens the stream again, and the page catches up by itself. */
  async function connectionReturns() {
    const before = profileReads;
    act(() => FakeEventSource.last.openFor('ada'));
    await waitFor(() => expect(profileReads).toBe(before + 1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }

  async function goTo(page: 'Shop' | 'Stable') {
    fireEvent.click(screen.getByRole('link', { name: page }));
    if (page === 'Stable') await screen.findByText('My Stable');
    else await screen.findByTestId(buyButton);
  }

  it('Buy is the same press while the message stands, although the page caught up', async () => {
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start - price);
    expect(screen.getByText(tryAgain)).toBeInTheDocument();

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await waitFor(() => expect(screen.queryByText(tryAgain)).not.toBeInTheDocument());

    // Answered: the next press is another purchase.
    await pressBuy();
    expect(charged.size).toBe(2);
  });

  it('Buy is the same press when the purchase was saved after the page caught up', async () => {
    savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start);
    save(sent[0]);

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
  });

  it('Buy is the same press when the purchase pressed after it was not answered either', async () => {
    lostAnswers = 2;
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
    expect(sent[1]).not.toBe(sent[0]);
    await connectionReturns();
    await shows(start - 2 * price);
    expect(screen.getByText(tryAgain)).toBeInTheDocument();

    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(2);
  });

  it.each([429, 503])(
    'Buy is the same press when the purchase pressed after it met a busy shop (%i)',
    async (status) => {
      busy = { turn: 2, status };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await connectionReturns();
      await shows(start - price);

      await pressBuy();
      expect(sent[2]).toBe(sent[0]);
      expect(charged.size).toBe(1);
    }
  );

  it.each([429, 503])(
    'Buy of the older purchase after a busy answer (%i) leaves the newer one the same press',
    async (status) => {
      lostAnswers = 2;
      busy = { turn: 3, status };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await pressBuy('other');
      expect(sent[2]).toBe(sent[1]);

      await pressBuy();
      expect(sent[3]).toBe(sent[0]);
      await shows(start - 2 * price);

      await pressBuy('other');
      expect(sent[4]).toBe(sent[1]);
      expect(charged.size).toBe(2);
    }
  );

  it('Buy buys once the player left the message behind and the balance changed', async () => {
    await open();
    await pressAndLoseConnection();
    await goTo('Stable');
    await connectionReturns();
    await shows(start - price);
    await goTo('Shop');
    expect(screen.queryByText(tryAgain)).not.toBeInTheDocument();

    await pressBuy();
    expect(sent[1]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
  });

  it('Buy buys once the balance changed and the player then left the message behind', async () => {
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start - price);
    await goTo('Stable');
    await goTo('Shop');

    await pressBuy();
    expect(sent[1]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
  });

  it('Buy is the same press when the message was left behind but the balance is as before', async () => {
    savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await goTo('Stable');
    await connectionReturns();
    await shows(start);
    save(sent[0]);
    await goTo('Shop');

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
  });
});
