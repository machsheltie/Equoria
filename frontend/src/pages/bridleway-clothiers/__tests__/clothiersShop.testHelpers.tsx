/**
 * Shared by the Bridleway Clothiers page tests: the shop's pieces, the HTTP stubs, and the
 * steps a player takes. Real page, real hooks, real apiClient; MSW stands at the network edge.
 */

import { expect } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import BridlewayClothiersPage from '../../BridlewayClothiersPage';

export const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
export const STOREFRONT = `${base}/api/v1/bridleway-clothiers/storefront`;
export const PURCHASE = `${base}/api/v1/bridleway-clothiers/purchase`;
export const CATALOG = `${base}/api/v1/avatar/catalog`;
export const OWN = `${base}/api/v1/avatar`;

// Opaque ids as the server sends them; players only ever see the labels.
export const jacket = 'esw4af';
export const boots = 'lnv66i';
export const navy = 'c1b7gv';
export const black = 'appst2';

export const sellingJacketAndBoots = {
  price: 500,
  pieces: [
    { item: jacket, colors: [navy, black] },
    { item: boots, colors: [black] },
  ],
};

// The dressing room is open; the show jacket and both colors are released, the tall
// boots are not (so the catalog does not offer them).
export const readyCatalog = {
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

export const ok = (data: unknown) => HttpResponse.json({ success: true, message: 'ok', data });

export function openShop(entries: unknown[] = []) {
  server.use(
    http.get(STOREFRONT, () => ok(sellingJacketAndBoots)),
    http.get(CATALOG, () => ok(readyCatalog)),
    http.get(OWN, () => ok({ avatar: null, entries }))
  );
}

export const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

export function renderPage(qc = newClient()) {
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

/**
 * A shop that keeps its own books, like the real server: a purchase takes the coins and
 * adds the entry, and the wardrobe read shows it. `answer` decides what the player's
 * browser hears back, so an answer can be lost after the purchase was saved. A refusal (4xx)
 * undoes the purchase, as the server's transaction does: nothing charged, nothing in the wardrobe.
 */
export function shopWithBooks(answer: () => Response | Promise<Response>) {
  const books = { charges: 0, storefrontReads: 0, entries: [] as Record<string, string>[] };
  server.use(
    http.get(STOREFRONT, () => {
      books.storefrontReads += 1;
      return ok(sellingJacketAndBoots);
    }),
    http.get(CATALOG, () => ok(readyCatalog)),
    http.get(OWN, () => ok({ avatar: null, entries: books.entries })),
    http.post(PURCHASE, async ({ request }) => {
      const { item, color } = (await request.json()) as { item: string; color: string };
      books.charges += 1;
      const id = `attirefixture0${books.charges}`;
      const entry = { id, itemId: item, color, itemLabel: 'x', colorLabel: 'x' };
      books.entries = [...books.entries, entry];
      const response = await answer();
      if (response.status >= 400 && response.status < 500) {
        books.charges -= 1;
        books.entries = books.entries.filter((saved) => saved !== entry);
      }
      return response;
    })
  );
  return books;
}

export const bought = () => ok({ item: jacket, color: black, cost: 500, remainingMoney: 4500 });
export const refusedWith = (status: number) =>
  HttpResponse.json({ success: false, message: 'no' }, { status });

/** A promise the test opens by hand, to hold a request in flight. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

export const findPiece = () => screen.findByTestId(`clothiers-piece-${jacket}`);
export const blackButton = () => screen.queryByRole('button', { name: /black show jacket/i });
export const navyButton = () => screen.queryByRole('button', { name: /navy show jacket/i });

/** Press the black jacket's button from the keyboard and hold the answer. */
export async function pressAndHold(answer: () => Response) {
  const held = gate();
  const books = shopWithBooks(async () => {
    await held.opened;
    return answer();
  });
  const user = userEvent.setup();
  renderPage();
  await findPiece();
  blackButton()!.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(books.charges).toBe(1));
  expect(blackButton()).toBeDisabled();
  // A browser drops focus to the page from a button that becomes disabled. jsdom keeps it
  // there, so do it by hand: focus something else and take it away.
  const passing = document.body.appendChild(document.createElement('input'));
  act(() => passing.focus());
  passing.remove();
  expect(document.body).toHaveFocus();
  return { held, user };
}
