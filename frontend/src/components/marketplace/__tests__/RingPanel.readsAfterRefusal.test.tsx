/**
 * What the ring read for itself after a refusal, against reads of the catalog's page
 * (Equoria-gt5pt): a page asked before stands aside, and one asked after is taken, also
 * when it is the very same as before.
 *
 * The real ring over the real catalog query, with the server's answers at the HTTP boundary.
 */

import { useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

const beauty = saleHorse({ name: 'Elegant Beauty' });

function Ring() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const horse = data?.horses[0];
  const kept = useRef<MarketplaceSearchHorse>(undefined);
  // A horse that leaves the page stays in the ring, as on the Sale Catalog.
  const shown = horse ?? kept.current;
  useEffect(() => {
    kept.current = shown;
  }, [shown]);
  return shown ? (
    <RingPanel horse={shown} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
  ) : null;
}

/** What the catalog's page says of the horse; the ring's own read says it is off sale. */
type Page = 'the same as before' | 'at 3,600' | 'off sale' | 'a fault' | 'without it';

const pageOf = (horses: MarketplaceSearchHorse[]) =>
  HttpResponse.json({
    success: true,
    data: { horses, pagination: { page: 1, limit: 30, total: horses.length, totalPages: 1 } },
  });

const buyButton = () => screen.queryByRole('button', { name: /^Buy for/ });
const settle = () => act(() => delay(60));

/** Buy is refused as sold, while the page read that follows the refusal cannot be had. */
async function refusedWhileThePageCannotBeRead() {
  answerSearch({ horses: [beauty] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          <Ring />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: beauty.name });
  const catalog: { page: Page; held?: Promise<void> } = { page: 'a fault' };
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', () =>
      HttpResponse.json(
        { success: false, message: 'Horse is not for sale', code: 'notForSale' },
        { status: 400 }
      )
    ),
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      if (new URL(request.url).searchParams.has('horseId')) {
        return pageOf([{ ...beauty, sale: null }]);
      }
      const { page, held } = catalog;
      await held;
      if (page === 'a fault') return HttpResponse.error();
      return pageOf(
        {
          'the same as before': [beauty],
          'at 3,600': [{ ...beauty, sale: { ...beauty.sale!, price: 3600 } }],
          'off sale': [{ ...beauty, sale: null }],
          'without it': [],
        }[page]
      );
    })
  );
  const readPage = async () => {
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    await settle();
  };
  const refused = async () => {
    // Buy lets no pointer press it in the half second after it came (useFreshPress).
    await act(() => delay(550));
    await userEvent.click(buyButton()!);
    await screen.findByText(/no longer for sale\./);
    await settle();
  };
  return { catalog, client, readPage, refused };
}

describe('a horse the ring read for itself after a refusal', () => {
  it.each<[Page, string | null]>([
    ['the same as before', 'Buy for 3,250 EQ'],
    ['at 3,600', 'Buy for 3,600 EQ'],
    ['off sale', null],
    ['a fault', null],
    ['without it', null],
  ])('when the page is read later and is %s', async (page, label) => {
    const { catalog, readPage, refused } = await refusedWhileThePageCannotBeRead();
    await refused();
    expect(buyButton()).not.toBeInTheDocument();

    catalog.page = page;
    await readPage();
    if (label) {
      expect(buyButton()).toHaveTextContent(label);
      expect(screen.queryByText(/no longer for sale\./)).not.toBeInTheDocument();
    } else {
      expect(buyButton()).not.toBeInTheDocument();
    }
  });

  it('keeps what it read against a page asked before, and takes one asked after', async () => {
    const { catalog, client, readPage, refused } = await refusedWhileThePageCannotBeRead();
    let answer!: () => void;
    catalog.page = 'the same as before';
    catalog.held = new Promise<void>((resolve) => (answer = resolve));
    await refused();
    expect(buyButton()).not.toBeInTheDocument();
    expect(client.isFetching({ queryKey: ['marketplace', 'search'] })).toBe(1);

    answer();
    await settle();
    expect(buyButton()).not.toBeInTheDocument();

    catalog.held = undefined;
    await readPage();
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
  });

  // Codex, round 3: a read that was dropped says nothing, and costs the next one nothing.
  it.each(['dropped', 'failed'])('takes the next good read after one was %s', async (how) => {
    const { catalog, client, readPage, refused } = await refusedWhileThePageCannotBeRead();
    let answer!: () => void;
    catalog.held = new Promise<void>((resolve) => (answer = resolve));
    await refused();
    expect(client.isFetching({ queryKey: ['marketplace', 'search'] })).toBe(1);
    if (how === 'dropped') await act(() => client.cancelQueries());
    answer();
    await settle();
    expect(buyButton()).not.toBeInTheDocument();

    catalog.held = undefined;
    catalog.page = 'the same as before';
    await readPage();
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
  });
});
