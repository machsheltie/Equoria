/**
 * The Tack tab does not keep tack that was taken off (Equoria-3ojam).
 *
 * The real Inventory and Equip pages, the real horse read and Tack tab, and the app's own
 * query client. The Equip page stands under the app's breadcrumb, as in the app, so the
 * horse being equipped is always being read. MSW at the HTTP boundary only; each read is
 * answered with what the server held when the read came.
 */

import type { ReactElement, ReactNode } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import ParadeEntryDialog from '@/components/competition/ParadeEntryDialog';
import { Breadcrumb } from '@/components/layout/Breadcrumb';
import { sheet } from '@/components/training/grounds/__tests__/fixtures';
import { TrainingSheet } from '@/components/training/grounds/TrainingSheet';
import { useHorse } from '@/hooks/api/useHorses';
import { useEquipItem, useUnequipItem } from '@/hooks/api/useInventory';
import { useStableHome } from '@/hooks/api/useStableHome';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseEquipPage from '../../horses/HorseEquipPage';
import InventoryPage from '../../InventoryPage';
import DisciplineScoresSection from '../DisciplineScoresSection';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import TackTab from '../TackTab';

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const no = (status: number) => HttpResponse.json({ success: false }, { status });
const horseKey = ['horses', 7];

/** An answer that comes when the test says so. */
function later() {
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

interface Piece {
  id: string;
  itemId: string;
  category: string;
  /** When not its slot's usual name. */
  name?: string;
}
const saddle: Piece = { id: 'inv-1', itemId: 'all-purpose-saddle', category: 'saddle' };
const bridle: Piece = { id: 'inv-2', itemId: 'leather-bridle', category: 'bridle' };
const dressage: Piece = {
  id: 'inv-3',
  itemId: 'dressage-saddle',
  category: 'saddle',
  name: 'Dressage Saddle',
};
const names: Record<string, string> = { saddle: 'All Purpose Saddle', bridle: 'Leather Bridle' };
const nameOf = (piece: Piece) => piece.name ?? names[piece.category];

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
function serve(options: Server = {}) {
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

const observers: MutationObserver[] = [];
afterEach(() => observers.splice(0).forEach((observer) => observer.disconnect()));

/** Tells whether a worn piece was on the page at any moment from here, however briefly. */
function watchForTack() {
  const row = '[data-testid^="tack-equipped-"]';
  let isShown = document.querySelector(row) !== null;
  const note = (records: MutationRecord[]) => {
    for (const node of records.flatMap((record) => [...record.addedNodes])) {
      if (node instanceof Element && (node.matches(row) || node.querySelector(row))) isShown = true;
    }
  };
  const observer = new MutationObserver(note);
  observer.observe(document.body, { childList: true, subtree: true });
  observers.push(observer);
  return () => {
    note(observer.takeRecords());
    return isShown;
  };
}

function HorseTack({ id = 7 }: { id?: number }) {
  const { data } = useHorse(id);
  return data ? <TackTab horse={normalizeHorseDetail(data)} /> : null;
}

const withClient = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

function show(client: QueryClient, page: ReactElement, path = '/', route = '/') {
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

const saddleRow = () => screen.queryByTestId('tack-equipped-saddle');

/** Her horse page's Tack tab, opened once and left. */
async function seeSaddle(client: QueryClient) {
  const tab = show(client, <HorseTack />);
  await screen.findByTestId('tack-equipped-saddle');
  tab.unmount();
}

/** A horse's read, opened, waited for and left. */
async function visit(client: QueryClient, id: number) {
  const page = renderHook(() => useHorse(id), { wrapper: withClient(client) });
  await waitFor(() => expect(page.result.current.isFetching).toBe(false));
  expect(page.result.current.data?.id).toBe(id);
  page.unmount();
}

/** A horse's read, asked and left before it is answered. */
async function leaveUnanswered(client: QueryClient, id: number, reads: Record<number, number>) {
  const page = renderHook(() => useHorse(id), { wrapper: withClient(client) });
  await waitFor(() => expect(reads[id]).toBe(1));
  page.unmount();
}

/** The Equip page under the app's header, whose breadcrumb reads the horse. */
const equipPage = (client: QueryClient, id: number) =>
  show(
    client,
    <>
      <Breadcrumb />
      <HorseEquipPage />
    </>,
    `/horses/${id}/equip`,
    '/horses/:id/equip'
  );

/** A piece put on horse 7 from her Equip page, which is then left. */
async function putOn(client: QueryClient, pieceId: string) {
  const page = equipPage(client, 7);
  await userEvent.click(await screen.findByTestId(`equip-tack-${pieceId}`));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  page.unmount();
}

/** Opens the Tack tab again and sees it bare, without a moment of what was worn. */
async function expectBare(client: QueryClient, id = 7, answer?: () => Promise<void>) {
  const wasShown = watchForTack();
  const tab = show(client, <HorseTack id={id} />);
  expect(wasShown()).toBe(false);
  await answer?.();
  expect(await screen.findByText('No tack equipped')).toBeInTheDocument();
  expect(wasShown()).toBe(false);
  tab.unmount();
}

const takeOffPages = [
  {
    place: 'the Inventory page',
    takeOff: async (client: QueryClient) => {
      const page = show(client, <InventoryPage />);
      await userEvent.click(await screen.findByRole('button', { name: /unequip/i }));
      await waitFor(() => expect(client.isMutating()).toBe(0));
      page.unmount();
    },
  },
  {
    place: 'the Equip page',
    takeOff: async (client: QueryClient) => {
      const page = equipPage(client, 7);
      await userEvent.click(await screen.findByTestId('unequip-tack-inv-1'));
      await waitFor(() => expect(client.isMutating()).toBe(0));
      page.unmount();
    },
  },
];

describe.each(takeOffPages)('Tack taken off on $place (Equoria-3ojam)', ({ takeOff }) => {
  it('is gone from the Tack tab when she goes back to it, before the new read answers', async () => {
    const slow = later();
    serve({ holds: { '7:2': slow.wait } });
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOff(client);

    await expectBare(client, 7, slow.release);
  });

  it('is not brought back by an older read that answers late', async () => {
    const old = later();
    const state = serve({ holds: { '7:2': old.wait } });
    const client = createAppQueryClient();
    await seeSaddle(client);
    void client.refetchQueries({ queryKey: horseKey });
    await waitFor(() => expect(state.reads[7]).toBe(2));

    await takeOff(client);
    await old.release();

    await expectBare(client);
  });

  it('stays gone when the new read fails', async () => {
    const state = serve({ fails: '7:2' });
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOff(client);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(state.reads[7]).toBe(2);

    await expectBare(client);
    // She is read again when opened.
    await waitFor(() => expect(state.reads[7]).toBe(3));
  });

  it('stays on the Tack tab when taking it off is refused', async () => {
    serve({ isRefused: true });
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOff(client);
    show(client, <HorseTack />);

    expect(await screen.findByTestId('tack-equipped-saddle')).toBeInTheDocument();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(saddleRow()).toBeInTheDocument();
  });
});

describe('Tack put on from the Equip page (Equoria-3ojam)', () => {
  it('is on the Tack tab when she goes back to it, before the new read answers', async () => {
    const slow = later();
    serve({ worn: [[saddle, null]], holds: { '7:2': slow.wait } });
    const client = createAppQueryClient();
    await visit(client, 7);

    await putOn(client, 'inv-1');
    show(client, <HorseTack />);

    expect(saddleRow()).toHaveTextContent('All Purpose Saddle');
    await slow.release();
    expect(saddleRow()).toHaveTextContent('All Purpose Saddle');
  });

  it('takes the place of the saddle she wore, before the new read answers', async () => {
    const slow = later();
    serve({
      worn: [
        [saddle, 7],
        [dressage, null],
      ],
      holds: { '7:2': slow.wait },
    });
    const client = createAppQueryClient();
    await seeSaddle(client);

    await putOn(client, 'inv-3');
    show(client, <HorseTack />);

    expect(saddleRow()).toHaveTextContent('Dressage Saddle');
    await slow.release();
    expect(saddleRow()).toHaveTextContent('Dressage Saddle');
  });
});

describe('Other ways a worn saddle leaves a horse (Equoria-3ojam)', () => {
  it('is gone when the answer to taking it off is lost', async () => {
    serve({ isAnswerLost: true });
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOffPages[0].takeOff(client);

    await expectBare(client);
  });

  it('is gone from this horse once it is put on another', async () => {
    const old = later();
    const state = serve({ holds: { '7:2': old.wait } });
    const client = createAppQueryClient();
    await seeSaddle(client);
    void client.refetchQueries({ queryKey: horseKey });
    await waitFor(() => expect(state.reads[7]).toBe(2));

    const { result } = renderHook(() => useEquipItem(), { wrapper: withClient(client) });
    await act(() => result.current.mutateAsync({ inventoryItemId: 'inv-1', horseId: 8 }));
    await old.release();

    await expectBare(client);
  });

  it('is gone from a horse the page did not know wore it', async () => {
    const state = serve({ worn: [[saddle, null]] });
    const client = createAppQueryClient();
    equipPage(client, 8);
    const equip = await screen.findByTestId('equip-tack-inv-1');
    // Another window puts it on horse 7, whose Tack tab is then opened here.
    state.pieces[0].wornBy = 7;
    await seeSaddle(client);

    await userEvent.click(equip);
    await waitFor(() => expect(client.isMutating()).toBe(0));

    await expectBare(client);
  });
});

describe('Two quick tack changes (Equoria-3ojam)', () => {
  it('leaves neither piece when the second take-off is answered first', async () => {
    const first = later();
    const second = later();
    const between = later();
    const state = serve({
      worn: [
        [saddle, 7],
        [bridle, 7],
      ],
      holds: { 'unequip:inv-1': first.wait, 'unequip:inv-2': second.wait, '7:2': between.wait },
    });
    const client = createAppQueryClient();
    await seeSaddle(client);
    const page = equipPage(client, 7);
    await userEvent.click(await screen.findByTestId('unequip-tack-inv-1'));
    await userEvent.click(screen.getByTestId('unequip-tack-inv-2'));

    await second.release();
    await waitFor(() => expect(state.reads[7]).toBe(2));
    await first.release();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await between.release();
    page.unmount();

    await expectBare(client);
  });

  it('leaves it on no horse when the put-on is carried out before the take-off', async () => {
    const off = later();
    const on = later();
    serve({ holds: { 'unequip:inv-1': off.wait, 'equip:inv-1': on.wait } });
    const client = createAppQueryClient();
    await seeSaddle(client);
    await visit(client, 8);
    const page = show(client, <InventoryPage />);
    await userEvent.click(await screen.findByRole('button', { name: /unequip/i }));
    const { result } = renderHook(() => useEquipItem(), { wrapper: withClient(client) });
    act(() => result.current.mutate({ inventoryItemId: 'inv-1', horseId: 8 }));

    await on.release();
    await off.release();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    page.unmount();

    await expectBare(client, 7);
    await expectBare(client, 8);
  });
});

describe('A late answer to one of two quick changes (Equoria-3ojam)', () => {
  it('does not put on a piece that has been taken off again since', async () => {
    const off = later();
    const on = later();
    const onAnswer = later();
    const slow = later();
    serve({
      holds: {
        'unequip:inv-1': off.wait,
        'equip:inv-1': on.wait,
        'equipAnswer:inv-1': onAnswer.wait,
        '8:2': slow.wait,
      },
    });
    const client = createAppQueryClient();
    await seeSaddle(client);
    await visit(client, 8);
    const page = show(client, <InventoryPage />);
    await userEvent.click(await screen.findByRole('button', { name: /unequip/i }));
    const { result } = renderHook(() => useEquipItem(), { wrapper: withClient(client) });
    act(() => result.current.mutate({ inventoryItemId: 'inv-1', horseId: 8 }));

    // The server puts it on 8 and then takes it off; the put-on's answer comes last.
    await on.release();
    await off.release();
    await onAnswer.release();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    page.unmount();

    await expectBare(client, 8, slow.release);
  });
});

describe('Which horses a tack change reads again (Equoria-3ojam)', () => {
  const readTwice = (reads: Record<number, number>) =>
    Object.keys(reads)
      .map(Number)
      .filter((id) => reads[id] > 1);

  it('reads only the one it came off and the one being looked at, of many visited', async () => {
    const state = serve();
    const client = createAppQueryClient();
    for (let id = 1; id <= 40; id += 1) await visit(client, id);
    const home = renderHook(() => useStableHome(), { wrapper: withClient(client) });
    await waitFor(() => expect(home.result.current.data).toBeDefined());
    home.unmount();
    show(client, <HorseTack id={9} />);
    await screen.findByText('No tack equipped');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(readTwice(state.reads)).toEqual([]);

    await takeOffPages[0].takeOff(client);
    await waitFor(() => expect(client.isFetching()).toBe(0));

    expect(readTwice(state.reads)).toEqual([7, 9]);
    expect(state.stableHomeReads).toBe(1);

    // The others are read when next opened.
    await visit(client, 12);
    expect(state.reads[12]).toBe(2);
  });

  it('keeps what is held of a visited horse it does not concern', async () => {
    const slow = later();
    const state = serve({ holds: { '12:2': slow.wait } });
    const client = createAppQueryClient();
    for (const id of [7, 12]) await visit(client, id);

    await takeOffPages[0].takeOff(client);
    const page = renderHook(() => useHorse(12), { wrapper: withClient(client) });

    // Shown at once from what was held, and read now that it is opened.
    expect(page.result.current.data?.id).toBe(12);
    await waitFor(() => expect(state.reads[12]).toBe(2));
    await slow.release();
  });

  it('reads the one it went on as well as the one it came off', async () => {
    const state = serve();
    const client = createAppQueryClient();
    for (const id of [7, 8, 12]) await visit(client, id);
    const page = show(client, <InventoryPage />);
    await screen.findByRole('button', { name: /unequip/i });
    page.unmount();

    const { result } = renderHook(() => useEquipItem(), { wrapper: withClient(client) });
    await act(() => result.current.mutateAsync({ inventoryItemId: 'inv-1', horseId: 8 }));
    await waitFor(() => expect(client.isFetching()).toBe(0));

    expect(readTwice(state.reads)).toEqual([7, 8]);
  });

  it('recovers a first read that was left before it was answered', async () => {
    const worn = later();
    const other = later();
    const state = serve({ holds: { '7:1': worn.wait, '12:1': other.wait } });
    const client = createAppQueryClient();
    await leaveUnanswered(client, 7, state.reads);
    await leaveUnanswered(client, 12, state.reads);

    await takeOffPages[0].takeOff(client);

    // The one it came off is read again at once; the other is left ready to be read.
    await waitFor(() => expect(state.reads[7]).toBe(2));
    expect(client.getQueryState(['horses', 12])?.fetchStatus).toBe('idle');
    await worn.release();
    await other.release();
    await expectBare(client);
    await visit(client, 12);
    expect(state.reads[12]).toBe(2);
  });
});

const ribbon: Piece = {
  id: 'inv-5',
  itemId: 'mane-ribbon',
  category: 'decorative',
  name: 'Ribbon',
};

const parade = {
  id: 31,
  name: 'Lantern Parade',
  showType: 'parade',
  discipline: 'Parade',
  entryFee: 250,
  closeDate: null,
  status: 'open',
  entryOpen: true,
  heldBy: 'game',
  decorationPlaces: 4,
};
const comet = {
  horseId: 7,
  name: 'Comet',
  alreadyEntered: false,
  eligible: true,
  code: null,
  reason: null,
  rider: null,
  groom: null,
  glitterSprayOnRunNight: false,
};

/** The other places that show what a horse wears, worked out from what the server holds. */
function serveViews(state: ReturnType<typeof serve>, holds: Record<string, Promise<void>> = {}) {
  const reads: Record<string, number> = {};
  const answer = async (view: string, horseId: number, data: (on: Piece[]) => unknown) => {
    const key = `${view}:${horseId}`;
    const read = (reads[key] ?? 0) + 1;
    reads[key] = read;
    const held = data(state.pieces.filter((p) => p.wornBy === horseId));
    await holds[`${key}:${read}`];
    return ok(held);
  };
  server.use(
    http.get('*/api/v1/horses/:id/discipline-scores', ({ params }) =>
      answer('scores', Number(params.id), (on) => {
        const score = 100 + 5 * on.filter((p) => p.category === 'saddle').length;
        return { disciplines: [{ discipline: 'Saddleseat', score, level: 3 }] };
      })
    ),
    http.get('*/api/v1/training-grounds/:id', ({ params }) =>
      answer('sheet', Number(params.id), (on) =>
        sheet({ care: { fedToday: true, shodThisWeek: true, hasTack: on.length > 0 } })
      )
    ),
    http.get('*/api/v1/competition/show/31/entry-options', () =>
      answer('parade', 7, (on) => {
        const decorations = on.map((p) => ({ itemId: p.itemId, name: nameOf(p) }));
        return { show: parade, horses: [{ ...comet, decorations }] };
      })
    )
  );
  return reads;
}

const views = [
  {
    place: 'the Discipline Scores',
    key: 'scores:7',
    piece: saddle,
    page: <DisciplineScoresSection horseId={7} />,
    worn: /^105/,
    bare: /^100/,
    said: () => screen.queryByTestId('discipline-score-Saddleseat')?.textContent,
  },
  {
    place: 'the Training Grounds line',
    key: 'sheet:7',
    piece: saddle,
    page: <TrainingSheet horseId={7} />,
    worn: /· Tacked$/,
    bare: /· No tack$/,
    said: () => screen.queryByText(/· (Tacked|No tack)$/)?.textContent,
  },
  {
    place: 'the Parade entry',
    key: 'parade:7',
    piece: ribbon,
    page: <ParadeEntryDialog showId={31} onClose={() => {}} />,
    worn: /^1 of 4 places$/,
    bare: /^0 of 4 places$/,
    said: () => screen.queryByText(/of 4 places$/)?.textContent,
  },
];

/** A change made by the real hooks, where no page of its own is needed. */
async function change(client: QueryClient, pieceId: string, horseId?: number) {
  const hooks = renderHook(() => ({ on: useEquipItem(), off: useUnequipItem() }), {
    wrapper: withClient(client),
  });
  await act(async () => {
    const { on, off } = hooks.result.current;
    if (horseId === undefined) await off.mutateAsync({ inventoryItemId: pieceId });
    else await on.mutateAsync({ inventoryItemId: pieceId, horseId });
  });
  hooks.unmount();
}

/** The lists the player holds when she presses. */
async function seeLists(client: QueryClient) {
  const page = show(client, <InventoryPage />);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  page.unmount();
}

const changes = [
  { how: 'taken off', wornBy: 7, to: undefined, before: 'worn', after: 'bare' },
  { how: 'moved to another horse', wornBy: 7, to: 8, before: 'worn', after: 'bare' },
  { how: 'put on', wornBy: null, to: 7, before: 'bare', after: 'worn' },
] as const;

describe.each(views)('What $place shows after a tack change (Equoria-zgkz4)', (view) => {
  it.each(changes)('is right when next opened after tack is $how', async (made) => {
    const slow = later();
    const state = serve({ worn: [[view.piece, made.wornBy]] });
    const reads = serveViews(state, { [`${view.key}:2`]: slow.wait });
    const client = createAppQueryClient();
    const first = show(client, view.page);
    await waitFor(() => expect(view.said()).toMatch(view[made.before]));
    first.unmount();
    await seeLists(client);

    await change(client, view.piece.id, made.to);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    // Nothing of it is on screen, so nothing of it is read.
    expect(reads[view.key]).toBe(1);

    show(client, view.page);
    expect(view.said() ?? '').not.toMatch(view[made.before]);
    await slow.release();
    await waitFor(() => expect(view.said()).toMatch(view[made.after]));
  });

  it('is read again when on screen as the change is answered', async () => {
    const state = serve({ worn: [[view.piece, 7]] });
    const reads = serveViews(state);
    const client = createAppQueryClient();
    await seeLists(client);
    show(client, view.page);
    await waitFor(() => expect(view.said()).toMatch(view.worn));

    await change(client, view.piece.id);

    await waitFor(() => expect(view.said()).toMatch(view.bare));
    expect(reads[view.key]).toBe(2);
  });
});

describe('The same kind of saddle on two horses (Equoria-zgkz4)', () => {
  const twoSaddles: [Piece, number][] = [
    [saddle, 7],
    [{ ...saddle, id: 'inv-4' }, 8],
  ];

  it("keeps the other wearer's Tack tab when one is taken off", async () => {
    const slow = later();
    serve({ worn: twoSaddles, holds: { '8:2': slow.wait } });
    const client = createAppQueryClient();
    await visit(client, 8);
    await seeLists(client);

    await change(client, 'inv-1');
    show(client, <HorseTack id={8} />);

    expect(saddleRow()).toHaveTextContent('All Purpose Saddle');
    await slow.release();
  });

  it("keeps the other wearer's Discipline Scores without reading them again", async () => {
    const state = serve({ worn: twoSaddles });
    const reads = serveViews(state);
    const client = createAppQueryClient();
    const page = <DisciplineScoresSection horseId={8} />;
    const said = () => screen.queryByTestId('discipline-score-Saddleseat')?.textContent;
    const first = show(client, page);
    await waitFor(() => expect(said()).toMatch(/^105/));
    first.unmount();
    await seeLists(client);

    await change(client, 'inv-1');
    show(client, page);

    expect(said()).toMatch(/^105/);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(reads['scores:8']).toBe(1);
  });
});
