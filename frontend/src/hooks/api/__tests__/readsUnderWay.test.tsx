/**
 * A first read still out when a horse is listed, taken off sale, changed at stud or in Edit
 * listing, or refused a booking (Equoria-pp9ea). It knows him as he was before, so it is dropped
 * and asked again; left to answer, its old words would count as fresh for a minute. A stud Save
 * that changed nothing waits for the read asked since.
 *
 * The real hooks, ring and app query client. MSW at the HTTP boundary only.
 */
import type { ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { RingPanel } from '@/components/marketplace/RingPanel';
import { saleHorse } from '@/components/marketplace/__tests__/saleCatalogHarness';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { useHorse } from '../useHorses';
import {
  useDelistHorse,
  useListHorse,
  useMarketplaceSearch,
  useSaleCatalog,
} from '../useMarketplace';
import { useChangeListing } from '../useSaleListings';
import {
  dropReadsUnderWay,
  useBreedToStallion,
  useReadStanding,
  useSetStudStanding,
} from '../useStuds';
import { useShoeHorse } from '../useFarrier';
import { useBookVetAppointment } from '../useVet';

const clients: QueryClient[] = [];
/** Answers still held when a test ends. */
const held: (() => void)[] = [];
afterEach(() => {
  held.splice(0).forEach((end) => end());
  clients.splice(0).forEach((client) => client.clear());
});

function hold() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  held.push(release);
  return { wait, release };
}

const settle = () => act(() => delay(60));

/** The actions, as the server answers them. */
const listHorse = () => {
  const list = useListHorse();
  return () => list.mutateAsync({ horseId: 5, price: 900 });
};
const takeOffSale = () => {
  const delist = useDelistHorse();
  return () => delist.mutateAsync(5);
};
const takeOffSaleInEditListing = () => {
  const { save } = useChangeListing(5);
  return () => save.mutateAsync({ changes: [{ kind: 'offSale' }] });
};
const changeStud = () => {
  const standing = useSetStudStanding(5);
  return () => standing.mutateAsync({ fee: 600 });
};
const book = () => {
  const breed = useBreedToStallion();
  return () =>
    breed({
      kind: 'public',
      sireId: 5,
      damId: 11,
      fee: 500,
      mareName: 'Wren',
      doneLine: 'Wren is in foal.',
    }).answer;
};

const saved = () =>
  HttpResponse.json({ success: true, data: { studStatus: 'At Public Stud', studFee: 600 } });
const refused = () =>
  HttpResponse.json({ success: false, message: 'server words' }, { status: 409 });
const noAnswer = () => HttpResponse.error();

type Action = [string, () => () => Promise<unknown>, () => Response];
const actions: Action[] = [
  ['a horse put up for sale', listHorse, saved],
  ['a horse taken off sale', takeOffSale, saved],
  ['a horse taken off sale in Edit listing', takeOffSaleInEditListing, saved],
  ['a changed stud listing', changeStud, saved],
  ['a stud change whose answer is lost', changeStud, noAnswer],
  ['a refused booking', book, refused],
];

/**
 * The horse is 'before' until the action is answered and 'after' from then on; each read says
 * what he was when it arrived. Reads of him as he was are answered when the test says so.
 */
function serve(answer: () => Response, isNotHers = false) {
  const reads = hold();
  const write = hold();
  const heard = { horse: 0, search: 0, writes: 0 };
  let name = 'before';
  const answerWrite = async () => {
    heard.writes += 1;
    await write.wait;
    name = 'after';
    return answer();
  };
  server.use(
    http.get('*/api/v1/horses/5', async () => {
      heard.horse += 1;
      if (isNotHers) return HttpResponse.json({ success: false }, { status: 404 });
      const says = name;
      if (says === 'before') await reads.wait;
      return HttpResponse.json({ success: true, data: { id: 5, name: says } });
    }),
    http.get('*/api/v1/marketplace/search', async () => {
      heard.search += 1;
      const says = name;
      if (says === 'before') await reads.wait;
      const horses = [saleHorse({ id: 5, name: says })];
      const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };
      return HttpResponse.json({ success: true, data: { horses, pagination } });
    }),
    http.post('*/api/v1/marketplace/list', answerWrite),
    http.delete('*/api/v1/marketplace/list/5', answerWrite),
    http.post('*/api/v1/horses/5/stud-listing', answerWrite),
    http.post('*/api/v1/studs/5/bookings', answerWrite)
  );
  return { heard, reads, write };
}

