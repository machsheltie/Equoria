/**
 * Buy on the Sale Catalog has the newest price, whatever was asked, refused and answered in
 * between, and a refusal is said where the player pressed (Equoria-aqxv4.7). What the old
 * Marketplace window held in ListingDetailDialog.freshPress (Equoria-s942n, Equoria-gt5pt) and
 * refusedActionsShowAtTheButton (Equoria-bvddn.40).
 *
 * The real page, hooks and API client; only the network is answered here, as the server does.
 */
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerSearch,
  lineOf,
  saleHorse,
} from '@/components/marketplace/__tests__/saleCatalogHarness';
import { horseMarketplaceApi, type MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseMarketplacePage from '../HorseMarketplacePage';

const mare = saleHorse({ id: 77, name: 'Nimbus', color: 'Golden Bay', sale: { price: 1000 } });

/** The mare as the server has her. */
let now: MarketplaceSearchHorse;
let sent: { price: number; color: string | null }[];
/** Reads of the book, and of the mare alone after a refusal, that wait to be let go. */
let held: { book?: (() => void)[]; mare?: (() => void)[] };
let isDown: boolean;
/** When set, every purchase is answered with this. */
let refusal: { status: number; code?: string } | undefined;
/** What happens on the server just after a purchase was refused for her color. */
let afterColorRefusal: (() => void) | undefined;
let client: QueryClient;

const horsesAre = (horses: MarketplaceSearchHorse[]) =>
  HttpResponse.json({
    success: true,
    data: { horses, pagination: { page: 1, limit: 30, total: horses.length, totalPages: 1 } },
  });
const refused = (status: number, more: object = {}) =>
  HttpResponse.json({ success: false, message: 'server words', ...more }, { status });

beforeEach(() => {
  const plain = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...plain(query),
    matches: query === '(min-width: 60em)',
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  now = mare;
  sent = [];
  held = {};
  isDown = false;
  refusal = undefined;
  afterColorRefusal = undefined;
  answerSearch();
  server.use(
    http.get('*/api/v1/marketplace/shortlist', () => horsesAre([])),
    // Each read answers with the mare as she was when it was asked.
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      const query = new URL(request.url).searchParams;
      const asked = now;
      const waiting = query.has('horseId') ? held.mare : held.book;
      if (waiting) await new Promise<void>((resolve) => waiting.push(resolve));
      if (isDown) return refused(400);
      const color = query.get('color');
      return horsesAre(!color || color === asked.color ? [asked] : []);
    }),
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
      const shown = (await request.json()) as (typeof sent)[number];
      sent.push(shown);
      if (refusal) return refused(refusal.status, { code: refusal.code });
      const price = now.sale!.price;
      if (shown.price !== price) {
        return refused(409, { code: 'priceChanged', data: { currentPrice: price } });
      }
      if (shown.color !== now.color) {
        afterColorRefusal?.();
        return refused(409, { code: 'colorChanged' });
      }
      return HttpResponse.json({
        success: true,
        data: {
          horseName: 'Nimbus',
          salePrice: price,
          sellerUsername: 'Alder Hollow',
          saleId: 1,
          newBalance: 0,
        },
      });
    })
  );
});
afterEach(() => {
  [...(held.book ?? []), ...(held.mare ?? [])].forEach((letGo) => letGo());
  client.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ring = () => screen.getByRole('region', { name: 'In the ring' });
const buyButton = () => screen.getByRole('button', { name: /^Buy for/ });
const showsPrice = (price: string) => screen.findByRole('button', { name: `Buy for ${price} EQ` });
const settle = () => act(() => delay(60));
const costs = (price: number) => {
  now = { ...now, sale: { price } };
};
const recolor = () => {
  now = { ...now, color: 'Copper Bay' };
};
const showsCopper = () => within(ring()).findByText(lineOf('Copper Bay · #77'));

async function openPage(address = '', money = 5000) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter initialEntries={[`/marketplace/horses${address}`]}>
          <HorseMarketplacePage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await showsPrice('1,000');
}

/** A press of its own, once Buy waits for nothing and its terms were there to be seen. */
async function press() {
  await waitFor(() => expect(buyButton()).not.toHaveAttribute('aria-disabled'));
  await act(() => delay(600));
  const before = sent.length;
  await userEvent.click(buyButton());
  await waitFor(() => expect(sent).toHaveLength(before + 1));
  await settle();
}

async function readBook(price: number) {
  costs(price);
  void client.invalidateQueries({ queryKey: ['marketplace', 'search'] });
  await settle();
}

describe('the price on Buy after a refusal at a higher one', () => {
  it('is a lower one read since, and nothing is left to buy once she is bought', async () => {
    await openPage();
    costs(9000);
    await press();
    await showsPrice('9,000');
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');

    await readBook(1500);
    await showsPrice('1,500');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1000, 1500]);
    expect(await screen.findByTestId('cinematic-moment-subtitle')).toHaveTextContent(
      'Nimbus is now in your stable!'
    );
    expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
  });

  it('is not one that the book was asked for before the refusal', async () => {
    await openPage();
    recolor();
    held.book = [];
    await press();
    await showsCopper();
    // The book is still on its way, with her old price.
    expect(held.book.length).toBeGreaterThan(0);
    costs(3000);
    await press();
    await showsPrice('3,000');
    held.book.splice(0, 1).forEach((letGo) => letGo());
    await settle();
    await showsPrice('3,000');
    held.book.forEach((letGo) => letGo());
    await settle();
    await showsPrice('3,000');
  });

  it('is that of a newer read of the book, not of her own older read', async () => {
    await openPage();
    recolor();
    held.mare = [];
    await press();
    expect(held.mare).toHaveLength(1);
    await readBook(2000);
    await showsPrice('2,000');
    held.mare[0]();
    await settle();
    await showsPrice('2,000');
    held.mare = undefined;
    await press();
    expect(sent.at(-1)).toEqual({ price: 2000, color: 'Copper Bay' });
    expect(await screen.findByTestId('cinematic-moment-subtitle')).toBeInTheDocument();
  });

  it('is still that of the refusal after another one that gives no price', async () => {
    await openPage();
    costs(2000);
    isDown = true;
    await press();
    await showsPrice('2,000');
    recolor();
    await press();
    await showsPrice('2,000');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1000, 2000, 2000]);
  });

  it('is not that of the refusal again once a newer read gave a lower one', async () => {
    await openPage();
    costs(3000);
    await press();
    await showsPrice('3,000');
    await readBook(2000);
    await showsPrice('2,000');
    recolor();
    // Nothing read after this refusal is answered yet.
    held = { book: [], mare: [] };
    await press();
    expect(within(ring()).getByRole('alert')).toHaveTextContent(/changed color/);
    await showsPrice('2,000');
  });

  it('is the one of a second refusal, though a lower one was read before it', async () => {
    await openPage();
    costs(2000);
    await press();
    await readBook(2000);
    await showsPrice('2,000');
    costs(3000);
    const waiting = { book: [] as (() => void)[], mare: [] as (() => void)[] };
    held = waiting;
    await press();
    await showsPrice('3,000');
    held = {};
    [...waiting.mare, ...waiting.book].forEach((letGo) => letGo());
    await settle();
    await showsPrice('3,000');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1000, 2000, 3000]);
  });

  it('is the one her row in the book has, higher or lower, and a refusal says why', async () => {
    await openPage();
    costs(2000);
    await press();
    await readBook(3000);
    await showsPrice('3,000');
    await readBook(1500);
    await showsPrice('1,500');
    costs(1800);
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1000, 1500]);
    await showsPrice('1,800');
    expect(within(ring()).getByRole('alert')).toHaveTextContent(/price changed/i);
  });

  it('is a lower one read long after the refusal too', async () => {
    // Longer than a query that nobody watches is kept.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openPage();
    costs(9000);
    await press();
    await showsPrice('9,000');
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    await readBook(1500);
    await showsPrice('1,500');
  });

  it('is the one read with the new color, when the search holds her no more', async () => {
    await openPage('?color=Golden+Bay');
    costs(2000);
    await press();
    await showsPrice('2,000');
    recolor();
    afterColorRefusal = () => costs(1500);
    await press();
    await showsCopper();
    await showsPrice('1,500');
    await press();
    expect(sent.at(-1)).toEqual({ price: 1500, color: 'Copper Bay' });
  });
});

