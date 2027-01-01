/**
 * The Horse Trader, the Tack Shop and the Feed Shop after a dropped connection
 * (Equoria-vnu9z): the answer to a purchase is lost, and the live event stream with it.
 * Pressing Buy for the same thing again is the same press, charged once, whatever the page did
 * meanwhile: it read the balance by itself, bought something else, was left or was reloaded.
 * The page says that the earlier purchase went through, and the press after that buys.
 *
 * Real pages, hooks, event stream, transport and app QueryClient; MSW answers the network.
 * Only EventSource is a stand-in, because jsdom has none.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import FeedShopPage from '../FeedShopPage';
import HorseTraderPage from '../HorseTraderPage';
import TackShopPage from '../TackShopPage';
import { tackShopKeys } from '@/hooks/api/useTackShop';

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
  countsIn: ['Dressage'],
};
const otherSaddle = {
  ...saddle,
  id: 'jumping-saddle',
  name: 'Jumping Saddle',
  countsIn: ['Show Jumping'],
};
const plume = { ...saddle, id: 'parade-plume', category: 'decorative', name: 'Parade Plume' };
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
  /** What the page says when nothing was charged, and the part of it that says it. */
  notice: string;
  noticeIn: string;
  /** The words of a purchase made now; the Feed Shop has none, only the balance. */
  doneWords?: RegExp;
}

