/**
 * What the player's own read of a horse holds once the server has said he is not hers
 * (Equoria-aqxv4.6): nothing, whatever answer comes late, until a good read.
 *
 * The real hooks and the app's own query client. MSW at the HTTP boundary only.
 */
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider, type UseMutationResult } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { useEquipFeed, useUnequipFeed } from '../useEquipFeed';
import { useFeedHorse } from '../useFeedHorse';
import { useHorse } from '../useHorses';
import { useSetStudStanding } from '../useStuds';

const key = ['horses', 5];
const stallion = { id: 5, name: 'Thunder Orchard', studStatus: 'At Private Stud', studFee: 500 };
const studSaved = { studStatus: 'At Public Stud', studFee: 600 };
const studListing = '*/api/v1/horses/5/stud-listing';
const good = (data: object = stallion) => HttpResponse.json({ success: true, data });
const gone = () =>
  HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
const fails = () => HttpResponse.json({ success: false }, { status: 500 });
const expired = () => HttpResponse.json({ success: false }, { status: 401 });

/** An answer that comes when the test says so. */
function later() {
  let come: (_answer: Response) => void = () => {};
  const answer = new Promise<Response>((done) => (come = done));
  return { answer: () => answer, come: (response: Response) => act(async () => come(response)) };
}

/**
 * The horse held by two readers. Each later read takes the next of `reads`; the last one
 * answers every read after it.
 */
async function held(
  useWrite: () => object,
  reads: (() => Response | Promise<Response>)[],
  gcTime?: number
) {
  let sent = 0;
  const answers = [() => good(), ...reads];
  server.use(
    http.get('*/api/v1/horses/5', () => {
      const answer = answers[Math.min(sent, answers.length - 1)];
      sent += 1;
      return answer();
    })
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false, gcTime } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const page = renderHook(
    () => ({
      horse: useHorse(5),
      again: useHorse(5),
      write: useWrite() as UseMutationResult<unknown, unknown, unknown>,
    }),
    { wrapper }
  );
  await waitFor(() => expect(page.result.current.horse.data).toBeDefined());
  const isSent = (count: number) => waitFor(() => expect(sent).toBe(count));
  const isRead = () => waitFor(() => expect(client.isFetching()).toBe(0));
  const readAgain = () => act(() => client.refetchQueries({ queryKey: key, exact: true }));
  const startsRead = () =>
    act(async () => void client.refetchQueries({ queryKey: key, exact: true }));
  const holdsNothing = () => {
    expect(client.getQueryData(key)).toBeUndefined();
    expect(page.result.current.horse.data).toBeUndefined();
    expect(page.result.current.again.data).toBeUndefined();
  };
  return { client, wrapper, page, isSent, isRead, readAgain, startsRead, holdsNothing };
}

/** Long enough for an answer to pass through the API client, also when nobody waits for it. */
const passes = () => act(() => new Promise((done) => setTimeout(done, 50)));
const named = (name: string) => ({ ...stallion, name });
const fed = {
  skipped: false,
  horse: { id: 5, lastFedDate: '2026-12-30', equippedFeedType: 'basic' },
};

