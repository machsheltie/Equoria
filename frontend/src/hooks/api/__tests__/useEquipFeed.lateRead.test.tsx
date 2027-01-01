/**
 * A read that began before a change on the horse's equip page does not bring the
 * earlier choice back when it answers late (Equoria-kf1bx; the cure of Equoria-xrbw9).
 *
 * The real hooks and the app's own query client. MSW at the HTTP boundary only; each
 * read is answered with what the server held when the read came.
 */
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { useEquipFeed, useUnequipFeed } from '../useEquipFeed';
import { useEquippable } from '../useEquippable';
import { useHorse } from '../useHorses';
import { useEquipItem } from '../useInventory';

const horseKey = ['horses', 5];
const equippableKey = ['equippable', 5];
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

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

interface Held {
  feed: string | null;
  tack: string[];
}

/** `holds` keeps the answer to a read back, by the number of the read. */
function setUp(
  feed: string | null,
  holds: { horse?: Record<number, Promise<void>>; equippable?: Record<number, Promise<void>> },
  writing?: Promise<void>
) {
  const state: Held = { feed, tack: [] };
  const reads = { horse: 0, equippable: 0 };
  const write = async (change: Partial<Held>) => {
    await writing;
    Object.assign(state, change);
  };
  server.use(
    http.get('*/api/v1/horses/5', async () => {
      const horse = { id: 5, name: 'Comet', equippedFeedType: state.feed, tack: state.tack };
      reads.horse += 1;
      await holds.horse?.[reads.horse];
      return ok(horse);
    }),
    http.get('*/api/v1/horses/5/equippable', async () => {
      const equippable = {
        tack: [],
        feed: ['basic', 'elite'].map((feedType) => ({
          feedType,
          name: feedType,
          quantity: 3,
          isCurrentlyEquippedToThisHorse: state.feed === feedType,
        })),
      };
      reads.equippable += 1;
      await holds.equippable?.[reads.equippable];
      return ok(equippable);
    }),
    http.post('*/api/v1/horses/5/equip-feed', async () => {
      await write({ feed: 'elite' });
      return ok({ horseId: 5, equippedFeedType: 'elite' });
    }),
    http.post('*/api/v1/horses/5/unequip-feed', async () => {
      await write({ feed: null });
      return ok({ horseId: 5, equippedFeedType: null });
    }),
    http.post('*/api/v1/inventory/equip', async () => {
      await write({ tack: ['saddle'] });
      return ok({});
    })
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const startRead = (queryKey: unknown[]) =>
    act(async () => void client.refetchQueries({ queryKey, exact: true }));
  const isSent = (what: keyof typeof reads, count: number) =>
    waitFor(() => expect(reads[what]).toBe(count));
  return { client, wrapper, startRead, isSent, reads };
}

const changes = [
  {
    what: 'a chosen feed',
    useWrite: () => {
      const equip = useEquipFeed(5);
      return () => equip.mutate('elite');
    },
    before: 'basic',
    after: 'elite',
  },
  {
    what: 'a feed put away',
    useWrite: () => {
      const unequip = useUnequipFeed(5);
      return () => unequip.mutate();
    },
    before: 'basic',
    after: null,
  },
];

const starred = (data: unknown) =>
  (data as { feed: { feedType: string; isCurrentlyEquippedToThisHorse: boolean }[] }).feed.find(
    (f) => f.isCurrentlyEquippedToThisHorse
  )?.feedType ?? null;

describe.each(changes)('$what (Equoria-kf1bx)', ({ useWrite, before, after }) => {
  it('stays when a read of the horse that began before it answers late', async () => {
    const older = later();
    const { client, wrapper, startRead, isSent } = setUp(before, { horse: { 2: older.wait } });
    const { result } = renderHook(() => ({ horse: useHorse(5), write: useWrite() }), { wrapper });
    await waitFor(() => expect(result.current.horse.data?.equippedFeedType).toBe(before));
    await startRead(horseKey);
    await isSent('horse', 2);

    act(() => result.current.write());
    await waitFor(() => expect(result.current.horse.data?.equippedFeedType).toBe(after));
    await older.release();

    expect(client.getQueryData(horseKey)).toMatchObject({ equippedFeedType: after });
    // The horse was being read for a reason: read again, after the change.
    await isSent('horse', 3);
  });

  it('stays starred when the equip page was read again before the answer', async () => {
    const [older, writing] = [later(), later()];
    const { client, wrapper, startRead, isSent } = setUp(
      before,
      { equippable: { 2: older.wait } },
      writing.wait
    );
    const { result } = renderHook(() => ({ page: useEquippable(5), write: useWrite() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.page.data).toBeDefined());

    act(() => result.current.write());
    await waitFor(() => expect(starred(result.current.page.data)).toBe(after));
    await startRead(equippableKey);
    await isSent('equippable', 2);
    await writing.release();
    await older.release();

    expect(starred(client.getQueryData(equippableKey))).toBe(after);
    await isSent('equippable', 3);
  });
});

it('tack put on shows on the horse although an older read answers late (Equoria-kf1bx)', async () => {
  const older = later();
  const { client, wrapper, startRead, isSent } = setUp(null, { horse: { 2: older.wait } });
  // The horse's page is left for the equip page while the horse is being read.
  const page = renderHook(() => useHorse(5), { wrapper });
  await waitFor(() => expect(page.result.current.data).toBeDefined());
  await startRead(horseKey);
  await isSent('horse', 2);
  page.unmount();
  const { result } = renderHook(() => useEquipItem(), { wrapper });

  act(() => result.current.mutate({ inventoryItemId: 'saddle', horseId: 5 }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  await older.release();

  await waitFor(() => expect(client.getQueryData(horseKey)).toMatchObject({ tack: ['saddle'] }));
});

it('reads nothing at once when no read was under way (Equoria-28cj)', async () => {
  const { wrapper, reads } = setUp('basic', {});
  const { result } = renderHook(() => ({ horse: useHorse(5), equip: useEquipFeed(5) }), {
    wrapper,
  });
  await waitFor(() => expect(result.current.horse.data).toBeDefined());
  act(() => result.current.equip.mutate('elite'));
  await waitFor(() => expect(result.current.equip.isSuccess).toBe(true));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(reads.horse).toBe(1);
});
