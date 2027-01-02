/**
 * The server and page set-up shared by the tack tests (Equoria-3ojam, Equoria-zgkz4).
 * MSW at the HTTP boundary only; each read is answered with what the server held when
 * the read came.
 */

import type { ReactElement, ReactNode } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect } from 'vitest';
import { useHorse } from '@/hooks/api/useHorses';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import TackTab from '../TackTab';

export const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const no = (status: number) => HttpResponse.json({ success: false }, { status });
/** An answer that comes when the test says so. */
export function later() {
  let come: () => void = () => {};
  const wait = new Promise<void>((done) => (come = done));
  // Long enough for it to pass through the API client, also when nobody waits for it.
  const release = () =>
    act(async () => {
      come();
      await new Promise((done) => setTimeout(done, 50));
    });
  return { wait, release };
}

export interface Piece {
  id: string;
  itemId: string;
  category: string;
  /** When not its slot's usual name. */
  name?: string;
}
export const saddle: Piece = { id: 'inv-1', itemId: 'all-purpose-saddle', category: 'saddle' };
const names: Record<string, string> = { saddle: 'All Purpose Saddle', bridle: 'Leather Bridle' };
export const nameOf = (piece: Piece) => piece.name ?? names[piece.category];

interface Server {
  /**
   * Keeps an answer back: '7:2' is the second read of horse 7, 'equip:inv-1' a put-on,
   * 'equipAnswer:inv-1' the answer to one the server has carried out.
   */
  holds?: Record<string, Promise<void>>;
  /** A read of a horse that fails, named as in `holds`. */
  fails?: string;
  /** What there is at the start, and which horse wears it. */
  worn?: [Piece, number | null][];
  /** The server takes it off and says 500. */
  isAnswerLost?: boolean;
  /** The server refuses to take it off. */
  isRefused?: boolean;
}

/** One saddle, on horse 7, unless said otherwise. */
export function serve(options: Server = {}) {
  const { holds = {}, fails, worn = [[saddle, 7]], isAnswerLost, isRefused } = options;
  const pieces = worn.map(([piece, wornBy]) => ({ ...piece, wornBy }));
  const state = { pieces, reads: {} as Record<number, number>, stableHomeReads: 0 };
  const listed = (piece: (typeof pieces)[number]) => ({
    id: piece.id,
    itemId: piece.itemId,
    category: piece.category,
    name: nameOf(piece),
    quantity: 1,
    equippedToHorseId: piece.wornBy,
    equippedToHorseName: piece.wornBy === null ? null : 'Comet',
  });
  const all = () => pieces.map(listed);
  const pieceById = (id: string) => pieces.find((p) => p.id === id)!;
  server.use(
    http.get('*/api/v1/horses/:id', async ({ params }) => {
      const id = Number(params.id);
      const on = pieces.filter((p) => p.wornBy === id);
      const tack = Object.fromEntries(on.map((p) => [p.category, p.itemId]));
      const tackNames = Object.fromEntries(on.map((p) => [p.category, nameOf(p)]));
      const read = (state.reads[id] ?? 0) + 1;
      state.reads[id] = read;
      await holds[`${id}:${read}`];
      if (fails === `${id}:${read}`) return no(400);
      return ok({ id, name: `Horse ${id}`, tack, tackNames });
    }),
    http.get('*/api/v1/horses/:id/equippable', ({ params }) => {
      const open = pieces.filter((p) => p.wornBy === null || p.wornBy === Number(params.id));
      return ok({ tack: open.map(listed), feed: [] });
    }),
    http.get('*/api/v1/inventory', () => ok({ items: all(), total: pieces.length })),
    http.get('*/api/v1/feed-shop/catalog', () => ok([])),
    http.get('*/api/v1/stable-home', () => {
      state.stableHomeReads += 1;
      return ok({ breedableMareIds: [], enteredShows: [] });
    }),
    http.post('*/api/v1/inventory/unequip', async ({ request }) => {
      const { inventoryItemId } = (await request.json()) as { inventoryItemId: string };
      await holds[`unequip:${inventoryItemId}`];
      if (isRefused) return no(400);
      pieceById(inventoryItemId).wornBy = null;
      return isAnswerLost ? no(500) : ok({ items: all() });
    }),
    http.post('*/api/v1/inventory/equip', async ({ request }) => {
      const body = (await request.json()) as { inventoryItemId: string; horseId: number };
      await holds[`equip:${body.inventoryItemId}`];
      const piece = pieceById(body.inventoryItemId);
      // One saddle, one bridle: a piece put on takes the other of its kind off.
      for (const other of pieces) {
        if (other.category === piece.category && other.wornBy === body.horseId) other.wornBy = null;
      }
      piece.wornBy = body.horseId;
      const items = all();
      await holds[`equipAnswer:${body.inventoryItemId}`];
      return ok({ items });
    })
  );
  return state;
}

export function HorseTack({ id = 7 }: { id?: number }) {
  const { data } = useHorse(id);
  return data ? <TackTab horse={normalizeHorseDetail(data)} /> : null;
}

export const withClient = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

export function show(client: QueryClient, page: ReactElement, path = '/', route = '/') {
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={page} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

export const saddleRow = () => screen.queryByTestId('tack-equipped-saddle');

/** A horse's read, opened, waited for and left. */
export async function visit(client: QueryClient, id: number) {
  const page = renderHook(() => useHorse(id), { wrapper: withClient(client) });
  await waitFor(() => expect(page.result.current.isFetching).toBe(false));
  expect(page.result.current.data?.id).toBe(id);
  page.unmount();
}
