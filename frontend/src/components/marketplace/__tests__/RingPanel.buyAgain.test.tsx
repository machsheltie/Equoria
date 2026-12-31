/**
 * Buy in the ring comes back, at the price of today, when the horse can be bought again
 * (Equoria-aqxv4.7). What the old Marketplace window held in ListingDetailDialog.offSale
 * (Equoria-s942n) and ListingDetailDialog.freshPress (Equoria-gt5pt).
 *
 * The real catalog read, panel, hooks and API client; only the network is answered here.
 */
import { useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { answerSearch, lineOf, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

const beauty = saleHorse({ name: 'Elegant Beauty' });
const offSale = { ...beauty, sale: null };

/** A horse that leaves the page stays in the ring, as on the Sale Catalog. */
function Ring() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const kept = useRef<MarketplaceSearchHorse>(undefined);
  const horse = data?.horses[0] ?? kept.current;
  useEffect(() => {
    kept.current = horse;
  }, [horse]);
  return horse ? (
    <RingPanel horse={horse} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
  ) : null;
}

interface Refusal {
  status: number;
  code?: string;
  data?: object;
}
const priceIs = (currentPrice: number): Refusal => ({
  status: 409,
  code: 'priceChanged',
  data: { currentPrice },
});

/** Beauty in the ring; purchases are refused in turn, each once it is let go. */
async function openRing(refusals: Refusal[], money = 10_000) {
  answerSearch({ horses: [beauty] });
  const sent: unknown[] = [];
  const letGo: (() => void)[] = [];
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
      const { status, ...body } = refusals[sent.length] ?? { status: 503 };
      const held = new Promise<void>((resolve) => letGo.push(resolve));
      sent.push(await request.json());
      await held;
      return HttpResponse.json({ success: false, message: 'server words', ...body }, { status });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter>
          <Ring />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: beauty.name });
  return {
    sent,
    press: async () => {
      const before = sent.length;
      fireEvent.click(buyButton());
      await waitFor(() => expect(sent).toHaveLength(before + 1));
    },
    answer: () => letGo[letGo.length - 1](),
    readPage: () => act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] })),
    settled: () => waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0)),
  };
}

const buyButton = () => screen.getByRole('button', { name: /^Buy for/ });
const noBuyButton = () =>
  expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
const nothingCanBeRead = () =>
  server.use(http.get('*/api/v1/marketplace/search', () => HttpResponse.error()));

/** Long enough after new terms were shown that a press is a new one. */
const lookFirst = () => act(() => delay(600));

describe('a purchase refused after an older read had the horse off sale', () => {
  // The server looks at the sale and the price before it looks at either of these
  // (buyHorseController.mjs), so both say that she is for sale.
  it.each<[string, Refusal, RegExp]>([
    ['color', { status: 409, code: 'colorChanged' }, /changed color/],
    ['EQ', { status: 400, code: 'insufficientFunds' }, /not have enough EQ/],
  ])('for the %s: she can be bought, though no read says so', async (_, refusal, words) => {
    const { sent, press, answer, readPage, settled } = await openRing([refusal, refusal]);
    await press();
    // Off sale for a moment, and the page was read just then.
    answerSearch({ horses: [offSale] });
    await readPage();
    await waitFor(noBuyButton);
    nothingCanBeRead();
    answer();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ'));
    await settled();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');

    // The next press sends what the button and the line above it say, nothing else.
    expect(screen.getByText(lineOf('Red Chestnut · #100003'))).toBeInTheDocument();
    await lookFirst();
    await press();
    expect(sent[1]).toEqual({ price: 3250, color: 'Red Chestnut' });
    answer();
    await settled();
  });

  it('for the color: at the price that an earlier refusal gave', async () => {
    const refusals = [priceIs(3600), { status: 409, code: 'colorChanged' }];
    const { sent, press, answer, readPage, settled } = await openRing(refusals);
    nothingCanBeRead();
    await press();
    answer();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    await settled();
    await lookFirst();
    await press();
    answerSearch({ horses: [offSale] });
    await readPage();
    await waitFor(noBuyButton);
    nothingCanBeRead();
    answer();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    await settled();
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
    expect(screen.getByRole('alert')).toHaveTextContent(/changed color/);
    expect(sent).toEqual([
      { price: 3250, color: 'Red Chestnut' },
      { price: 3600, color: 'Red Chestnut' },
    ]);
  });

  it('for a reason that says nothing of the sale: she stays off sale', async () => {
    const { press, answer, readPage, settled } = await openRing([{ status: 409 }]);
    await press();
    answerSearch({ horses: [offSale] });
    await readPage();
    await waitFor(noBuyButton);
    // Only the refusal can bring Buy back now, not a read after it.
    nothingCanBeRead();
    answer();
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer for sale/);
    await settled();
    noBuyButton();
  });
});

describe('a horse refused at a higher price', () => {
  it('can be bought once a read has her at a lower one', async () => {
    const price = 3100;
    const { sent, press, answer, readPage, settled } = await openRing([priceIs(9000)], 5000);
    nothingCanBeRead();
    await press();
    answer();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 9,000 EQ'));
    await settled();
    // More than the player has.
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');

    answerSearch({ horses: [{ ...beauty, sale: { price } }] });
    await readPage();
    const label = `Buy for ${price.toLocaleString('en-US')} EQ`;
    await waitFor(() => expect(buyButton()).toHaveTextContent(label));
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
    await lookFirst();
    await press();
    expect(sent[1]).toEqual({ price, color: 'Red Chestnut' });
    answer();
    await settled();
  });

  it('keeps that price when no read since says another', async () => {
    const { press, answer, readPage, settled } = await openRing([priceIs(3600)]);
    await press();
    // Asked and answered before the refusal: the old price.
    await readPage();
    nothingCanBeRead();
    answer();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    await settled();
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
  });
});
