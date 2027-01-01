/**
 * Two quick changes on the horse's equip page, whose answers come in either order: the
 * page keeps the latest choice, and ends with what the server holds (Equoria-kf1bx).
 *
 * The real hooks and the app's own query client. MSW at the HTTP boundary only; the test
 * says when the server carries out each change, and when its answer comes.
 */
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { EquippableResponse, HorseSummary } from '@/lib/api-client';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { useEquipFeed, useUnequipFeed } from '../useEquipFeed';
import { useEquippable } from '../useEquippable';
import { useHorse } from '../useHorses';
import { useEquipItem, useUnequipItem } from '../useInventory';

const horseKey = ['horses', 5];
const equippableKey = ['equippable', 5];
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = () => HttpResponse.json({ success: false, message: 'no' }, { status: 400 });
const lost = () => HttpResponse.error();
/** Long enough for an answer, and a read it starts, to pass through the API client. */
const passes = () => act(() => new Promise<void>((done) => setTimeout(done, 60)));

type Tier = 'basic' | 'elite' | 'performance';
type Choice = Tier | null;
interface Held {
  feed: Choice;
  worn: string[];
}
interface Sent {
  carryOut: () => void;
  /** Sends the answer; `answer` also waits until the page has it. */
  reply: (_response?: Response) => void;
  answer: (_response?: Response) => Promise<void>;
}

const starred = (list?: EquippableResponse) =>
  list?.feed.find((f) => f.isCurrentlyEquippedToThisHorse)?.feedType ?? null;
const worn = (list?: EquippableResponse) =>
  (list?.tack ?? []).filter((t) => t.equippedToHorseId === 5).map((t) => t.id);

async function openPage(held: Held) {
  const sent: Sent[] = [];
  const reads = { horse: 0, equippable: 0 };
  /** The next read of each kind waits for this. */
  const holdNext: { horse?: Promise<void>; equippable?: Promise<void> } = {};
  const read = async (what: 'horse' | 'equippable', data: unknown) => {
    reads[what] += 1;
    const wait = holdNext[what];
    delete holdNext[what];
    await wait;
    return ok(data);
  };
  const change = (carryOut: () => void, data: unknown) => {
    let come: (_response: Response) => void = () => {};
    const response = new Promise<Response>((done) => (come = done));
    const reply = (given: Response = ok(data)) => come(given);
    sent.push({
      carryOut,
      reply,
      answer: async (given) => {
        reply(given);
        await passes();
      },
    });
    return response;
  };
  server.use(
    http.get('*/api/v1/horses/5', () =>
      read('horse', { id: 5, name: 'Comet', equippedFeedType: held.feed })
    ),
    http.get('*/api/v1/horses/5/equippable', () =>
      read('equippable', {
        tack: ['saddle', 'bridle'].map((id) => ({
          id,
          itemId: id,
          name: id,
          category: id,
          equippedToHorseId: held.worn.includes(id) ? 5 : null,
        })),
        feed: ['basic', 'elite', 'performance'].map((feedType) => ({
          feedType,
          name: feedType,
          quantity: 3,
          isCurrentlyEquippedToThisHorse: held.feed === feedType,
        })),
      })
    ),
    http.post('*/api/v1/horses/5/equip-feed', async ({ request }) => {
      const { feedType } = (await request.json()) as { feedType: Tier };
      return change(
        () => {
          held.feed = feedType;
        },
        { horseId: 5, equippedFeedType: feedType }
      );
    }),
    http.post('*/api/v1/horses/5/unequip-feed', () =>
      change(
        () => {
          held.feed = null;
        },
        { horseId: 5, equippedFeedType: null }
      )
    ),
    http.post('*/api/v1/inventory/equip', async ({ request }) => {
      const { inventoryItemId } = (await request.json()) as { inventoryItemId: string };
      return change(() => void held.worn.push(inventoryItemId), {});
    }),
    http.post('*/api/v1/inventory/unequip', async ({ request }) => {
      const { inventoryItemId } = (await request.json()) as { inventoryItemId: string };
      return change(() => {
        held.worn = held.worn.filter((id) => id !== inventoryItemId);
      }, {});
    })
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({
      horse: useHorse(5),
      page: useEquippable(5),
      equip: useEquipFeed(5),
      unequip: useUnequipFeed(5),
      putOn: useEquipItem(),
      takeOff: useUnequipItem(),
    }),
    { wrapper }
  );
  await waitFor(() => {
    expect(result.current.horse.data).toBeDefined();
    expect(result.current.page.data).toBeDefined();
  });

  /** Presses, and returns once the server has the request. */
  const send = async (press: () => void) => {
    const count = sent.length + 1;
    act(press);
    await waitFor(() => expect(sent).toHaveLength(count));
    return sent[count - 1];
  };
  const choose = (choice: Choice) =>
    send(() =>
      choice === null ? result.current.unequip.mutate() : result.current.equip.mutate(choice)
    );
  const putOn = (inventoryItemId: string) =>
    send(() => result.current.putOn.mutate({ inventoryItemId, horseId: 5 }));
  const takeOff = (inventoryItemId: string) =>
    send(() => result.current.takeOff.mutate({ inventoryItemId }));

  const shown = () => ({
    horse: client.getQueryData<HorseSummary>(horseKey)?.equippedFeedType ?? null,
    star: starred(client.getQueryData<EquippableResponse>(equippableKey)),
  });
  /** Every state the page is given from now on, however briefly. */
  const watch = () => {
    const seen = { star: new Set<unknown>(), horse: new Set<unknown>(), worn: new Set<string>() };
    client.getQueryCache().subscribe(() => {
      seen.star.add(shown().star);
      seen.horse.add(shown().horse);
      seen.worn.add(worn(client.getQueryData<EquippableResponse>(equippableKey)).join());
    });
    return seen;
  };
  const startRead = async (what: 'horse' | 'equippable') => {
    let release: () => void = () => {};
    holdNext[what] = new Promise<void>((done) => (release = done));
    const count = reads[what] + 1;
    const queryKey = what === 'horse' ? horseKey : equippableKey;
    act(() => void client.refetchQueries({ queryKey, exact: true }));
    await waitFor(() => expect(reads[what]).toBe(count));
    return async () => {
      release();
      await passes();
    };
  };
  return { choose, putOn, takeOff, shown, watch, startRead, reads, holdNext };
}