describe('a refusal is said where the player pressed, never in the server’s words', () => {
  it('for a purchase refused without a code: in the ring', async () => {
    await openPage();
    refusal = { status: 400 };
    await press();
    expect(await within(ring()).findByRole('alert')).toHaveTextContent(
      "That horse couldn't be bought. Your EQ may not cover the price, or it's no longer for sale."
    );
    expect(screen.queryByText(/server words/)).not.toBeInTheDocument();
  });

  it('for a listing that could not be taken off: in Edit listing, for that horse only', async () => {
    const listing = (id: number, name: string) => ({
      id,
      name,
      breed: 'Arabian',
      age: 5,
      sex: 'Mare',
      imageUrl: null,
      sale: { price: 25_000 },
      stud: null,
    });
    server.use(
      http.get('*/api/v1/marketplace/my-listings', () =>
        HttpResponse.json({
          success: true,
          data: [listing(31, 'Stardust'), listing(32, 'Drizzle')],
          pagination: { page: 1, limit: 30, total: 2, totalPages: 1 },
        })
      ),
      http.delete('*/api/v1/marketplace/list/:horseId', () => refused(409))
    );
    await openPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'My listings' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Stardust' }));
    await user.click(await screen.findByRole('button', { name: 'Take off sale' }));
    const words = 'That listing changed. The horse may already be sold or off the Marketplace.';
    expect(await screen.findByText(words)).toBeInTheDocument();
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(words);
    expect(screen.getAllByText(words)).toHaveLength(1);
    const edit = within(screen.getByText(words).closest<HTMLElement>('[role="dialog"]')!);
    expect(edit.getByRole('button', { name: 'Take off sale' })).toBeInTheDocument();
    expect(screen.queryByText(/server words/)).not.toBeInTheDocument();

    await user.click(edit.getByRole('button', { name: 'Close' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Drizzle' }));
    await screen.findByRole('button', { name: 'Take off sale' });
    expect(screen.queryByText(words)).not.toBeInTheDocument();
  });
});

/** A search asked before the change, and answered only after it, knows the mare as she was. */
describe('a search that was under way while a horse changed', () => {
  const searching = { queryKey: ['marketplace', 'search', 'another search'] };
  const searchNow = () => {
    held.book = [];
    const found = new QueryObserver(client, {
      ...searching,
      queryFn: () => horseMarketplaceApi.search({ forSale: true, atStud: true }, 30),
      staleTime: 60_000,
    });
    return { found, stop: found.subscribe(() => undefined) };
  };
  const pricesIn = ({ found }: ReturnType<typeof searchNow>) =>
    found.getCurrentResult().data?.horses.map(({ sale }) => sale?.price);
  const letAnswersGo = async () => {
    const waiting = held.book ?? [];
    held.book = undefined;
    waiting.forEach((letGo) => letGo());
    await settle();
  };

  it('does not put a bought mare back on sale', async () => {
    server.use(
      http.post('*/api/v1/marketplace/buy/:horseId', () => {
        now = { ...now, sale: null };
        return HttpResponse.json({ success: true, data: { horseName: 'Nimbus', newBalance: 0 } });
      })
    );
    await openPage();
    await act(() => delay(600));
    const search = searchNow();
    await waitFor(() => expect(held.book).toHaveLength(1));
    await userEvent.click(buyButton());
    await screen.findByText('Nimbus is now in your stable!');
    await settle();
    await letAnswersGo();
    await waitFor(() => expect(pricesIn(search)).toEqual([undefined]));
    search.stop();
  });

  it.each([
    ['a changed price', 'Save changes', [1500]],
    ['a mare taken off sale', 'Take off sale', [undefined]],
  ])('does not undo %s', async (_what, button, after) => {
    const change = () => {
      now = { ...now, sale: button === 'Take off sale' ? null : { price: 1500 } };
      return HttpResponse.json({ success: true, data: {} });
    };
    server.use(
      http.get('*/api/v1/marketplace/my-listings', () =>
        HttpResponse.json({
          success: true,
          data: [{ ...now, sale: { price: 1000 }, stud: null }],
          pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
        })
      ),
      http.patch('*/api/v1/marketplace/list/:horseId', change),
      http.delete('*/api/v1/marketplace/list/:horseId', change)
    );
    await openPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'My listings' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Nimbus' }));
    const price = await screen.findByLabelText('Sale price EQ');
    if (button === 'Save changes') {
      await user.clear(price);
      await user.type(price, '1500');
    }
    const search = searchNow();
    await waitFor(() => expect(held.book).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(price).not.toBeInTheDocument());
    await settle();
    await letAnswersGo();
    await waitFor(() => expect(pricesIn(search)).toEqual(after));
    search.stop();
  });
});