function app() {
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  clients.push(client);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

const readHim = () => ({
  horse: useHorse(5),
  search: useMarketplaceSearch({ forSale: true, atStud: true }),
});

describe.each(actions)('%s', (_what, useAction, answer) => {
  it.each(['was out when it was pressed', 'was asked before its answer came'])(
    'is not undone by a first read that %s',
    async (when) => {
      const { heard, reads, write } = serve(answer);
      const { client, wrapper } = app();
      const action = renderHook(useAction, { wrapper });
      let sent: Promise<unknown> = Promise.resolve();
      const press = async () => {
        await act(async () => {
          // Refused and lost answers reject; what is read afterwards is what is checked.
          sent = action.result.current().catch(() => undefined);
        });
        await waitFor(() => expect(heard.writes).toBe(1));
      };

      if (when === 'was asked before its answer came') await press();
      const page = renderHook(readHim, { wrapper });
      await waitFor(() => expect([heard.horse, heard.search]).toEqual([1, 1]));
      if (when === 'was out when it was pressed') await press();

      await act(async () => {
        write.release();
        await sent;
      });
      await settle();
      reads.release();
      await waitFor(() => expect(client.isFetching()).toBe(0));
      await settle();

      expect(page.result.current.horse.data?.name).toBe('after');
      expect(page.result.current.search.data?.horses[0].name).toBe('after');
      expect(heard.writes).toBe(1);
    }
  );
});

describe('a stud Save that changed nothing', () => {
  it('states only an answer asked after the sale actions that finished while it was read', async () => {
    let fee = 500;
    let asked = 0;
    const read = hold();
    let isHeld = false;
    server.use(
      http.get('*/api/v1/horses/5', async () => {
        asked += 1;
        const says = fee;
        if (isHeld) await read.wait;
        return HttpResponse.json({ success: true, data: { id: 5, studFee: says } });
      }),
      http.post('*/api/v1/marketplace/list', saved),
      http.delete('*/api/v1/marketplace/list/5', saved)
    );
    const { wrapper } = app();
    const page = renderHook(
      () => ({
        horse: useHorse(5),
        standing: useReadStanding(5),
        delist: useDelistHorse(),
        list: useListHorse(),
      }),
      { wrapper }
    );
    await waitFor(() => expect(page.result.current.horse.data).toBeDefined());

    // Another tab changed the fee, and the player presses Save with nothing changed.
    fee = 900;
    isHeld = true;
    act(() => page.result.current.standing.mutate());
    await waitFor(() => expect(asked).toBe(2));
    await act(() => page.result.current.delist.mutateAsync(5));
    await settle();
    expect(page.result.current.standing.data).toBeUndefined();
    await act(() => page.result.current.list.mutateAsync({ horseId: 5, price: 900 }));
    await settle();
    expect(page.result.current.standing.data).toBeUndefined();

    read.release();
    await waitFor(() => expect(page.result.current.standing.data).toMatchObject({ studFee: 900 }));
    // The page's read, the Save's, and one after each action: the Save asks for none of its own.
    expect(asked).toBe(4);
  });
});

describe('a stud Save that changed nothing, while care at the farrier and the vet is answered', () => {
  it.each(['answers', 'fails'])(
    'waits for the read asked since, and ends as it does when it %s',
    async (ending) => {
      let fee = 500;
      let asked = 0;
      const read = hold();
      let isHeld = false;
      const done = () => HttpResponse.json({ success: true, data: {} });
      server.use(
        http.get('*/api/v1/horses/5', async () => {
          asked += 1;
          const says = fee;
          if (isHeld) {
            await read.wait;
            if (ending === 'fails') return HttpResponse.error();
          }
          return HttpResponse.json({ success: true, data: { id: 5, studFee: says } });
        }),
        http.post('*/api/v1/farrier/shoe-horse', done),
        http.post('*/api/v1/vet/book-appointment', done)
      );
      const { wrapper } = app();
      const page = renderHook(
        () => ({
          horse: useHorse(5),
          standing: useReadStanding(5),
          shoe: useShoeHorse(),
          vet: useBookVetAppointment(),
        }),
        { wrapper }
      );
      await waitFor(() => expect(page.result.current.horse.data).toBeDefined());

      // Another tab changed the fee, and the player presses Save with nothing changed.
      fee = 900;
      isHeld = true;
      act(() => page.result.current.standing.mutate());
      await waitFor(() => expect(asked).toBe(2));
      // Each of these replaces the read that is out, without dropping it for a sale action.
      await act(() => page.result.current.shoe.mutateAsync({ horseId: 5, serviceId: 'shoe' }));
      await waitFor(() => expect(asked).toBe(3));
      await act(() =>
        page.result.current.vet.mutateAsync({ horseId: 5, serviceId: 'check', price: 100 })
      );
      await waitFor(() => expect(asked).toBe(4));
      await settle();
      expect(page.result.current.standing.status).toBe('pending');

      read.release();
      await waitFor(() => expect(page.result.current.standing.status).not.toBe('pending'));
      if (ending === 'fails') {
        expect(page.result.current.standing.status).toBe('error');
      } else {
        expect(page.result.current.standing.data).toMatchObject({ studFee: 900 });
      }
      await settle();
      expect(asked).toBe(4);
    }
  );
});

describe('dropReadsUnderWay', () => {
  it('leaves to answer a read of a horse that last said he is not the player’s', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const read = (queryFn: () => Promise<string>) =>
      client.fetchQuery({ queryKey: ['horses', 5, 'visit'], queryFn, staleTime: 0 });
    // It holds what it said before the 404, so it still says 404 while it is read again.
    await read(async () => 'before');
    await read(() => Promise.reject({ statusCode: 404 })).catch(() => undefined);
    const again = hold();
    const underWay = read(async () => {
      await again.wait;
      return 'after';
    });

    dropReadsUnderWay(client, 5);
    again.release();

    await expect(underWay).resolves.toBe('after');
  });
});

