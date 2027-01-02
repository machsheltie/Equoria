/**
 * The Tack tab does not keep tack that was taken off (Equoria-3ojam).
 *
 * The real Inventory and Equip pages, the real horse read and Tack tab, and the app's own
 * query client. MSW at the HTTP boundary only; each read is answered with what the server
 * held when the read came.
 */

import type { ReactElement } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useHorse } from '@/hooks/api/useHorses';
import { useEquipItem } from '@/hooks/api/useInventory';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseEquipPage from '../../horses/HorseEquipPage';
import InventoryPage from '../../InventoryPage';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import TackTab from '../TackTab';

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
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

/**
 * One saddle, on horse 7. `holds` keeps the answer to a read of that horse back, by the
 * number of the read. With `isAnswerLost` the server takes the saddle off and says 500.
 */
function serve(holds: Record<number, Promise<void>> = {}, isAnswerLost = false) {
  const state = { wornBy: 7 as number | null, reads: 0 };
  const saddle = () => ({
    id: 'inv-1',
    itemId: 'all-purpose-saddle',
    category: 'saddle',
    name: 'All Purpose Saddle',
    quantity: 1,
    equippedToHorseId: state.wornBy,
    equippedToHorseName: state.wornBy === null ? null : 'Comet',
  });
  server.use(
    http.get('*/api/v1/horses/7', async () => {
      const worn = state.wornBy === 7;
      state.reads += 1;
      await holds[state.reads];
      return ok({
        id: 7,
        name: 'Comet',
        tack: worn ? { saddle: 'all-purpose-saddle' } : {},
        tackNames: worn ? { saddle: 'All Purpose Saddle' } : {},
      });
    }),
    http.get('*/api/v1/horses/7/equippable', () => ok({ tack: [saddle()], feed: [] })),
    http.get('*/api/v1/inventory', () => ok({ items: [saddle()], total: 1 })),
    http.get('*/api/v1/feed-shop/catalog', () => ok([])),
    http.post('*/api/v1/inventory/unequip', () => {
      state.wornBy = null;
      return isAnswerLost
        ? HttpResponse.json({ success: false }, { status: 500 })
        : ok({ items: [saddle()], unequippedItem: saddle() });
    }),
    http.post('*/api/v1/inventory/equip', () => {
      state.wornBy = 8;
      return ok({ items: [saddle()], equippedItem: saddle() });
    })
  );
  return state;
}

function HorseTack() {
  const { data } = useHorse(7);
  return data ? <TackTab horse={normalizeHorseDetail(data)} /> : null;
}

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
      const page = show(client, <HorseEquipPage />, '/horses/7/equip', '/horses/:id/equip');
      await userEvent.click(await screen.findByTestId('unequip-tack-inv-1'));
      await waitFor(() => expect(client.isMutating()).toBe(0));
      page.unmount();
    },
  },
];

describe.each(takeOffPages)('Tack taken off on $place (Equoria-3ojam)', ({ takeOff }) => {
  it('is gone from the Tack tab when she goes back to it', async () => {
    serve();
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOff(client);
    show(client, <HorseTack />);

    expect(await screen.findByText('No tack equipped')).toBeInTheDocument();
    expect(saddleRow()).not.toBeInTheDocument();
  });

  it('is not brought back by an older read that answers late', async () => {
    const old = later();
    const state = serve({ 2: old.wait });
    const client = createAppQueryClient();
    await seeSaddle(client);
    void client.refetchQueries({ queryKey: horseKey });
    await waitFor(() => expect(state.reads).toBe(2));

    await takeOff(client);
    await old.release();
    show(client, <HorseTack />);

    expect(await screen.findByText('No tack equipped')).toBeInTheDocument();
    expect(saddleRow()).not.toBeInTheDocument();
  });
});

describe('Other ways a worn saddle leaves a horse (Equoria-3ojam)', () => {
  it('is gone when the answer to taking it off is lost', async () => {
    serve({}, true);
    const client = createAppQueryClient();
    await seeSaddle(client);

    await takeOffPages[0].takeOff(client);
    show(client, <HorseTack />);

    expect(await screen.findByText('No tack equipped')).toBeInTheDocument();
  });

  it('is gone from this horse once it is put on another', async () => {
    const old = later();
    const state = serve({ 2: old.wait });
    const client = createAppQueryClient();
    await seeSaddle(client);
    void client.refetchQueries({ queryKey: horseKey });
    await waitFor(() => expect(state.reads).toBe(2));

    const { result } = renderHook(() => useEquipItem(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(() => result.current.mutateAsync({ inventoryItemId: 'inv-1', horseId: 8 }));
    await old.release();
    show(client, <HorseTack />);

    expect(await screen.findByText('No tack equipped')).toBeInTheDocument();
    expect(saddleRow()).not.toBeInTheDocument();
  });
});
