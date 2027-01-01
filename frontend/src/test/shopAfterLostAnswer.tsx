/**
 * The real shop pages over an MSW server that charges one key once, for the tests of a
 * purchase whose answer is lost (Equoria-vnu9z). Only EventSource is a stand-in, because
 * jsdom has none.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { FakeEventSource } from '@/test/fakeEventSource';
import { useEventStream } from '@/hooks/api/useEventStream';
import { useProfile } from '@/hooks/useAuth';
import { noteSignedOut } from '@/lib/keptPage';
import { createAppQueryClient } from '@/lib/queryClient';
import FeedShopPage from '@/pages/FeedShopPage';
import HorseTraderPage from '@/pages/HorseTraderPage';
import TackShopPage from '@/pages/TackShopPage';

export const start = 5000;
export const tryAgain = /Check your connection and try again/;

export const ok = (data: unknown) => HttpResponse.json({ success: true, data });

export const saddle = {
  id: 'dressage-saddle',
  category: 'saddle',
  name: 'Dressage Saddle',
  description: 'A saddle made for Dressage.',
  cost: 500,
  tier: 'quality',
  disciplines: ['Dressage'],
  countsIn: ['Dressage'],
};
export const otherSaddle = {
  ...saddle,
  id: 'jumping-saddle',
  name: 'Jumping Saddle',
  countsIn: ['Show Jumping'],
};
export const plume = {
  ...saddle,
  id: 'parade-plume',
  category: 'decorative',
  name: 'Parade Plume',
};
export const feed = {
  id: 'basic',
  name: 'Basic Feed',
  description: 'Standard nutrition.',
  packPrice: 100,
  perUnit: 1,
  statRollPct: 5,
  pregnancyBonusPct: 2,
};
const otherFeed = { ...feed, id: 'performance', name: 'Performance Feed' };

export interface Shop {
  shop: string;
  Page: React.FC;
  buyPath: string;
  buyButton: string;
  /** The Buy of something else at the same price; the Horse Trader has one Buy for both sexes. */
  otherBuyButton: string;
  price: number;
  bought: (_money: number) => Record<string, unknown>;
  /** What the page says when nothing was charged, and the part of it that says it. */
  notice: string;
  noticeIn: string;
  /** The words of a purchase made now; the Feed Shop has none, only the balance. */
  doneWords?: RegExp;
}

