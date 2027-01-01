/**
 * The Sale Catalog's parts put together as a page puts them together, with the search
 * kept in the address (Equoria-aqxv4.5). Only the network edge is answered here.
 * After each test the pages are closed, a read left unanswered is answered, and every
 * query client and query timer is cleared.
 */
import { useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  timeoutManager,
  type DefaultOptions,
} from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach } from 'vitest';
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

// A retry wait outlives the client that started it, so the query library's timers are
// kept here to be cleared.
const timers = new Set<ReturnType<typeof setTimeout>>();
timeoutManager.setTimeoutProvider<ReturnType<typeof setTimeout>>({
  setTimeout: (run, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      run();
    }, ms);
    timers.add(id);
    return id;
  },
  clearTimeout: (id) => {
    if (id === undefined) return;
    timers.delete(id);
    clearTimeout(id);
  },
  setInterval: (run, ms) => setInterval(run, ms),
  clearInterval: (id) => clearInterval(id),
});

const clients: QueryClient[] = [];
/** Ends the wait of every search the test never answered. */
const unanswered = new Set<() => void>();

afterEach(async () => {
  cleanup();
  for (const client of clients) await client.cancelQueries();
  unanswered.forEach((end) => end());
  unanswered.clear();
  clients.splice(0).forEach((client) => client.clear());
  timers.forEach((id) => clearTimeout(id));
  timers.clear();
});

/** The test's answer, or nothing at all once the test is over. */
function whileTestRuns(answer: Answer | Promise<Answer>) {
  return new Promise<Answer | null>((resolve, reject) => {
    const end = () => resolve(null);
    unanswered.add(end);
    Promise.resolve(answer)
      .then(resolve, reject)
      .finally(() => unanswered.delete(end));
  });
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
      const given = await whileTestRuns(typeof answer === 'function' ? answer(query) : answer);
      if (!given) return HttpResponse.error();
      const { horses = [saleHorse()], total = horses.length } = given;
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
  clients.push(client);
  const page = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/marketplace/horses${address}`]}>
        <Catalog />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...page, client };
}

/** A line of the ring by all its words, also when its number stands in letters of its own. */
export const lineOf = (words: string) => (_: string, line: Element | null) =>
  line?.tagName === 'P' && line.textContent === words;

/** Buy lets no pointer press it in the half second after it came (useFreshPress). */
export const buyHasRested = () => act(() => delay(550));