describe("a refused booking of another player's stallion", () => {
  it('does not ask again for the read that said he is not the player’s', async () => {
    const { heard, write } = serve(refused, true);
    const { client, wrapper } = app();
    const page = renderHook(() => ({ horse: useHorse(5), book: book() }), { wrapper });
    await waitFor(() => expect(page.result.current.horse.isError).toBe(true));
    write.release();
    await act(() => page.result.current.book().catch(() => undefined));
    await settle();

    expect(client.getQueryState(['horses', 5])?.status).toBe('error');
    expect(heard).toMatchObject({ horse: 1, writes: 1 });
  });
});

const stallion = saleHorse({
  name: 'Midnight Sovereign',
  sex: 'Stallion',
  stud: { mode: 'public', fee: 500 },
});
const mare = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 5, name: 'American Saddlebred' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

function Ring() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const horse = data?.horses[0];
  return horse ? (
    <RingPanel horse={horse} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
  ) : null;
}

const breedButton = () => screen.getByRole('button', { name: /^Breed · / });

describe('a booking that is refused in the ring', () => {
  it('asks again, after the refusal is noted, for a first search still out', async () => {
    const reads = hold();
    let fee = 500;
    let bookings = 0;
    let searches = 0;
    server.use(
      http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
      http.post('*/api/v1/studs/:sireId/bookings', () => {
        bookings += 1;
        fee = 900;
        return refused();
      }),
      http.get('*/api/v1/marketplace/search', async ({ request }) => {
        const asked = new URL(request.url).searchParams;
        // The ring's own lookup and the page under it fail after the refusal, so only the
        // other search can tell the new fee.
        const isOther = !asked.has('horseId') && !asked.has('limit');
        const says = fee;
        if (isOther) searches += 1;
        else if (says !== 500) return HttpResponse.error();
        if (isOther && says === 500) await reads.wait;
        const horses = [{ ...stallion, stud: { mode: 'public', fee: says } }];
        const pagination = { page: 1, limit: 30, total: 1, totalPages: 1 };
        return HttpResponse.json({ success: true, data: { horses, pagination } });
      })
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider userOverrides={{ money: 10_000 }}>
          <MemoryRouter>
            <Ring />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    await screen.findByRole('heading', { name: stallion.name });
    expect(breedButton()).toHaveTextContent('500 EQ');
    renderHook(() => useMarketplaceSearch({ forSale: true, atStud: true }), { wrapper });
    await waitFor(() => expect(searches).toBe(1));

    await userEvent.click(breedButton());
    fireEvent.change(await screen.findByLabelText('Choose one of your mares'), {
      target: { value: '11' },
    });
    await waitFor(() => expect(bookings).toBe(1));
    await settle();
    reads.release();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await settle();

    expect(breedButton()).toHaveTextContent('900 EQ');
    expect(bookings).toBe(1);
  });
});
