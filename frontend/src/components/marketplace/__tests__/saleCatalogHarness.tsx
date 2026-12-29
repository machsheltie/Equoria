/**
 * The Sale Catalog's parts put together as a page puts them together, with the search
 * kept in the address (Equoria-aqxv4.5). Only the network edge is answered here.
 */
import { useState } from 'react';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { CatalogBook } from '../CatalogBook';
import { CatalogModes } from '../CatalogModes';
import { CatalogSearch } from '../CatalogSearch';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';

export function saleHorse(over: Partial<MarketplaceSearchHorse> = {}): MarketplaceSearchHorse {
  const id = over.id ?? 100003;
  return {
    id,
    name: `TestFixture-Horse ${id}`,
    breed: 'American Saddlebred',
    age: 7,
    sex: 'Mare',
    color: 'Red Chestnut',
    owner: { username: 'Alder Hollow' },
    sire: { id: 1, name: 'Mist Flight' },
    dam: { id: 2, name: 'Desert Fire' },
    isOwnHorse: false,
    stats: { speed: 1, stamina: 1, agility: 1, precision: 1, strength: 1, intelligence: 1 },
    revealedTraits: { positive: [], negative: [] },
    imageUrl: '/images/breeds/american_saddlebred/redchestnut.webp',
    sale: { price: 3250 },
    stud: null,
    ...over,
  };
}

/** What the server was asked, oldest first. */
export const asked: URLSearchParams[] = [];
export const lastAsked = () => asked[asked.length - 1];

export interface Answer {
  horses?: MarketplaceSearchHorse[];
  total?: number;
}

/** Answers the search as the server does: the page asked for, 30 horses to a page. */
export function answerSearch(
  answer: Answer | ((query: URLSearchParams) => Answer | Promise<Answer>) = {}
) {
  asked.length = 0;
  server.use(
    http.get('*/api/v1/breeds', () =>
      HttpResponse.json({
        success: true,
        data: [
          { id: 5, name: 'American Saddlebred', description: null },
          { id: 7, name: 'Arabian', description: null },
        ],
      })
    ),
    http.get('*/api/v1/marketplace/colors', () =>
      HttpResponse.json({ success: true, data: ['Red Chestnut', 'Standard Bay'] })
    ),
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      const query = new URL(request.url).searchParams;
      asked.push(query);
      const { horses = [saleHorse()], total = horses.length } =
        typeof answer === 'function' ? await answer(query) : answer;
      const limit = Number(query.get('limit'));
      return HttpResponse.json({
        success: true,
        data: {
          horses,
          pagination: {
            page: Number(query.get('page') ?? 1),
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      });
    })
  );
}

const noStars: ReadonlySet<number> = new Set();

function Catalog() {
  const { filters, onChange, boxes } = useCatalogSearch();
  const catalog = useSaleCatalog(filters);
  const [chosenId, setChosenId] = useState<number>();
  const [starredIds, setStarredIds] = useState(noStars);
  return (
    <>
      <CatalogModes filters={filters} onChange={onChange} />
      <CatalogSearch filters={filters} onChange={onChange} boxes={boxes} />
      <CatalogBook
        filters={filters}
        onChange={onChange}
        catalog={catalog}
        chosenId={chosenId}
        onChoose={({ id }) => setChosenId(id)}
        starredIds={starredIds}
        onStar={({ id }, isStarred) =>
          setStarredIds((before) => {
            const next = new Set(before);
            if (isStarred) next.add(id);
            else next.delete(id);
            return next;
          })
        }
        onOpenListings={() => undefined}
        onOpenSalesBook={() => undefined}
      />
      <span data-testid="address">{useLocation().search}</span>
    </>
  );
}

export function openCatalog(address = '', queries: DefaultOptions['queries'] = { retry: false }) {
  const client = new QueryClient({ defaultOptions: { queries } });
  const page = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/marketplace/horses${address}`]}>
        <Catalog />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...page, client };
}