const shops: Shop[] = [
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

describe.each(shops)('$shop after a dropped connection (Equoria-vnu9z)', (shop) => {
  const { Page, buyPath, buyButton, otherBuyButton, price, bought, notice } = shop;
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
  /** Further presses, counted from 1, that the shop turns away with these statuses. */
  let turnedAway: Record<number, number>;
  /** Presses, counted from 1, that the shop answers only when the test says so. */
  let held: Record<number, Promise<void>>;

  /** Declared for one shop only: GitHub's run refuses skipped tests. */
  const onlyAt = (name: string) => (title: string, run: () => Promise<void>) => {
    if (shop.shop === name) it(title, run);
  };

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
    turnedAway = {};
    held = {};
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
      http.post(buyPath, async ({ request }) => {
        const key = request.headers.get('Idempotency-Key') ?? '';
        sent.push(key);
        const turn = sent.length;
        const status = turn === busy?.turn ? busy.status : turnedAway[turn];
        if (status) {
          return HttpResponse.json({ success: false, message: 'No' }, { status });
        }
        await held[turn];
        if (turn > lostAnswers) {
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

  async function open(balance = start) {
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
    await shows(balance);
    await waitFor(() => expect(FakeEventSource.all).toHaveLength(1));
    act(() => FakeEventSource.last.openFor('ada'));
  }

  const shows = (balance: number) =>
    waitFor(() => expect(screen.getByTestId('balance')).toHaveTextContent(String(balance)));

  /** Press Buy, and wait only until the shop has the press. */
  async function click(what: 'first' | 'other' = 'first') {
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
  }

  async function pressBuy(what: 'first' | 'other' = 'first') {
    await click(what);
    await waitFor(() => expect(client.isMutating()).toBe(0));
  }

  /** The shop keeps the answer of the press `turn` until the returned function is called. */
  function hold(turn: number) {
    let release: () => void = () => undefined;
    held[turn] = new Promise<void>((resolve) => (release = resolve));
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

  it('Buy is told first, then buys, when the player left the message behind and the balance changed', async () => {
    await open();
    await pressAndLoseConnection();
    await goTo('Stable');
    await connectionReturns();
    await shows(start - price);
    await goTo('Shop');
    expect(screen.queryByText(tryAgain)).not.toBeInTheDocument();

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(sent[2]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
    isNotTold();
  });

  it('Buy is told first, then buys, when the balance changed and the player then left the message behind', async () => {
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start - price);
    await goTo('Stable');
    await goTo('Shop');

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(sent[2]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
    isNotTold();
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

  it('says that the earlier purchase went through, and the next press buys', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy();
    expect(charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(sent[2]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
    isNotTold();
  });

  it('is told when something else was bought between the lost answer and the press', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    await shows(start - 2 * price);

    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(2);
    await isTold();
  });

  it('is told when the page was loaded again after the lost answer', async () => {
    await open();
    await pressAndLoseConnection();
    cleanup();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    client.clear();
    client = createAppQueryClient();
    FakeEventSource.reset();
    await open(start - price);

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();
  });

  it('is still told at the next press when the shop was left while that answer was on its way', async () => {
    await open();
    await pressAndLoseConnection();
    const answer = hold(2);
    await click();
    await goTo('Stable');
    answer();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await goTo('Shop');
    isNotTold();

    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(charged.size).toBe(2);
  });

  it('buys with the usual words when nothing had been charged for the lost press', async () => {
    savesAtOnce = false;
    await open();
    await pressAndLoseConnection();

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await shows(start - price);
    if (shop.doneWords) expect(await screen.findByText(shop.doneWords)).toBeInTheDocument();
    isNotTold();
  });

  onlyAt('Horse Trader')('keeps the chosen breed after the notice', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy();
    await isTold();

    expect(screen.getByLabelText('Breed')).toHaveValue('Thoroughbred');
    expect(screen.getByTestId(buyButton)).toBeEnabled();
  });

  onlyAt('Horse Trader')('is told after the purchase of the other sex was refused', async () => {
    turnedAway = { 2: 403 };
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');

    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();
  });

  onlyAt('Feed Shop')(
    'is told when a busy answer shows while another tier is being answered',
    async () => {
      turnedAway = { 3: 429 };
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click('other');
      await click();
      await waitFor(() => expect(client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(client.isMutating()).toBe(0));

      await pressBuy();
      expect(sent[3]).toBe(sent[0]);
      expect(charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Feed Shop')(
    'is told, and then buys, after other tiers were refused and its own press met a busy shop',
    async () => {
      turnedAway = { 2: 400, 3: 503, 4: 400 };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await pressBuy();
      await pressBuy('other');

      await pressBuy();
      expect(sent[4]).toBe(sent[0]);
      expect(charged.size).toBe(1);
      await isTold();

      await pressBuy();
      expect(charged.size).toBe(2);
    }
  );

  onlyAt('Feed Shop')(
    'is still told at the next press when another tier was pressed before that answer came',
    async () => {
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click();
      await click('other');
      await waitFor(() => expect(client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(client.isMutating()).toBe(0));
      isNotTold();

      await pressBuy();
      expect(sent[3]).toBe(sent[0]);
      expect(charged.size).toBe(2);
      await isTold();

      await pressBuy();
      expect(charged.size).toBe(3);
    }
  );

  it('buys a second one at once after a purchase that was answered', async () => {
    lostAnswers = 0;
    await open();

    await pressBuy();
    await shows(start - price);
    isNotTold();
    await pressBuy();
    await shows(start - 2 * price);
    expect(sent[1]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
    isNotTold();
  });

  /** Design rows 7 and 9: two lost answers, and the second purchase is answered first. */
  it.each([
    { row: 7, refused: false },
    { row: 9, refused: true },
  ])(
    'is told of the older of two lost purchases after the newer one was answered (row $row)',
    async ({ refused }) => {
      lostAnswers = 2;
      if (refused) turnedAway = { 3: 400 };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      // B again: refused in row 9, answered in row 7.
      await pressBuy('other');

      await pressBuy();
      expect(sent[sent.length - 1]).toBe(sent[0]);
      expect(charged.size).toBe(2);
      await isTold();

      if (refused) {
        // The refused one had been paid too: it is the same press still.
        await pressBuy('other');
        expect(sent[sent.length - 1]).toBe(sent[1]);
        expect(charged.size).toBe(2);
      }
    }
  );

  it('is told when the lost purchase was saved after a newer one was answered (row 11)', async () => {
    savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    save(sent[0]);

    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(2);
    await isTold();
  });

  it('is told when something bought between a refusal and the press (row 12)', async () => {
    // The first thing is refused, the other one lost, the first bought, the other wanted again.
    turnedAway = { 1: 400 };
    lostAnswers = 2;
    await open();
    await pressBuy();
    await pressBuy('other');
    await pressBuy();
    expect(charged.size).toBe(2);
    isNotTold();

    await pressBuy('other');
    expect(sent[3]).toBe(sent[1]);
    expect(charged.size).toBe(2);
    expect(await screen.findByText(/nothing was charged this time/)).toBeInTheDocument();
    await pressBuy('other');
    expect(charged.size).toBe(3);
  });

  it('is told after a 504 for a purchase the shop was still saving (row 21)', async () => {
    busy = { turn: 1, status: 504 };
    lostAnswers = 0;
    await open();
    await pressBuy();
    save(sent[0]);

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await isTold();
  });

  it('keeps the key of a first press that was refused, and buys with it (row 23)', async () => {
    turnedAway = { 1: 400 };
    lostAnswers = 0;
    await open();
    await pressBuy();
    expect(charged.size).toBe(0);

    await pressBuy();
    expect(sent[1]).toBe(sent[0]);
    expect(charged.size).toBe(1);
    await shows(start - price);
    isNotTold();
  });

  it('is told in both tabs when the tab was duplicated after the loss (row 24)', async () => {
    await open();
    await pressAndLoseConnection();
    const copied = Object.entries({ ...sessionStorage });

    await pressBuy();
    await isTold();
    await pressBuy();
    const firstTabs = sent[sent.length - 1];
    expect(charged.size).toBe(2);

    // The other tab: the storage as it was copied, and a page of its own.
    cleanup();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    client.clear();
    client = createAppQueryClient();
    FakeEventSource.reset();
    sessionStorage.clear();
    for (const [name, value] of copied) sessionStorage.setItem(name, value);
    await open(start - 2 * price);

    await pressBuy();
    expect(sent[sent.length - 1]).toBe(sent[0]);
    expect(charged.size).toBe(2);
    await isTold();
    await pressBuy();
    expect(sent[sent.length - 1]).not.toBe(firstTabs);
    expect(charged.size).toBe(3);
  });

  it('is told once, and then buys, when the browser blocks its storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
      vi.spyOn(Storage.prototype, method).mockImplementation(blocked)
    );
    try {
      await open();
      await pressAndLoseConnection();
      await pressBuy();
      expect(sent[1]).toBe(sent[0]);
      expect(charged.size).toBe(1);
      await isTold();

      await pressBuy();
      expect(sent[2]).not.toBe(sent[0]);
      expect(charged.size).toBe(2);
      isNotTold();
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  onlyAt('Feed Shop')(
    'is told of the older of two tiers bought at once, whose loss was never shown (row 10)',
    async () => {
      await open();
      const answer = hold(1);
      await click();
      await click('other');
      await waitFor(() => expect(client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(client.isMutating()).toBe(0));

      await pressBuy();
      expect(sent[2]).toBe(sent[0]);
      expect(charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Feed Shop')('buys another number of packs as another order (row 26)', async () => {
    await open();
    await pressAndLoseConnection();
    fireEvent.click(screen.getByTestId(`pack-increment-${feed.id}`));
    await pressBuy();
    expect(sent[1]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
    isNotTold();

    fireEvent.click(screen.getByTestId(`pack-decrement-${feed.id}`));
    await pressBuy();
    expect(sent[2]).toBe(sent[0]);
    expect(charged.size).toBe(2);
    await isTold();
  });

  const filterBy = (discipline: string) =>
    fireEvent.change(screen.getByLabelText('Filter by discipline'), {
      target: { value: discipline },
    });

  /** The saddle's answer is lost, and the filter hides its card while it is pressed again. */
  async function answerComesWhileHidden() {
    await open();
    await pressAndLoseConnection();
    const answer = hold(2);
    await click();
    filterBy('Show Jumping');
    expect(screen.queryByTestId(buyButton)).not.toBeInTheDocument();
    answer();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  }

  onlyAt('Tack Shop')(
    'is told at the next press when a filter hid the card as the answer came',
    async () => {
      await answerComesWhileHidden();
      await goTo('Stable');
      await goTo('Shop');

      await pressBuy();
      expect(sent[2]).toBe(sent[0]);
      expect(charged.size).toBe(1);
      await isTold();
    }
  );

  onlyAt('Tack Shop')(
    'is told when something else was bought while the filter hid the card',
    async () => {
      await answerComesWhileHidden();
      await pressBuy('other');
      filterBy('All');

      await pressBuy();
      expect(sent[3]).toBe(sent[0]);
      expect(charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Tack Shop')('says it when the filter is cleared, and the next press buys', async () => {
    await answerComesWhileHidden();
    filterBy('All');
    await isTold();

    await pressBuy();
    expect(sent[2]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
  });

  onlyAt('Tack Shop')(
    'is told at the next press when the list failed to load as the answer came',
    async () => {
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click();
      server.use(
        http.get('*/api/v1/tack-shop/inventory', () =>
          HttpResponse.json({ success: false, message: 'No' }, { status: 404 })
        )
      );
      await act(() => client.invalidateQueries({ queryKey: tackShopKeys.inventory() }));
      expect(await screen.findByTestId('tack-shop-error')).toBeInTheDocument();
      answer();
      await waitFor(() => expect(client.isMutating()).toBe(0));
      await goTo('Stable');
      server.use(
        http.get('*/api/v1/tack-shop/inventory', () =>
          ok({
            items: [saddle, otherSaddle],
            categories: { saddle: [saddle, otherSaddle] },
            categoryDisplayNames: { saddle: 'Saddles' },
          })
        )
      );
      await goTo('Shop');

      await pressBuy();
      expect(sent[2]).toBe(sent[0]);
      expect(charged.size).toBe(1);
      await isTold();
    }
  );

  onlyAt('Tack Shop')('says it for a decoration whatever the filter, and then buys', async () => {
    server.use(
      http.get('*/api/v1/tack-shop/inventory', () =>
        ok({ items: [saddle, plume], categories: { saddle: [saddle], decorative: [plume] } })
      )
    );
    await open();
    filterBy('Show Jumping');
    const buy = async () => {
      const button = await screen.findByTestId(`buy-${plume.id}`);
      await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
      fireEvent.click(button);
      await waitFor(() => expect(client.isMutating()).toBe(0));
    };
    await buy();
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
    await buy();
    expect(await screen.findByText(/nothing was charged this time/)).toBeInTheDocument();
    await buy();
    expect(sent[2]).not.toBe(sent[0]);
    expect(charged.size).toBe(2);
  });
});
