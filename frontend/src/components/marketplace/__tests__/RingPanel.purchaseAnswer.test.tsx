/**
 * What became of a purchase is told once, in every order of press, read, answer and leaving
 * (Equoria-aqxv4.7). A read can take Buy away while the purchase still runs, also because the
 * horse is the player's by then: the answer must come all the same.
 *
 * The real ring and the page's own useLeftPurchase over the real catalog query, with the
 * server's answers at the HTTP boundary. Tellings are counted over the whole page.
 */
import { StrictMode, useState } from 'react';
import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useLeftPurchase } from '@/hooks/api/useLeftPurchase';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
/** What still waits when a test ends. */
const held: (() => void)[] = [];
afterEach(() => {
  held.splice(0).forEach((end) => end());
  clients.splice(0).forEach((client) => client.clear());
});

const beauty = saleHorse({ name: 'Elegant Beauty' });
const lullaby = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: null });

/** The catalog, whose chosen horse stays in the ring when it leaves the page of the book. */
function Catalog() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const [chosenId, setChosenId] = useState(beauty.id);
  const [bought, setBought] = useState<string[]>([]);
  /** As when the column of a wide page becomes the window of a phone. */
  const [drawing, setDrawing] = useState(0);
  const onPurchased = (name: string) => setBought((before) => [...before, name]);
  const trouble = useLeftPurchase(chosenId, onPurchased);
  const horse = data?.horses.find(({ id }) => id === chosenId);
  const [kept, setKept] = useState<MarketplaceSearchHorse>();
  if (horse && horse !== kept) setKept(horse);
  const shown = horse ?? (kept?.id === chosenId ? kept : undefined);
  return (
    <>
      {[beauty, lullaby].map(({ id, name }) => (
        <button key={id} type="button" onClick={() => setChosenId(id)}>
          Choose {name}
        </button>
      ))}
      <button type="button" onClick={() => setDrawing(drawing + 1)}>
        Draw the ring anew
      </button>
      {shown && (
        <RingPanel
          key={drawing}
          horse={shown}
          isStarred={false}
          onStar={() => {}}
          onPurchased={onPurchased}
        />
      )}
      {trouble && <p data-testid="told">{trouble}</p>}
      {bought.map((name, at) => (
        <p key={at} data-testid="told">
          Bought {name}
        </p>
      ))}
    </>
  );
}

/** A purchase waits for the test; every read, also the ring's own of one horse, must end. */
const isReading = (client: QueryClient) =>
  client.isFetching() > 0 ||
  client.isMutating({ predicate: ({ state }) => typeof state.variables === 'number' }) > 0;

/**
 * Until `isDone`, and nothing is read any more. What an answer changes is drawn, and can start
 * another read, a tick or two later: so it must be quiet for two ticks on end.
 */
async function settle(isDone = () => true) {
  for (let quiet = 0; quiet < 2; ) {
    await act(() => delay(1));
    quiet = isDone() && !clients.some(isReading) ? quiet + 1 : 0;
  }
}
const refuse = (status: number, code: string, data?: object) => () =>
  HttpResponse.json({ success: false, message: 'server words', code, data }, { status });
const lost = () => HttpResponse.error();
const yes = () =>
  HttpResponse.json({
    success: true,
    data: { horseName: beauty.name, salePrice: 3250, newBalance: 6750 },
  });

const buyButton = () => screen.queryByRole('button', { name: /^Buy for/ });
/** Everything the page says of the purchase, in the ring and outside it. */
const told = () =>
  [...screen.queryAllByTestId('told'), ...screen.queryAllByRole('alert')].map(
    ({ textContent }) => textContent
  );