const pairs: { what: string; first: Choice; second: Choice }[] = [
  { what: 'Equip, then Unequip', first: 'elite', second: null },
  { what: 'Unequip, then Equip on another tier', first: null, second: 'elite' },
  { what: 'Equip, then Equip on another tier', first: 'elite', second: 'performance' },
];
const orders = [
  { order: 'in the order pressed', firstAnswersFirst: true },
  { order: 'the other way round', firstAnswersFirst: false },
];
const cases = pairs.flatMap((pair) => orders.map((order) => ({ ...pair, ...order })));

describe.each(cases)('$what, answered $order (Equoria-kf1bx)', (pair) => {
  const { first, second, firstAnswersFirst } = pair;
  const inOrder = <T,>(a: T, b: T) => (firstAnswersFirst ? [a, b] : [b, a]);

  it('shows the latest choice throughout, and reads after the last answer', async () => {
    const { choose, shown, watch, reads } = await openPage({ feed: 'basic', worn: [] });
    const a = await choose(first);
    const b = await choose(second);
    const seen = watch();
    a.carryOut();
    b.carryOut();
    const [early, late] = inOrder(a, b);

    await early.answer();
    expect(shown()).toEqual({ horse: second, star: second });
    expect(reads).toEqual({ horse: 1, equippable: 1 });
    await late.answer();

    expect(shown()).toEqual({ horse: second, star: second });
    expect([...seen.star]).toEqual([second]);
    // Until the first answer the horse holds what she was given before both.
    expect([...seen.horse].filter((feed) => feed !== 'basic')).toEqual([second]);
    expect(reads).toEqual({ horse: 2, equippable: 2 });
  });

  it('ends with what the server holds when it carried them out the other way round', async () => {
    const { choose, shown } = await openPage({ feed: 'basic', worn: [] });
    const a = await choose(first);
    const b = await choose(second);
    b.carryOut();
    a.carryOut();
    const [early, late] = inOrder(a, b);

    await early.answer();
    expect(shown()).toEqual({ horse: second, star: second });
    await late.answer();

    expect(shown()).toEqual({ horse: first, star: first });
  });

  it.each([
    { how: 'is refused', response: refused, isCarriedOut: false },
    { how: 'is carried out and its answer lost', response: lost, isCarriedOut: true },
    { how: 'is lost on the way', response: lost, isCarriedOut: false },
  ])('shows what the server holds when the later change $how', async (later) => {
    const { choose, shown } = await openPage({ feed: 'basic', worn: [] });
    const a = await choose(first);
    const b = await choose(second);
    a.carryOut();
    if (later.isCarriedOut) b.carryOut();
    const [early, late] = inOrder(
      () => a.answer(),
      () => b.answer(later.response())
    );

    await early();
    await late();

    const held = later.isCarriedOut ? second : first;
    expect(shown()).toEqual({ horse: held, star: held });
  });
});

