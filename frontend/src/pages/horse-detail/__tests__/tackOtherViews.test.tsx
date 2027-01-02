/**
 * After a tack change no other place shows the old tack (Equoria-zgkz4).
 *
 * The real Discipline Scores section, Training sheet and Parade window over the app's
 * own query client. MSW at the HTTP boundary only.
 */

import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type QueryClient } from '@tanstack/react-query';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import ParadeEntryDialog from '@/components/competition/ParadeEntryDialog';
import { sheet } from '@/components/training/grounds/__tests__/fixtures';
import { TrainingSheet } from '@/components/training/grounds/TrainingSheet';
import { useEquipItem, useUnequipItem } from '@/hooks/api/useInventory';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import InventoryPage from '../../InventoryPage';
import DisciplineScoresSection from '../DisciplineScoresSection';
import {
  ok,
  later,
  type Piece,
  saddle,
  nameOf,
  serve,
  HorseTack,
  withClient,
  show,
  saddleRow,
  visit,
} from './tackServer';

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
    http.get('*/api/v1/competition/show/:showId/entry-options', ({ params }) => {
      const id = Number(params.showId);
      return answer(id === parade.id ? 'parade' : `parade${id}`, 7, (on) => {
        const decorations = on.map((p) => ({ itemId: p.itemId, name: nameOf(p) }));
        return { show: { ...parade, id }, horses: [{ ...comet, decorations }] };
      });
    })
  );
  return reads;
}

const pressWindowButton = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }));

const views = [
  {
    place: 'the Discipline Scores',
    key: 'scores:7',
    piece: saddle,
    page: <DisciplineScoresSection horseId={7} />,
    worn: /^105/,
    bare: /^100/,
    said: () => screen.queryByTestId('discipline-score-Saddleseat')?.textContent,
    takeOff: (client: QueryClient) => change(client, saddle.id),
  },
  {
    place: 'the Training Grounds line',
    key: 'sheet:7',
    piece: saddle,
    page: <TrainingSheet horseId={7} />,
    worn: /· Tacked$/,
    bare: /· No tack$/,
    said: () => screen.queryByText(/· (Tacked|No tack)$/)?.textContent,
    takeOff: (client: QueryClient) => change(client, saddle.id),
  },
  {
    place: 'the Parade entry',
    key: 'parade:7',
    piece: ribbon,
    page: <ParadeEntryDialog showId={31} onClose={() => {}} />,
    worn: /^1 of 4 places$/,
    bare: /^0 of 4 places$/,
    said: () => screen.queryByText(/of 4 places$/)?.textContent,
    // The window's own button: the change a page makes while this window is open.
    takeOff: () => pressWindowButton('Take off'),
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

    await view.takeOff(client);

    await waitFor(() => expect(view.said()).toMatch(view.bare));
    expect(reads[view.key]).toBe(2);
  });

  it('is not put back by a read under way as the change is answered', async () => {
    const slow = later();
    const state = serve({ worn: [[view.piece, 7]] });
    const reads = serveViews(state, { [`${view.key}:2`]: slow.wait });
    const client = createAppQueryClient();
    await seeLists(client);
    show(client, view.page);
    await waitFor(() => expect(view.said()).toMatch(view.worn));
    act(() => {
      void client.refetchQueries({ type: 'active' });
    });
    await waitFor(() => expect(reads[view.key]).toBe(2));

    await view.takeOff(client);
    await waitFor(() => expect(view.said()).toMatch(view.bare));
    await slow.release();

    expect(view.said()).toMatch(view.bare);
  });

  it.each([
    { how: 'whose answer was lost', answer: { isAnswerLost: true }, after: 'bare' },
    { how: 'that was refused', answer: { isRefused: true }, after: 'worn' },
  ] as const)('is right when next opened after a take-off $how', async (made) => {
    const state = serve({ ...made.answer, worn: [[view.piece, 7]] });
    serveViews(state);
    const client = createAppQueryClient();
    const first = show(client, view.page);
    await waitFor(() => expect(view.said()).toMatch(view.worn));
    first.unmount();
    await seeLists(client);

    await expect(change(client, view.piece.id)).rejects.toThrow();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    show(client, view.page);

    const wrong = made.after === 'bare' ? view.worn : view.bare;
    expect(view.said() ?? '').not.toMatch(wrong);
    await waitFor(() => expect(view.said()).toMatch(view[made.after]));
  });
});

describe('A Parade item changed in one Parade window (Equoria-zgkz4)', () => {
  const places = () => screen.queryByText(/of 4 places$/)?.textContent;
  const window31 = <ParadeEntryDialog showId={31} onClose={() => {}} />;
  const window32 = <ParadeEntryDialog showId={32} onClose={() => {}} />;
  const none = '0 of 4 places';
  const one = '1 of 4 places';

  it.each([
    { button: 'Put on', wornBy: null, isAnswerLost: false, before: none, after: one },
    { button: 'Take off', wornBy: 7, isAnswerLost: false, before: one, after: none },
    { button: 'Take off', wornBy: 7, isAnswerLost: true, before: one, after: none },
  ])(
    "is not shown the old way in another Parade after '$button' (answer lost: $isAnswerLost)",
    async ({ button, wornBy, isAnswerLost, before, after }) => {
      const slow = later();
      const state = serve({ worn: [[ribbon, wornBy]], isAnswerLost });
      serveViews(state, { 'parade32:7:2': slow.wait });
      const client = createAppQueryClient();
      const other = show(client, window32);
      await waitFor(() => expect(places()).toBe(before));
      other.unmount();

      const open = show(client, window31);
      await waitFor(() => expect(places()).toBe(before));
      await pressWindowButton(button);
      await waitFor(() => expect(places()).toBe(after));
      await waitFor(() => expect(client.isFetching()).toBe(0));
      open.unmount();

      show(client, window32);
      expect(places() ?? '').not.toBe(before);
      await slow.release();
      await waitFor(() => expect(places()).toBe(after));
    }
  );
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