async function openCatalog(isStrict = false) {
  answerSearch({ horses: [beauty, lullaby] });
  const state = { says: beauty, answer: yes as () => Response, sent: 0, lookups: 0 };
  server.use(
    http.get('*/api/v1/marketplace/search', ({ request }) => {
      const isLookup = new URL(request.url).searchParams.has('horseId');
      if (isLookup) state.lookups += 1;
      const horses = isLookup ? [state.says] : [state.says, lullaby];
      const pagination = { page: 1, limit: 30, total: horses.length, totalPages: 1 };
      return HttpResponse.json({ success: true, data: { horses, pagination } });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = (
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          <Catalog />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const open = () => render(isStrict ? <StrictMode>{page}</StrictMode> : page);
  const { unmount } = open();
  await screen.findByRole('heading', { name: beauty.name });
  return {
    state,
    client,
    unmount,
    open,
    choose: async (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Choose ${name}` }));
      await settle();
    },
    /** The catalog is read again and says this of her. */
    read: async (now: Partial<MarketplaceSearchHorse>) => {
      state.says = { ...beauty, ...now };
      await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await settle();
    },
    /** Presses Buy. The answer comes when the returned function is called. */
    buy: async () => {
      let release = () => {};
      const answered = new Promise<void>((resolve) => {
        release = resolve;
      });
      held.push(release);
      server.use(
        http.post('*/api/v1/marketplace/buy/:horseId', async () => {
          state.sent += 1;
          await answered;
          return state.answer();
        })
      );
      const before = state.sent;
      fireEvent.click(buyButton()!);
      // Kept, because a sign-out takes it out of the cache while it still runs.
      const purchase = client.getMutationCache().getAll().at(-1)!;
      await settle(() => state.sent > before);
      return async () => {
        release();
        await settle(() => purchase.state.status !== 'pending');
      };
    },
  };
}

/** Keeps the query library's word to the page back, so a read and an answer are drawn at once. */
function holdRedraw() {
  const waiting: (() => void)[] = [];
  notifyManager.setScheduler((callback) => waiting.push(callback));
  const restore = () => notifyManager.setScheduler(defaultScheduler);
  held.push(restore);
  return async () => {
    restore();
    act(() => waiting.splice(0).forEach((callback) => callback()));
    await settle();
  };
}

type Says = Partial<MarketplaceSearchHorse>;
const offSale: Says = { sale: null };
const own: Says = { sale: null, isOwnHorse: true };
const at3600: Says = { sale: { price: 3600 } };

/** Where the player is when the answer comes. */
const places: [string, string[]][] = [
  ['still at her', []],
  ['at another horse', [lullaby.name]],
  ['back at her', [lullaby.name, beauty.name]],
];
/** What the catalog said of her while the purchase ran. */
const reads: [string, Says[]][] = [
  ['nothing read', []],
  ['read as sold to the player', [own]],
  ['read as off sale', [offSale]],
  ['read as off sale and on again', [offSale, {}]],
];
/** The answer, its words, and what is true of her after it, if that is new. */
const answers: [string, () => Response, RegExp, Says?][] = [
  ['yes', yes, /^Bought Elegant Beauty$/, own],
  ['sold', refuse(400, 'notForSale'), /no longer for sale/, offSale],
  ['theirs already', refuse(409, 'alreadyYours'), /already yours/, own],
  [
    'another price',
    refuse(409, 'priceChanged', { currentPrice: 3600 }),
    /The price changed\./,
    at3600,
  ],
  ['another color', refuse(409, 'colorChanged'), /changed color|no longer for sale|already yours/],
  ['lost', lost, /./],
];
const everyOrder = places.flatMap(([place, path]) =>
  reads.flatMap(([read, says]) =>
    answers.map(
      ([answer, reply, words, after]) =>
        [`${place}, ${read}, ${answer}`, { path, says, reply, words, after }] as const
    )
  )
);

describe('the answer to a purchase is told once', () => {
  it.each(everyOrder)('%s', async (_, { path, says, reply, words, after }) => {
    const { state, choose, read, buy } = await openCatalog();
    state.answer = reply;
    const answer = await buy();
    for (const name of path) await choose(name);
    for (const now of says) await read(now);
    expect(told()).toEqual([]);

    if (after) state.says = { ...beauty, ...after };
    await answer();
    expect(told()).toEqual([expect.stringMatching(words)]);
    expect(state.sent).toBe(1);
  });

  it.each<[string, Says, () => Response, RegExp]>([
    ['sold to the player, and yes', own, yes, /^Bought Elegant Beauty$/],
    ['off sale, and lost', offSale, lost, /^No answer came about Elegant Beauty/],
  ])('read and answered before the ring is drawn: %s', async (_, says, reply, words) => {
    const { state, read, buy } = await openCatalog();
    state.answer = reply;
    const answer = await buy();
    const redraw = holdRedraw();
    await read(says);
    expect(buyButton()).toBeInTheDocument();
    await answer();
    await redraw();
    expect(buyButton()).not.toBeInTheDocument();
    expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it('also when React runs every effect twice', async () => {
    const { read, buy } = await openCatalog(true);
    const answer = await buy();
    await read(own);
    await answer();
    expect(told()).toEqual(['Bought Elegant Beauty']);
  });

  it('names her when Buy is gone and no answer came', async () => {
    const { state, read, buy } = await openCatalog();
    state.answer = lost;
    const answer = await buy();
    await read(offSale);
    await answer();
    expect(told()).toEqual([
      'No answer came about Elegant Beauty. If the purchase went through, the horse is in your stable.',
    ]);
    expect(buyButton()).not.toBeInTheDocument();
  });

  it.each<[string, () => Response]>([
    ['yes', yes],
    ['sold', refuse(400, 'notForSale')],
    ['lost', lost],
  ])('never to the next player after a sign-out: %s', async (_, reply) => {
    const { state, client, unmount, open, buy } = await openCatalog();
    state.answer = reply;
    const answer = await buy();
    unmount();
    client.clear();
    open();
    await screen.findByRole('heading', { name: beauty.name });
    await answer();
    expect(screen.queryAllByTestId('told')).toEqual([]);
  });
});

describe('words of a purchase that were told', () => {
  it('do not stay when she then goes off sale', async () => {
    const { state, read, buy } = await openCatalog();
    state.answer = refuse(409, 'priceChanged', { currentPrice: 3600 });
    const answer = await buy();
    state.says = { ...beauty, ...at3600 };
    await answer();
    expect(told()).toEqual([expect.stringMatching(/The price changed/)]);

    await read(offSale);
    expect(told()).toEqual([]);
    expect(screen.getByText('Unlisted')).toBeInTheDocument();
  });

  it('do not come back with her Buy button', async () => {
    const { state, read, buy } = await openCatalog();
    state.answer = refuse(400, 'notForSale');
    const answer = await buy();
    state.says = { ...beauty, ...offSale };
    await answer();
    await read({});
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    expect(told()).toEqual([]);
  });
});

/** She is for sale in the ring again, and her Buy button may be pressed. */
async function relist(
  { choose, read }: Pick<Awaited<ReturnType<typeof openCatalog>>, 'choose' | 'read'>,
  isPriceNew: boolean
) {
  await choose(beauty.name);
  await read({ isOwnHorse: false });
  // A new price must have stood a moment before a press agrees to it.
  if (isPriceNew) await act(() => delay(520));
  expect(buyButton()).toBeInTheDocument();
}

describe('every press in the same ring has its own answer, told once', () => {
  it.each(everyOrder.filter(([, { reply }]) => reply !== yes))(
    'three times: %s',
    async (_, { path, says, reply, words, after }) => {
      const page = await openCatalog();
      const { state, choose, read, buy } = page;
      state.answer = reply;
      for (const sent of [1, 2, 3]) {
        if (sent > 1) await relist(page, after === at3600);
        const answer = await buy();
        expect(state.sent).toBe(sent);
        for (const name of path) await choose(name);
        for (const now of says) await read(now);
        expect(told()).toEqual([]);

        if (after) state.says = { ...beauty, ...after };
        await answer();
        expect(told()).toEqual([expect.stringMatching(words)]);
      }
    }
  );

  const refusals = answers.filter(([, reply]) => reply !== yes);
  const pairs = refusals.flatMap((first) =>
    answers.flatMap((second) =>
      (
        [
          ['told in the ring', 'Buy still there', [], []],
          ['told in the ring', 'Buy gone', [], [offSale]],
          ['told by the page', 'Buy still there', [lullaby.name, beauty.name], []],
          ['told by the page', 'Buy gone', [lullaby.name, beauty.name], [offSale]],
        ] as [string, string, string[], Says[]][]
      ).map(
        ([teller, buyIs, path, says]) =>
          [
            `${first[0]}, ${teller}, then ${second[0]}, ${buyIs}`,
            { first, second, path, says },
          ] as const
      )
    )
  );
  it.each(pairs)('%s', async (_, { first, second, path, says }) => {
    const page = await openCatalog();
    const { state, choose, read, buy } = page;
    const [, firstReply, firstWords, afterFirst] = first;
    state.answer = firstReply;
    const answerFirst = await buy();
    for (const name of path) await choose(name);
    if (afterFirst) state.says = { ...beauty, ...afterFirst };
    await answerFirst();
    expect(told()).toEqual([expect.stringMatching(firstWords)]);

    await relist(page, afterFirst === at3600);
    const [, reply, words, after] = second;
    state.answer = reply;
    const answer = await buy();
    expect(state.sent).toBe(2);
    for (const now of says) await read(now);
    expect(told()).toEqual([]);
    if (after) state.says = { ...beauty, ...after };
    await answer();
    expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it.each([
    ['the news of her first', false],
    ['the answer first', true],
  ])('whichever is drawn first: %s', async (_, isAnswerFirst) => {
    const page = await openCatalog();
    const { state, read, buy } = page;
    state.answer = refuse(400, 'notForSale');
    const first = await buy();
    state.says = { ...beauty, ...offSale };
    await first();
    await relist(page, false);
    const second = await buy();
    await read(offSale);
    expect(told()).toEqual([]);

    const waiting: (() => void)[] = [];
    notifyManager.setScheduler((callback) => waiting.push(callback));
    held.push(() => notifyManager.setScheduler(defaultScheduler));
    await second();
    expect(waiting.length).toBeGreaterThan(1);
    if (isAnswerFirst) waiting.reverse();
    notifyManager.setScheduler(defaultScheduler);
    for (const callback of waiting) {
      act(callback);
      expect(told().length).toBeLessThanOrEqual(1);
      expect(told().join()).not.toContain('was not bought');
    }
    await settle();
    expect(told()).toEqual([expect.stringMatching(/no longer for sale/)]);
  });

  it('reads her again after each refusal, also when it says the same as the last', async () => {
    const { state, buy } = await openCatalog();
    state.answer = refuse(409, 'colorChanged');
    for (const times of [1, 2, 3]) {
      const answer = await buy();
      await answer();
      expect(state.lookups).toBe(times);
    }
  });

  it.each<[string, () => Response, RegExp]>([
    ['yes', yes, /^Bought Elegant Beauty$/],
    ['sold', refuse(400, 'notForSale'), /no longer for sale/],
    ['lost', lost, /^No answer came about Elegant Beauty/],
  ])('also when her ring is drawn anew while it runs: %s', async (_, reply, words) => {
    const { state, buy } = await openCatalog();
    state.answer = reply;
    const answer = await buy();
    fireEvent.click(screen.getByRole('button', { name: 'Draw the ring anew' }));
    await settle();
    await answer();
    expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it('and nothing in the ring tells the next player of a late refusal', async () => {
    const { state, client, unmount, open, buy } = await openCatalog();
    state.answer = refuse(400, 'notForSale');
    const answer = await buy();
    unmount();
    client.clear();
    open();
    await screen.findByRole('heading', { name: beauty.name });
    state.says = { ...beauty, ...offSale };
    await answer();
    expect(told()).toEqual([]);
  });
});
