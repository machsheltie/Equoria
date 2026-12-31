/**
 * The Sale Catalog's book, shortlist and remembered place put together as the page puts
 * them together (Equoria-aqxv4.7), in the app's own query client, with a horse's page to
 * leave for. Only the network edge is answered here.
 */
import { useMemo } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, vi } from 'vitest';
import { CatalogBook } from '../CatalogBook';
import { CatalogModes } from '../CatalogModes';
import { CatalogSearch } from '../CatalogSearch';
import { ShortlistBook } from '../ShortlistBook';
import { ShortlistButton } from '../ShortlistButton';
import { useHorseShortlist, useStarHorse } from '@/hooks/api/useHorseShortlist';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useCatalogPlace } from '@/hooks/useCatalogPlace';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
});

function CatalogPage({ hasShortlistButton }: { hasShortlistButton: boolean }) {
  const { filters, onChange, boxes, shortlistPage, onShortlist } = useCatalogSearch();
  const place = useCatalogPlace({ filters, shortlistPage });
  const catalog = useSaleCatalog(filters);
  const shortlist = useHorseShortlist(shortlistPage ?? 1, shortlistPage !== undefined);
  const { onStar, trouble } = useStarHorse();
  const shown = shortlistPage === undefined ? catalog.data : shortlist.data;
  const starredIds = useMemo(
    () => new Set((shown?.horses ?? []).filter((each) => each.isShortlisted).map(({ id }) => id)),
    [shown]
  );
  const book = {
    chosenId: place.chosenId,
    onChoose: ({ id }: MarketplaceSearchHorse) => place.choose(id),
    starredIds,
    onStar,
    onOpenListings: () => undefined,
    onOpenSalesBook: () => undefined,
    startAt: place.startAt,
    onPlace: place.onPlace,
  };
  return (
    <>
      <CatalogModes filters={filters} onChange={onChange} />
      {hasShortlistButton && (
        <ShortlistButton shortlistPage={shortlistPage} onShortlist={onShortlist} />
      )}
      <CatalogSearch filters={filters} onChange={onChange} boxes={boxes} />
      {shortlistPage === undefined ? (
        <CatalogBook
          key={place.visit}
          {...book}
          filters={filters}
          onChange={onChange}
          catalog={catalog}
        />
      ) : (
        <ShortlistBook
          key={place.visit}
          {...book}
          page={shortlistPage}
          onShortlist={onShortlist}
          shortlist={shortlist}
        />
      )}
      <p data-testid="trouble">{trouble}</p>
      <Link to="/horses/1">Horse details</Link>
      <Link to="/marketplace/horses">Marketplace in the menu</Link>
    </>
  );
}

function HorsePage() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Back
    </button>
  );
}

function Address() {
  const { pathname, search } = useLocation();
  return <span data-testid="address">{pathname.startsWith('/horses') ? 'away' : search}</span>;
}

export const address = () => screen.getByTestId('address').textContent;

export function openCatalogPage(query = '', { hasShortlistButton = true } = {}) {
  // jsdom lays nothing out, so the window keeps the place it is told.
  let top = 0;
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => top);
  const scrolledTo = vi.spyOn(window, 'scrollTo').mockImplementation(((
    _left: number,
    to: number
  ) => {
    top = to;
    fireEvent.scroll(window);
  }) as typeof window.scrollTo);
  const client = createAppQueryClient();
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/marketplace/horses${query}`]}>
        <Address />
        <Routes>
          <Route
            path="/marketplace/horses"
            element={<CatalogPage hasShortlistButton={hasShortlistButton} />}
          />
          <Route path="/horses/:id" element={<HorsePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return {
    client,
    scrolledTo,
    /** The page left for is short: the window goes to its top. */
    forgetScroll: () => {
      top = 0;
      scrolledTo.mockClear();
    },
  };
}

/** A shortlist on the server: 30 to a page, and a star taken away is gone from it. */
export function answerShortlist(horses: MarketplaceSearchHorse[]) {
  const starred = horses.map((horse) => ({ ...horse, isShortlisted: true }));
  server.use(
    http.get('*/api/v1/marketplace/shortlist', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      return HttpResponse.json({
        success: true,
        data: {
          horses: starred.slice((page - 1) * 30, page * 30),
          pagination: {
            page,
            limit: 30,
            total: starred.length,
            totalPages: Math.ceil(starred.length / 30),
          },
        },
      });
    }),
    http.delete('*/api/v1/marketplace/shortlist/:horseId', ({ params }) => {
      const horseId = Number(params.horseId);
      const at = starred.findIndex(({ id }) => id === horseId);
      if (at >= 0) starred.splice(at, 1);
      return HttpResponse.json({ success: true, data: { horseId, isShortlisted: false } });
    })
  );
}
