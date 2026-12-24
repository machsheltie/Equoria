/**
 * The stubbed players' shelf and the Tack Shop page around it, for PlayerShelf.test.tsx. The
 * real page, hooks and API client run; MSW is the HTTP boundary. The shop keeps its own books
 * by the server's rules (backend/modules/economy/shopShelf): the offer is the cheapest piece
 * that is not the player's, a piece is sold once, and a refusal changes nothing.
 */

import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import { useInventory } from '@/hooks/api/useInventory';
import TackShopPage from '../../TackShopPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const shelfUrl = `${base}/api/v1/shop-shelves`;

const goods = {
  halter: {
    goodId: 'crafted-basic-halter',
    name: 'Handcrafted Halter',
    category: 'halter',
    categoryLabel: 'Halter',
    bonus: '+2 in Conformation Shows',
    description: 'A simple leather halter, well-made and durable.',
  },
  blanket: {
    goodId: 'crafted-cloth-blanket',
    name: 'Handwoven Blanket',
    category: 'blanket',
    categoryLabel: 'Blanket',
    comingSoon: true,
    description: 'A soft woven stable blanket to keep your horse warm and cozy.',
  },
};
type Good = keyof typeof goods;

interface Piece {
  pieceId: string;
  good: Good;
  price: number;
  mine?: boolean;
}
interface Owned {
  inventoryItemId: string;
  good: Good;
  worn?: boolean;
}
export interface Sent {
  route: 'buy' | 'list' | 'take-back';
  body: Record<string, unknown>;
}

const refused = (code: string, status: number) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', data: { code } }, { status });
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/**
 * A shop with books. `known` are the goods someone has listed before. `answer` is what the
 * browser hears once a request has been carried out, in place of the shop's own answer.
 */
export function openShelf({
  known = ['halter'],
  pieces = [],
  owned = [],
  money = 1000,
  answer,
}: {
  known?: Good[];
  pieces?: Piece[];
  owned?: Owned[];
  money?: number;
  answer?: () => Response | Promise<Response>;
} = {}) {
  const books = {
    pieces: [...pieces],
    owned: [...owned],
    money,
    sent: [] as Sent[],
    reads: { shelf: 0, inventory: 0, profile: 0 },
    /** Set to hold every later shelf read until the promise opens. */
    holdShelf: null as Promise<void> | null,
  };
  let nextId = 1;

  /** Does it, then answers; a refusal is always the shop's own. */
  const carryOut = async (act: () => Response) => {
    const own = act();
    return own.ok && answer ? answer() : own;
  };

  server.use(
    http.get(`${base}/api/v1/tack-shop/inventory`, () => ok({ items: [], categories: {} })),
    http.get(`${base}/api/v1/auth/profile`, () => {
      books.reads.profile += 1;
      return HttpResponse.json({
        status: 'success',
        data: { user: { id: 'u1', money: books.money } },
      });
    }),
    http.get(`${base}/api/v1/inventory`, () => {
      books.reads.inventory += 1;
      return ok({ items: [], total: books.owned.length });
    }),
    http.get(`${shelfUrl}/tack-shop`, async () => {
      books.reads.shelf += 1;
      if (books.holdShelf) await books.holdShelf;
      const cheapest = (list: Piece[]) => [...list].sort((a, b) => a.price - b.price);
      const offer = ({ pieceId, price }: Piece) => ({ pieceId, price });
      return ok({
        shelves: known.map((good) => {
          const here = cheapest(books.pieces.filter((piece) => piece.good === good));
          const yours = here.filter((piece) => piece.mine);
          const forSale = here.find((piece) => !piece.mine);
          return {
            ...goods[good],
            count: here.length,
            forSale: forSale ? offer(forSale) : null,
            yours: yours.map(offer),
            limitReached: yours.length >= 20,
          };
        }),
        sellable: books.owned.map(({ inventoryItemId, good, worn = false }) => {
          const { description: _description, ...words } = goods[good];
          return { inventoryItemId, ...words, worn };
        }),
      });
    }),
    http.post(`${shelfUrl}/buy`, async ({ request }) => {
      const body = (await request.json()) as { pieceId: string };
      books.sent.push({ route: 'buy', body });
      return carryOut(() => {
        const piece = books.pieces.find(({ pieceId }) => pieceId === body.pieceId);
        if (!piece) return refused('pieceGone', 409);
        if (books.money < piece.price) return refused('insufficientFunds', 400);
        books.money -= piece.price;
        books.pieces = books.pieces.filter((other) => other !== piece);
        books.owned.push({ inventoryItemId: `bought-${nextId++}`, good: piece.good });
        return ok({ goodId: goods[piece.good].goodId, inventoryItemId: 'bought' });
      });
    }),
    http.post(`${shelfUrl}/list`, async ({ request }) => {
      const body = (await request.json()) as { inventoryItemId: string; price: number };
      books.sent.push({ route: 'list', body });
      return carryOut(() => {
        const record = books.owned.find((own) => own.inventoryItemId === body.inventoryItemId);
        if (!record) return refused('goodGone', 404);
        books.owned = books.owned.filter((own) => own !== record);
        books.pieces.push({
          pieceId: `listed-${nextId++}`,
          good: record.good,
          price: body.price,
          mine: true,
        });
        return ok({});
      });
    }),
    http.post(`${shelfUrl}/take-back`, async ({ request }) => {
      const body = (await request.json()) as { pieceId: string };
      books.sent.push({ route: 'take-back', body });
      return carryOut(() => {
        const piece = books.pieces.find(({ pieceId, mine }) => mine && pieceId === body.pieceId);
        if (!piece) return refused('pieceGone', 409);
        books.pieces = books.pieces.filter((other) => other !== piece);
        books.owned.push({ inventoryItemId: `back-${nextId++}`, good: piece.good });
        return ok({});
      });
    })
  );
  return books;
}

/** What the top bar and the Inventory read, so both have a reader to refresh. */
function Beside() {
  const { data } = useProfile();
  const { total } = useInventory();
  return (
    <p data-testid="top-bar">
      {data?.user.money} EQ, {total} owned
    </p>
  );
}

export const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

export function renderTackShop(client = newClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Beside />
        <TackShopPage />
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

export const shelfRow = (name: string) => screen.findByRole('listitem', { name });
export const counterRow = (name: string) => screen.findByRole('listitem', { name: `Sell ${name}` });
export const buttonIn = (row: HTMLElement, name: string | RegExp) =>
  within(row).getByRole('button', { name });
