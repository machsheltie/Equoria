/**
 * The stubbed materials shop and the page around it, for MaterialCounter.test.tsx. The
 * real page, hooks and API client run; MSW is the HTTP boundary. The shop keeps its own
 * books by the server's rule: a purchase whose `have` is not the count on the books, or
 * whose `price` is not the price today, is refused, uncharged; a repeat of a paid press
 * (same key, material and quantity) is answered as bought, uncharged.
 */

import type React from 'react';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import CraftingPage from '../../CraftingPage';

export const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
export const MATERIALS = `${base}/api/v1/crafting/materials`;
export const BUY = `${base}/api/v1/crafting/materials/buy`;
export const CRAFT = `${base}/api/v1/crafting/craft`;

export type Shelf = Record<'leather' | 'cloth' | 'dye' | 'metal' | 'thread', number>;
interface Purchase {
  material: keyof Shelf;
  quantity: number;
  have: number;
  price: number;
}

export const ruledPrices = [
  { material: 'leather', price: 20 },
  { material: 'cloth', price: 15 },
  { material: 'dye', price: 10 },
  { material: 'metal', price: 20 },
  { material: 'thread', price: 5 },
];

export const ok = (data: unknown) => HttpResponse.json({ success: true, data });
export const refused = (code: string, status: number) =>
  HttpResponse.json({ success: false, message: 'server words', data: { code } }, { status });

export const recipe = (id: string, name: string, needs: Partial<Shelf>, locked = false) => ({
  id,
  name,
  description: `${name} description`,
  tier: locked ? 2 : 0,
  cost: 75,
  materials: { leather: 0, cloth: 0, dye: 0, metal: 0, thread: 0, ...needs },
  result: id,
  resultName: name,
  resultCategory: 'halter',
  bonus: '+2',
  isCosmetic: false,
  locked,
});

/** What the top bar reads its EQ from. */
export function TopBarEq() {
  const { data } = useProfile();
  return <p data-testid="top-bar-eq">{data?.user.money}</p>;
}

/** A shop with books. `answer` is what the browser hears after a purchase is saved. */
export function openShop({
  shelf = {},
  forSale = ruledPrices,
  money = 1000,
  answer,
  metalUnlocked = false,
}: {
  shelf?: Partial<Shelf>;
  forSale?: { material: string; price: number }[] | null;
  money?: number;
  answer?: (_saved: unknown) => Response | Promise<Response>;
  metalUnlocked?: boolean;
} = {}) {
  const books = {
    shelf: { leather: 2, cloth: 2, dye: 2, metal: 0, thread: 1, ...shelf } as Shelf,
    money,
    sent: [] as Purchase[],
    /** The Idempotency-Key of each purchase sent. */
    keys: [] as (string | null)[],
    charges: 0,
    forSale: forSale?.map((entry) => ({ ...entry })),
  };
  const paid = new Set<string>();
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        status: 'success',
        data: { user: { id: 'u1', money: books.money } },
      })
    ),
    http.get(MATERIALS, () =>
      ok({
        materials: { ...books.shelf },
        workshopTier: 0,
        ...(books.forSale ? { forSale: books.forSale } : {}),
      })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      ok({
        workshopTier: 0,
        recipes: [
          recipe('basic-halter', 'Basic Halter', { leather: 1 }),
          recipe('precision-bridle', 'Precision Bridle', { metal: 2 }, !metalUnlocked),
        ].map((entry) => ({
          ...entry,
          affordable:
            !entry.locked &&
            Object.entries(entry.materials).every(
              ([name, need]) => books.shelf[name as keyof Shelf] >= need
            ),
        })),
      })
    ),
    http.post(BUY, async ({ request }) => {
      const purchase = (await request.json()) as Purchase;
      books.sent.push(purchase);
      const key = request.headers.get('Idempotency-Key');
      books.keys.push(key);
      const press = `${key}:${purchase.material}:${purchase.quantity}`;
      if (key && paid.has(press)) {
        return ok({
          material: purchase.material,
          have: books.shelf[purchase.material],
          remainingMoney: books.money,
        });
      }
      const { price } = books.forSale!.find((entry) => entry.material === purchase.material)!;
      if (books.shelf[purchase.material] !== purchase.have) return refused('stockChanged', 409);
      if (purchase.price !== price) return refused('priceChanged', 409);
      const cost = price * purchase.quantity;
      if (books.money < cost) return refused('insufficientFunds', 400);
      books.charges += 1;
      paid.add(press);
      books.money -= cost;
      books.shelf[purchase.material] += purchase.quantity;
      const saved = {
        material: purchase.material,
        have: books.shelf[purchase.material],
        remainingMoney: books.money,
      };
      return answer ? answer(saved) : ok(saved);
    })
  );
  return books;
}

export const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

export function renderPage(qc = newClient(), beside: React.ReactNode = null) {
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        {beside}
        <CraftingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** A promise the test opens by hand, to hold a request in flight. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

export const row = (name: string) => screen.findByRole('listitem', { name });
export const buyButton = (within_: HTMLElement) =>
  within(within_).getByRole('button', { name: /buy/i });