describe('a horse sold elsewhere', () => {
  it.each([
    {
      what: 'a feeding',
      useWrite: () => useFeedHorse(5),
      address: 'feed',
      change: undefined,
      answer: fed,
    },
    {
      what: 'a chosen feed',
      useWrite: () => useEquipFeed(5),
      address: 'equip-feed',
      change: 'basic',
      answer: { horseId: 5, equippedFeedType: 'basic' },
    },
    {
      what: 'a feed put away',
      useWrite: () => useUnequipFeed(5),
      address: 'unequip-feed',
      change: undefined,
      answer: { horseId: 5, equippedFeedType: null },
    },
    {
      what: 'a stud save',
      useWrite: () => useSetStudStanding(5),
      address: 'stud-listing',
      change: { fee: 600 },
      answer: studSaved,
    },
  ])(
    'is not brought back by the late answer to $what',
    async ({ useWrite, address, change, answer }) => {
      const write = later();
      server.use(http.post(`*/api/v1/horses/5/${address}`, write.answer));
      const { page, isRead, readAgain, holdsNothing } = await held(useWrite, [gone, fails]);
      act(() => page.result.current.write.mutate(change));
      await readAgain();
      await waitFor(() => expect(page.result.current.horse.error?.statusCode).toBe(404));
      holdsNothing();

      await write.come(good(answer));
      await waitFor(() => expect(page.result.current.write.isSuccess).toBe(true));
      await isRead();
      holdsNothing();
      await waitFor(() => expect(page.result.current.horse.isError).toBe(true));
    }
  );

  it.each([
    ['while the newer read is on its way', true],
    ['after the newer read has failed', false],
  ])('is gone when a read the save had replaced says so %s', async (_when, isOnItsWay) => {
    const [older, newer, save] = [later(), later(), later()];
    server.use(http.post(studListing, save.answer));
    const { page, isSent, isRead, startsRead, holdsNothing } = await held(
      () => useSetStudStanding(5),
      [older.answer, newer.answer]
    );
    act(() => page.result.current.write.mutate({ fee: 600 }));
    await startsRead();
    await isSent(2);
    await save.come(good(studSaved));
    await isSent(3);
    if (isOnItsWay) {
      await older.come(gone());
      await waitFor(holdsNothing);
      expect(page.result.current.horse.error?.statusCode).toBe(404);
      await newer.come(fails());
    } else {
      await newer.come(fails());
      await isRead();
      await older.come(gone());
    }
    await isRead();
    await waitFor(holdsNothing);
    expect(page.result.current.horse.isError).toBe(true);
  });

  it('stays hers when the older read says he is gone after a newer one was good', async () => {
    const [older, save] = [later(), later()];
    server.use(http.post(studListing, save.answer));
    const newest = { ...stallion, ...studSaved, name: 'Bought Back' };
    const { client, page, isSent, isRead, startsRead } = await held(
      () => useSetStudStanding(5),
      [older.answer, () => good(newest)]
    );
    act(() => page.result.current.write.mutate({ fee: 600 }));
    await startsRead();
    await isSent(2);
    await save.come(good(studSaved));
    await isSent(3);
    await isRead();
    await older.come(gone());
    await passes();
    expect(client.getQueryState(key)).toMatchObject({ status: 'success', data: newest });
    expect(page.result.current.horse.data).toEqual(newest);
  });

  it('is still gone when the next read is stopped, and hers after one good read', async () => {
    const stopped = later();
    const { client, page, isSent, readAgain, startsRead, holdsNothing } = await held(
      () => useSetStudStanding(5),
      [gone, stopped.answer, () => good()]
    );
    await readAgain();
    await startsRead();
    await isSent(3);
    await act(() => client.cancelQueries({ queryKey: key }));
    await waitFor(() => expect(page.result.current.horse.error?.statusCode).toBe(404));
    holdsNothing();
    await readAgain();
    await waitFor(() => expect(page.result.current.horse.data).toEqual(stallion));
    expect(page.result.current.again.data).toEqual(stallion);
    expect(page.result.current.horse.error).toBeNull();
  });
});

/**
 * Reads that overlap: the 404 of a read counts exactly when no read sent after it has been
 * good. Reads are numbered as they are sent, and the page starts with the good read 0.
 * A read refused for an expired sign-in ('expired') is sent again after the renewal, and
 * takes the next number then (Equoria-sf5jw).
 * 'feed' is the late answer to a feeding, 'other player' a sign-in noticed in another tab.
 */