it('goes back to the earlier choice when both changes are refused (Equoria-kf1bx)', async () => {
  const { choose, shown } = await openPage({ feed: 'basic', worn: [] });
  const a = await choose('elite');
  const b = await choose(null);
  await a.answer(refused());
  expect(shown().star).toBe(null);
  await b.answer(refused());
  expect(shown()).toEqual({ horse: 'basic', star: 'basic' });
});

it('two answers in the same moment are still followed by a read (Equoria-kf1bx)', async () => {
  const { choose, shown, reads } = await openPage({ feed: 'basic', worn: [] });
  const a = await choose('elite');
  const b = await choose(null);
  b.carryOut();
  a.carryOut();
  a.reply();
  b.reply();
  await passes();
  expect(reads).toEqual({ horse: 2, equippable: 2 });
  expect(shown()).toEqual({ horse: 'elite', star: 'elite' });
});

it('a read answered between the two answers brings no earlier choice back (Equoria-kf1bx)', async () => {
  const { choose, shown, watch, startRead } = await openPage({ feed: 'basic', worn: [] });
  const a = await choose('elite');
  const b = await choose(null);
  const seen = watch();
  const releaseHorse = await startRead('horse');
  const releaseList = await startRead('equippable');
  a.carryOut();
  await a.answer();
  await releaseHorse();
  await releaseList();
  expect(shown()).toEqual({ horse: null, star: null });
  b.carryOut();
  await b.answer();
  expect(shown()).toEqual({ horse: null, star: null });
  expect([...seen.star]).toEqual([null]);
});

it('a third change does not lose the read owed to the first two (Equoria-kf1bx)', async () => {
  const { choose, shown, holdNext } = await openPage({ feed: 'basic', worn: [] });
  const a = await choose('elite');
  const b = await choose(null);
  b.carryOut();
  a.carryOut();
  let release: () => void = () => {};
  holdNext.equippable = new Promise<void>((done) => (release = done));
  await a.answer();
  await b.answer();
  // That read is still on its way when the third is pressed, which stops it.
  const c = await choose('performance');
  await c.answer(refused());
  release();
  await passes();
  expect(shown()).toEqual({ horse: 'elite', star: 'elite' });
});

it('an older read of the horse does not hide a change whose answer is lost (Equoria-kf1bx)', async () => {
  const { choose, shown, startRead } = await openPage({ feed: 'basic', worn: [] });
  const release = await startRead('horse');
  const a = await choose('elite');
  a.carryOut();
  await a.answer(lost());
  await release();
  expect(shown().horse).toBe('elite');
});

describe('two pieces of tack changed quickly (Equoria-kf1bx)', () => {
  it.each(orders)('stay as pressed when answered $order', async ({ firstAnswersFirst }) => {
    const { putOn, takeOff, watch } = await openPage({ feed: null, worn: ['bridle'] });
    const a = await putOn('saddle');
    const b = await takeOff('bridle');
    const seen = watch();
    const [early, late] = firstAnswersFirst ? [a, b] : [b, a];
    early.carryOut();
    await early.answer();
    late.carryOut();
    await late.answer();
    expect([...seen.worn]).toEqual(['saddle']);
  });

  it('a refused one goes back alone, and the list is read after the last answer', async () => {
    const { putOn, watch, reads } = await openPage({ feed: null, worn: [] });
    const a = await putOn('saddle');
    const b = await putOn('bridle');
    const seen = watch();
    await a.answer(refused());
    expect([...seen.worn].at(-1)).toBe('bridle');
    expect(reads.equippable).toBe(1);
    b.carryOut();
    await b.answer();
    expect([...seen.worn].at(-1)).toBe('bridle');
    expect([...seen.worn]).not.toContain('');
    expect(reads.equippable).toBe(2);
  });
});