export const shops: Shop[] = [
  {
    shop: 'Horse Trader',
    Page: HorseTraderPage,
    buyPath: '*/api/v1/marketplace/store/buy',
    buyButton: 'buy-horse-button',
    otherBuyButton: 'buy-horse-button',
    price: 1000,
    // Only id and name: what the shop sends of a horse that has left the stable.
    bought: (newBalance) => ({ horse: { id: 7, name: 'Comet' }, pricePaid: 1000, newBalance }),
    notice:
      'Your earlier purchase of Comet went through, so nothing was charged this time. Press Buy Horse again for another horse.',
    noticeIn: 'horse-trader-page',
    doneWords: /Comet has been added to your stable/,
  },
  {
    shop: 'Tack Shop',
    Page: TackShopPage,
    buyPath: '*/api/v1/tack-shop/purchase',
    buyButton: `buy-${saddle.id}`,
    otherBuyButton: `buy-${otherSaddle.id}`,
    price: 500,
    bought: (remainingMoney) => ({ item: saddle, cost: 500, remainingMoney }),
    notice:
      'Your earlier purchase of Dressage Saddle went through, so nothing was charged this time. Press Buy again for another.',
    noticeIn: `tack-item-${saddle.id}`,
    doneWords: /Bought Dressage Saddle/,
  },
  {
    shop: 'Feed Shop',
    Page: FeedShopPage,
    buyPath: '*/api/v1/feed-shop/purchase',
    buyButton: `buy-${feed.id}`,
    otherBuyButton: `buy-${otherFeed.id}`,
    price: 100,
    bought: (remainingMoney) => ({ inventoryItem: { id: 'feed-basic' }, remainingMoney }),
    notice:
      'Your earlier purchase of 100 units of Basic Feed went through, so nothing was charged this time. Press Buy again for more.',
    noticeIn: `feed-tier-${feed.id}`,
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

/** The server's side of one test, and the page's client. */
export interface World {
  client: QueryClient;
  money: number;
  profileReads: number;
  /** The keys sent, and those that were charged. */
  sent: string[];
  charged: Set<string>;
  /** Whether the shop has saved a purchase by the time its connection is cut. */
  savesAtOnce: boolean;
  /** How many answers are lost before the first one comes. */
  lostAnswers: number;
  /** The press, counted from 1, that a busy server turns away with this status. */
  busy: { turn: number; status: number } | undefined;
  /** Further presses, counted from 1, that the shop turns away with these statuses. */
  turnedAway: Record<number, number>;
  /** Presses, counted from 1, that the shop answers only when the test says so. */
  held: Record<number, Promise<void>>;
}

const freshWorld = (): World => ({
  client: createAppQueryClient(),
  money: start,
  profileReads: 0,
  sent: [],
  charged: new Set(),
  savesAtOnce: true,
  lostAnswers: 1,
  busy: undefined,
  turnedAway: {},
  held: {},
});

/** Call inside the `describe` of one shop: it sets up and clears away each test. */
export function shopWorld(shop: Shop) {
  const { Page, buyPath, buyButton, otherBuyButton, price, bought, notice } = shop;
  const world = {} as World;

  /** Declared for one shop only: GitHub's run refuses skipped tests. */
  const onlyAt = (name: string) => (title: string, run: () => Promise<void>) => {
    if (shop.shop === name) it(title, run);
  };

  /** As the server does it: one key is charged once. */
  function save(key: string) {
    const repeated = world.charged.has(key);
    if (!repeated) {
      world.charged.add(key);
      world.money -= price;
    }
    return repeated;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    FakeEventSource.reset();
    vi.stubGlobal('EventSource', FakeEventSource);
    Object.assign(world, freshWorld());
    server.use(
      http.get('*/api/v1/auth/profile', () => {
        world.profileReads += 1;
        return ok({ user: { id: 'ada', username: 'ada', money: world.money, role: 'user' } });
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
      http.post(buyPath, async ({ request }) => {
        const key = request.headers.get('Idempotency-Key') ?? '';
        world.sent.push(key);
        const turn = world.sent.length;
        const status = turn === world.busy?.turn ? world.busy.status : world.turnedAway[turn];
        if (status) {
          return HttpResponse.json({ success: false, message: 'No' }, { status });
        }
        await world.held[turn];
        if (turn > world.lostAnswers) {
          const repeated = save(key);
          return ok({ ...bought(world.money), ...(repeated && { repeated }) });
        }
        if (world.savesAtOnce) save(key);
        return HttpResponse.error();
      })
    );
  });

  afterEach(async () => {
    cleanup();
    await waitFor(() => expect(world.client.isFetching()).toBe(0));
    world.client.clear();
    noteSignedOut();
    vi.unstubAllGlobals();
  });

  async function open(balance = start) {
    render(
      <QueryClientProvider client={world.client}>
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
    await shows(balance);
    await waitFor(() => expect(FakeEventSource.all).toHaveLength(1));
    act(() => FakeEventSource.last.openFor('ada'));
  }

  const shows = (balance: number) =>
    waitFor(() => expect(screen.getByTestId('balance')).toHaveTextContent(String(balance)));

  /** Press Buy, and wait only until the shop has the press. */
  async function click(what: 'first' | 'other' = 'first') {
    // What an earlier purchase changed on the page stands by then.
    await waitFor(() => expect(world.client.isFetching()).toBe(0));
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
    const before = world.sent.length;
    fireEvent.click(button);
    await waitFor(() => expect(world.sent).toHaveLength(before + 1));
  }

  async function pressBuy(what: 'first' | 'other' = 'first') {
    await click(what);
    await waitFor(() => expect(world.client.isMutating()).toBe(0));
  }

  /** The shop keeps the answer of the press `turn` until the returned function is called. */
  function hold(turn: number) {
    let release: () => void = () => undefined;
    world.held[turn] = new Promise<void>((resolve) => (release = resolve));
    return release;
  }

  /** The page says that the earlier purchase went through, where that purchase was pressed. */
  async function isTold() {
    const words = await within(screen.getByTestId(shop.noticeIn)).findByText(notice);
    expect(words).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/added to your stable|^Bought /)).not.toBeInTheDocument();
  }

  const isNotTold = () =>
    expect(screen.queryByText(/nothing was charged this time/)).not.toBeInTheDocument();

  /** The press whose answer is lost together with the event stream. */
  async function pressAndLoseConnection() {
    await pressBuy();
    act(() => FakeEventSource.last.drop());
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
  }

  /** The browser opens the stream again, and the page catches up by itself. */
  async function connectionReturns() {
    const before = world.profileReads;
    act(() => FakeEventSource.last.openFor('ada'));
    await waitFor(() => expect(world.profileReads).toBe(before + 1));
    await waitFor(() => expect(world.client.isFetching()).toBe(0));
  }

  async function goTo(page: 'Shop' | 'Stable') {
    fireEvent.click(screen.getByRole('link', { name: page }));
    if (page === 'Stable') await screen.findByText('My Stable');
    else await screen.findByTestId(buyButton);
  }

  return {
    world,
    onlyAt,
    save,
    open,
    shows,
    click,
    pressBuy,
    hold,
    isTold,
    isNotTold,
    pressAndLoseConnection,
    connectionReturns,
    goTo,
  };
}