describe('the answers of overlapping reads', () => {
  it.each([
    {
      what: 'a 404 counts when only a feeding made the horse look read',
      steps: ['send', 'send', '2 fails', 'feed', '1 gone'],
      status: 404,
    },
    {
      what: 'an older 404 does not count while a refresh follows a newer good read',
      steps: ['send', 'send', '2 good', 'send', '1 gone'],
      name: 'Read 2',
    },
    {
      what: 'nor once that refresh has failed',
      steps: ['send', 'send', '2 good', 'send', '1 gone', '3 fails'],
      name: 'Read 2',
      status: 500,
    },
    {
      what: 'the 404 of that refresh itself counts',
      steps: ['send', 'send', '2 good', 'send', '1 gone', '3 gone'],
      status: 404,
    },
    {
      what: 'an older good answer after a newer 404 brings nothing back, nor does a feeding',
      steps: ['send', 'send', '2 gone', '1 good', 'feed'],
      status: 404,
    },
    {
      what: 'an older good answer does not outweigh a newer 404 that comes after it',
      steps: ['send', 'send', 'send', '1 good', '3 fails', '2 gone'],
      status: 404,
    },
    {
      what: 'a good answer counts though its read was replaced',
      steps: ['send', 'send', 'send', '2 good', '1 gone', '3 fails'],
      name: 'Read 0',
      status: 500,
    },
    {
      what: 'the newest good read is remembered when an older good one comes after it',
      steps: ['send', 'send', 'send', '3 good', '1 good', '2 gone'],
      name: 'Read 3',
    },
    {
      what: 'a good read sent after the 404 brings him back',
      steps: ['send', 'send', 'send', '1 gone', '3 good'],
      name: 'Read 3',
    },
    {
      what: 'a replaced good read does not bring him back once he is dropped',
      steps: ['send', 'send', 'send', '1 gone', '2 good', '3 fails'],
      status: 500,
    },
    {
      what: 'the 404 of the player before says nothing about the read of the next one',
      steps: ['send', 'other player', '2 fails', '1 gone'],
      status: 500,
    },
    {
      what: 'the good read of the player before does not outweigh the 404 of the next one',
      steps: ['send', 'other player', '1 good', '2 gone'],
      status: 404,
    },
    {
      what: 'the 404 of a read sent again counts after a good read sent before that',
      steps: ['send', 'send', '2 expired', '3 good', '1 expired', '4 gone'],
      status: 404,
    },
    {
      what: 'a good read sent again outweighs the 404 of a read sent between its two sends',
      steps: ['send', 'send', 'send', '1 expired', '4 good', '2 gone', '3 fails'],
      name: 'Read 0',
      status: 500,
    },
    {
      what: 'an older good answer to the read the page waits for does not undo a newer 404',
      steps: ['send', 'send', '2 expired', '1 expired', '4 gone', '3 good'],
      status: 404,
    },
    {
      what: 'an older 404 to the read the page waits for gives way to a newer good answer',
      steps: ['send', 'send', '1 expired', '3 good', '2 gone'],
      name: 'Read 3',
    },
    {
      what: 'a horse bought back is hers at the next good read, whatever comes late',
      steps: ['send', 'send', '2 gone', 'send', '3 good', '1 gone'],
      name: 'Read 3',
    },
    {
      what: 'a horse bought back and sold again is gone, whatever comes late',
      steps: ['send', 'send', '2 gone', 'send', '3 good', 'send', '4 gone', '1 good'],
      status: 404,
    },
    {
      what: 'the 404 of the player before does not hide the horse from the next one',
      steps: ['send', '1 gone', 'other player', '2 good'],
      name: 'Read 2',
    },
    {
      what: 'the good answer of the player before does not show the horse to the next one',
      steps: ['send', '1 good', 'other player', '2 gone'],
      status: 404,
    },
  ])('$what', async ({ steps, name, status }) => {
    const feeding = later();
    server.use(
      http.post('*/api/v1/horses/5/feed', feeding.answer),
      http.post('*/api/v1/auth/refresh-token', () => good({}))
    );
    const reads = steps.map(() => later());
    const { client, page, isSent, startsRead, holdsNothing } = await held(
      () => useFeedHorse(5),
      reads.map((read) => read.answer)
    );
    act(() => void client.setQueryData(key, named('Read 0')));
    act(() => page.result.current.write.mutate(undefined));
    let sent = 1;
    for (const step of steps) {
      const [number, answer] = step.split(' ');
      if (step === 'send') {
        await startsRead();
        await isSent((sent += 1));
      } else if (step === 'other player') {
        // As readProfile (useAuth.ts) does when somebody else has signed in meanwhile.
        await act(async () => void client.resetQueries({ queryKey: key, exact: true }));
        await isSent((sent += 1));
      } else if (step === 'feed') {
        await feeding.come(good(fed));
        await passes();
      } else if (answer === 'expired') {
        await reads[Number(number) - 1].come(expired());
        await isSent((sent += 1));
      } else {
        const answers = { good: () => good(named(`Read ${number}`)), gone, fails };
        await reads[Number(number) - 1].come(answers[answer as keyof typeof answers]());
        await passes();
      }
    }
    if (name) expect(page.result.current.horse.data?.name).toBe(name);
    else holdsNothing();
    expect(page.result.current.horse.error?.statusCode).toBe(status);
  });

  it('a read sent again counts from then, not from when its sign-in was refused', async () => {
    const [first, second, again, renewal] = [later(), later(), later(), later()];
    server.use(http.post('*/api/v1/auth/refresh-token', renewal.answer));
    const { page, isSent, startsRead, holdsNothing } = await held(
      () => useFeedHorse(5),
      [first.answer, second.answer, again.answer]
    );
    await startsRead();
    await isSent(2);
    await first.come(expired());
    await passes();
    await startsRead();
    await isSent(3);
    await renewal.come(good({}));
    await isSent(4);
    await again.come(gone());
    await waitFor(holdsNothing);
    await second.come(good());
    await passes();
    holdsNothing();
    expect(page.result.current.horse.error?.statusCode).toBe(404);
  });

  it.each(['a sign-out', 'a long time away'])(
    'an answer from before %s says nothing about the horse of the reopened page',
    async (away) => {
      const [older, newer, refresh] = [later(), later(), later()];
      const { client, wrapper, page, isSent, isRead, startsRead } = await held(
        () => useFeedHorse(5),
        [older.answer, newer.answer, () => good(named('Read 3')), refresh.answer],
        0
      );
      await startsRead();
      await isSent(2);
      await startsRead();
      await isSent(3);
      await newer.come(fails());
      await isRead();
      page.unmount();
      if (away === 'a sign-out') client.clear();
      await waitFor(() => expect(client.getQueryState(key)).toBeUndefined());

      const reopened = renderHook(() => useHorse(5), { wrapper });
      await waitFor(() => expect(reopened.result.current.data?.name).toBe('Read 3'));
      await act(async () => void client.refetchQueries({ queryKey: key, exact: true }));
      await isSent(5);
      await older.come(gone());
      await passes();
      expect(reopened.result.current.data?.name).toBe('Read 3');
      await refresh.come(fails());
      await isRead();
      expect(reopened.result.current.data?.name).toBe('Read 3');
    }
  );

  it('a good read of another horse, or on another client, does not outweigh a 404', async () => {
    const older = later();
    const { wrapper, isSent, startsRead, holdsNothing } = await held(
      () => useFeedHorse(5),
      [older.answer]
    );
    await startsRead();
    await isSent(2);
    server.use(http.get('*/api/v1/horses/6', () => good({ ...stallion, id: 6 })));
    const other = renderHook(() => useHorse(6), { wrapper });
    await waitFor(() => expect(other.result.current.data?.id).toBe(6));
    const elsewhere = await held(() => useFeedHorse(5), []);
    await older.come(gone());
    await waitFor(holdsNothing);
    expect(other.result.current.data?.id).toBe(6);
    expect(elsewhere.page.result.current.horse.data).toEqual(stallion);
  });
});
