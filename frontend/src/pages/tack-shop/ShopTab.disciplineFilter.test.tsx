/**
 * Tack Shop discipline filter (Equoria-szhht).
 *
 * The filter lists an item only under the disciplines where it counts. The
 * server sends each item's `countsIn`, derived from the show scorer (owner
 * rulings 2026-12-08): Basic Halters and the Show Halter count only in
 * Conformation Shows (Q-DESK-530, Q-DESK-531 B), the All Purpose Saddle adds
 * nothing in driving and the All Purpose Harness counts in driving only
 * (Q-DESK-529 C), and Coming soon tack counts nowhere.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import TackShopPage from '../TackShopPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const INVENTORY = `${base}/api/v1/tack-shop/inventory`;

const driving = ['Combined Driving', 'Fine Harness', 'Harness Racing', 'Pleasure Driving'];
const ridden = ['Dressage', 'Hunter', 'Racing'];

const item = (
  id: string,
  category: string,
  name: string,
  disciplines: string[],
  countsIn: string[],
  extra: Record<string, unknown> = {}
) => ({
  id,
  category,
  name,
  description: `${name}.`,
  cost: 500,
  tier: 'basic',
  disciplines,
  countsIn,
  ...extra,
});

const catalogue = [
  item('all-purpose-saddle', 'saddle', 'All Purpose Saddle', [], ridden, {
    bonus: '+2 all disciplines except driving',
  }),
  item('all-purpose-harness', 'saddle', 'All Purpose Harness', driving, driving),
  item('all-purpose-bridle', 'bridle', 'All Purpose Bridle', [], [...ridden, ...driving]),
  item('dressage-saddle', 'saddle', 'Dressage Saddle', ['Dressage'], ['Dressage']),
  item('leather-halter', 'halter', 'Leather Halter', [], ['Conformation']),
  item('foal-halter', 'halter', 'Foal Halter', [], ['Conformation'], { ageRestriction: 2 }),
  item('show-halter', 'halter', 'Show Halter', ['Conformation'], ['Conformation']),
  item('basic-saddle-pad', 'saddlePad', 'Cotton Saddle Pad', [], [], { comingSoon: true }),
];

function stubCatalogue() {
  const categories: Record<string, unknown[]> = {};
  for (const entry of catalogue) {
    (categories[entry.category] ??= []).push(entry);
  }
  server.use(
    http.get(INVENTORY, () =>
      HttpResponse.json({ success: true, data: { items: catalogue, categories } })
    )
  );
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <TackShopPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const shown = () =>
  catalogue
    .map((entry) => entry.id)
    .filter((id) => screen.queryByTestId(`tack-item-${id}`) !== null)
    .sort();

async function chooseDiscipline(label: string) {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('tack-item-leather-halter');
  await user.selectOptions(screen.getByRole('combobox', { name: /filter by discipline/i }), label);
}

describe('Tack Shop discipline filter (Equoria-szhht)', () => {
  it('All Disciplines lists everything', async () => {
    stubCatalogue();
    renderPage();
    await screen.findByTestId('tack-item-leather-halter');
    expect(shown()).toEqual(catalogue.map((entry) => entry.id).sort());
  });

  it('Dressage lists no halter and no harness, only tack that counts there', async () => {
    stubCatalogue();
    await chooseDiscipline('Dressage');
    expect(shown()).toEqual(['all-purpose-bridle', 'all-purpose-saddle', 'dressage-saddle']);
  });

  it('a driving discipline lists the harness and the bridle, never the All Purpose Saddle', async () => {
    stubCatalogue();
    await chooseDiscipline('Fine Harness');
    expect(shown()).toEqual(['all-purpose-bridle', 'all-purpose-harness']);
  });

  it('Conformation Shows lists the halters only', async () => {
    stubCatalogue();
    await chooseDiscipline('Conformation Shows');
    expect(shown()).toEqual(['foal-halter', 'leather-halter', 'show-halter']);
  });
});
