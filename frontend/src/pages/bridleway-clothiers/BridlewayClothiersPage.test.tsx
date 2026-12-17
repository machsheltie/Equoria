/**
 * Bridleway Clothiers page (Equoria-e31ko.4; owner ruling Q-DESK-467; avatar design
 * draft X-04, D-08).
 *
 * The rack shows a piece only when the shop sells it AND the avatar catalog offers it
 * (released, dressing room open), so nothing un-drawable can be bought; until then the
 * page stays an honest "Coming soon". One click buys one color, the fee is on the
 * button, and the visible change is "In your wardrobe" (no receipt). Real page, real
 * hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import BridlewayClothiersPage from '../BridlewayClothiersPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STOREFRONT = `${base}/api/v1/bridleway-clothiers/storefront`;
const PURCHASE = `${base}/api/v1/bridleway-clothiers/purchase`;
const CATALOG = `${base}/api/v1/avatar/catalog`;
const OWN = `${base}/api/v1/avatar`;

// Opaque ids as the server sends them; players only ever see the labels.
const jacket = 'esw4af';
const boots = 'lnv66i';
const navy = 'c1b7gv';
const black = 'appst2';

const sellingJacketAndBoots = {
  price: 500,
  pieces: [
    { item: jacket, colors: [navy, black] },
    { item: boots, colors: [black] },
  ],
};

// The dressing room is open; the show jacket and both colors are released, the tall
// boots are not (so the catalog does not offer them).
const readyCatalog = {
  assetRevision: 'test',
  ready: true,
  documentVersion: 1,
  slots: [],
  bases: [],
  skinTones: [],
  eyeColors: [],
  hairStyles: [],
  hairLengths: [],
  hairColors: [],
  garmentColors: [
    { id: navy, label: 'Navy', swatch: '#22304F' },
    { id: black, label: 'Black', swatch: '#1E1E22' },
  ],
  items: [
    {
      id: jacket,
      label: 'Show jacket',
      slot: 'jacket',
      colors: [navy, black],
      parts: ['main'],
      starter: false,
    },
  ],
  incompatiblePairs: [],
  defaultLook: null,
  assets: [],
};

const ok = (data: unknown) => HttpResponse.json({ success: true, message: 'ok', data });

function openShop(entries: unknown[] = []) {
  server.use(
    http.get(STOREFRONT, () => ok(sellingJacketAndBoots)),
    http.get(CATALOG, () => ok(readyCatalog)),
    http.get(OWN, () => ok({ avatar: null, entries }))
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
          <BridlewayClothiersPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('Bridleway Clothiers before any piece is released', () => {
  it('is an honest Coming soon with no buy buttons and no prices (the server sells nothing yet)', async () => {
    renderPage();
    const soon = await screen.findByTestId('bridleway-clothiers-coming-soon');
    expect(soon).toHaveTextContent('Coming soon');
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/coins/i)).not.toBeInTheDocument();
  });

  it('stays Coming soon while the dressing room is closed, even if the shop lists pieces', async () => {
    server.use(http.get(STOREFRONT, () => ok(sellingJacketAndBoots)));
    renderPage();
    expect(await screen.findByTestId('bridleway-clothiers-coming-soon')).toBeInTheDocument();
    expect(screen.queryByTestId('clothiers-rack')).not.toBeInTheDocument();
  });

  it('shows the loading state first, never an empty shop', () => {
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent(/opening bridleway clothiers/i);
    expect(screen.queryByTestId('bridleway-clothiers-coming-soon')).not.toBeInTheDocument();
  });
});

describe('Bridleway Clothiers once pieces are released', () => {
  it('hangs only pieces the catalog offers, by their authored names, with the fee on each button', async () => {
    openShop();
    renderPage();
    const rack = await screen.findByTestId('clothiers-rack');
    const piece = within(rack).getByTestId(`clothiers-piece-${jacket}`);
    expect(within(piece).getByRole('heading', { name: 'Show jacket' })).toBeInTheDocument();
    expect(within(piece).getByText('Navy')).toBeInTheDocument();
    expect(within(piece).getByText('Black')).toBeInTheDocument();
    const buyNavy = within(piece).getByRole('button', {
      name: 'Buy the navy show jacket for 500 coins',
    });
    expect(buyNavy).toHaveTextContent('500');
    // The unreleased tall boots are not on the rack, and no opaque id is shown.
    expect(screen.queryByTestId(`clothiers-piece-${boots}`)).not.toBeInTheDocument();
    expect(rack).not.toHaveTextContent(new RegExp(`${jacket}|${navy}|${black}|${boots}`));
  });

  it('marks a color she already owns "In your wardrobe" instead of selling it again', async () => {
    openShop([
      {
        id: 'attirefixture01',
        itemId: jacket,
        color: navy,
        itemLabel: 'Show jacket',
        colorLabel: 'Navy',
      },
    ]);
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    expect(within(piece).getByText('In your wardrobe')).toBeInTheDocument();
    expect(within(piece).queryByRole('button', { name: /navy/i })).not.toBeInTheDocument();
    expect(within(piece).getByRole('button', { name: /black show jacket/i })).toBeInTheDocument();
  });

  it('buys one color in one click and shows it in her wardrobe, with no receipt', async () => {
    openShop();
    let sent: unknown = null;
    server.use(
      http.post(PURCHASE, async ({ request }) => {
        sent = await request.json();
        return ok({ item: jacket, color: black, cost: 500, remainingMoney: 4500 });
      })
    );
    const user = userEvent.setup();
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    await user.click(within(piece).getByRole('button', { name: /black show jacket/i }));
    expect(await within(piece).findByText('In your wardrobe')).toBeInTheDocument();
    expect(sent).toEqual({ item: jacket, color: black });
    expect(
      within(piece).queryByRole('button', { name: /black show jacket/i })
    ).not.toBeInTheDocument();
    expect(within(piece).getByRole('button', { name: /navy show jacket/i })).toBeInTheDocument();
    expect(screen.queryByText(/receipt|balance|remaining/i)).not.toBeInTheDocument();
  });

  it('says beside the button when she has too few coins, and keeps the button', async () => {
    openShop();
    server.use(
      http.post(PURCHASE, () =>
        HttpResponse.json({ success: false, message: 'Not enough coins.' }, { status: 400 })
      )
    );
    const user = userEvent.setup();
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    await user.click(within(piece).getByRole('button', { name: /navy show jacket/i }));
    expect(await within(piece).findByRole('alert')).toHaveTextContent(
      'Not enough coins for this piece.'
    );
    expect(within(piece).getByRole('button', { name: /navy show jacket/i })).toBeEnabled();
    expect(within(piece).queryByText('In your wardrobe')).not.toBeInTheDocument();
  });

  it('shows an error with a working retry when the shop cannot be reached', async () => {
    let calls = 0;
    server.use(
      http.get(STOREFRONT, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
          : ok(sellingJacketAndBoots);
      }),
      http.get(CATALOG, () => ok(readyCatalog)),
      http.get(OWN, () => ok({ avatar: null, entries: [] }))
    );
    const user = userEvent.setup();
    renderPage();
    const failed = await screen.findByTestId('bridleway-clothiers-error');
    expect(screen.queryByTestId('bridleway-clothiers-coming-soon')).not.toBeInTheDocument();
    await user.click(within(failed).getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByTestId('clothiers-rack')).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
