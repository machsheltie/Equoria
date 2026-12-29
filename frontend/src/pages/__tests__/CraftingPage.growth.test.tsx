/**
 * The workshop grows by making (Equoria-gq7kj; owner rulings Q-DESK-1057 A and 1074 A): a
 * piece the workshop cannot make yet says how many are still to make, and moves up with its
 * Craft button when the server opens it.
 *
 * Boundary-level: the real page, hooks and API client run; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const olderWords = 'Not yet available at your workshop';
const toGo = (count: string) => `Make ${count} of tack here and your workshop can make this.`;

const items = [
  { id: 'basic-halter', name: 'Basic Halter', cost: 75, opensAt: 0 },
  { id: 'overlay-saddle-pad', name: 'Overlay Saddle Pad', cost: 280, opensAt: 10 },
  { id: 'precision-bridle', name: 'Precision Bridle', cost: 400, opensAt: 30 },
];

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/** A workshop where `made` pieces were made; every craft adds one. */
function openWorkshop(made: number, { sendsCounts = true } = {}) {
  const books = { made };
  const lockOf = (opensAt: number) => {
    const locked = opensAt > books.made;
    return {
      locked,
      affordable: !locked,
      ...(locked ? { lockReason: olderWords } : {}),
      ...(locked && sendsCounts ? { piecesToGo: opensAt - books.made } : {}),
    };
  };
  const materials = { leather: 9, cloth: 9, dye: 9, metal: 9, thread: 9 };
  const lace = { material: 'snowflakeLace', name: 'Snowflake Lace', quantity: 20 };
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: 'u1', money: 5000 } } })
    ),
    http.get(`${base}/api/v1/crafting/materials`, () =>
      ok({ workshopTier: 0, materials, themed: [lace] })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      ok({
        workshopTier: 0,
        recipes: items.map(({ id, name, cost, opensAt }, tier) => ({
          id,
          name,
          description: `${name} description`,
          tier,
          cost,
          materials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 },
          result: id,
          resultName: name,
          resultCategory: 'tack',
          isCosmetic: false,
          ...lockOf(opensAt),
        })),
        themedRecipes: items.map(({ id, name, cost, opensAt }) => ({
          id: `${id}-snowflakeLace`,
          name: `Snowflake Lace ${name}`,
          description: `${name} in lace.`,
          material: lace.material,
          materialName: lace.name,
          pieces: 1,
          cost,
          ...lockOf(opensAt),
        })),
      })
    ),
    http.post(`${base}/api/v1/crafting/craft`, () => {
      books.made += 1;
      return ok({ remainingMaterials: materials, coinsSpent: 75, newBalance: 4925 });
    })
  );
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CraftingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const nowMade = () => screen.findByRole('region', { name: 'What you can make' });
const laterMade = () => screen.findByRole('region', { name: 'As your workshop grows' });
const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);

describe('CraftingPage as the workshop grows (Equoria-gq7kj)', () => {
  it('a new player: what the workshop can make first, and the count on each piece to come', async () => {
    openWorkshop(0);
    renderPage();
    expect(names(await nowMade())).toEqual(['Basic Halter']);
    const later = await laterMade();
    expect(names(later)).toEqual(['Overlay Saddle Pad', 'Precision Bridle']);
    expect(within(later).getByText(toGo('10 more pieces'))).toBeInTheDocument();
    expect(within(later).getByText(toGo('30 more pieces'))).toBeInTheDocument();
    expect(within(later).queryByRole('button')).not.toBeInTheDocument();
  });

  it('says "4 more pieces" and "1 more piece", in the ordinary and the themed list', async () => {
    openWorkshop(6);
    renderPage();
    expect(within(await laterMade()).getByText(toGo('4 more pieces'))).toBeInTheDocument();
    const padInLace = screen.getByRole('listitem', { name: 'Snowflake Lace Overlay Saddle Pad' });
    expect(within(padInLace).getByText(toGo('4 more pieces'))).toBeInTheDocument();
    expect(screen.queryByText(olderWords)).not.toBeInTheDocument();
  });

  it('one piece to go reads "1 more piece" in both lists', async () => {
    openWorkshop(9);
    renderPage();
    expect(within(await laterMade()).getByText(toGo('1 more piece'))).toBeInTheDocument();
    const padInLace = screen.getByRole('listitem', { name: 'Snowflake Lace Overlay Saddle Pad' });
    expect(within(padInLace).getByText(toGo('1 more piece'))).toBeInTheDocument();
  });

  it('a server that sends no count: the older words, in both lists', async () => {
    openWorkshop(0, { sendsCounts: false });
    renderPage();
    expect(within(await laterMade()).getAllByText(olderWords)).toHaveLength(2);
    expect(screen.getAllByText(olderWords)).toHaveLength(4);
  });

  it('the tenth craft moves the Saddle Pad up with its Craft button, without a reload', async () => {
    openWorkshop(9);
    renderPage();
    const now = await nowMade();
    await userEvent.click(within(now).getByRole('button', { name: 'Craft for 75 EQ' }));
    await waitFor(() => expect(names(now)).toEqual(['Basic Halter', 'Overlay Saddle Pad']));
    expect(within(now).getByRole('button', { name: 'Craft for 280 EQ' })).toBeEnabled();
    expect(names(await laterMade())).toEqual(['Precision Bridle']);
    expect(within(await laterMade()).getByText(toGo('20 more pieces'))).toBeInTheDocument();
  });

  it('everything open: no "As your workshop grows"', async () => {
    openWorkshop(30);
    renderPage();
    expect(names(await nowMade())).toHaveLength(3);
    expect(screen.queryByText('As your workshop grows')).not.toBeInTheDocument();
  });

  it('never speaks of a tier, a level or an upgrade', async () => {
    openWorkshop(0);
    renderPage();
    await laterMade();
    expect(screen.getByTestId('crafting-page')).not.toHaveTextContent(
      /\btiers?\b|upgrade|no workshop|\blevels?\b/i
    );
  });
});
