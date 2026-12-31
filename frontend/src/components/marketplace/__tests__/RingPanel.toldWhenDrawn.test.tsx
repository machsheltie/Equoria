/**
 * An answer is told only once its words were drawn, and by one part of the page
 * (Equoria-aqxv4.7). It can come a moment before the player turns to another horse or leaves
 * the page, so that nothing was drawn yet; and two rings can show the same horse.
 *
 * The real ring, horse page and useLeftPurchase, with the server's answers at the HTTP
 * boundary. Tellings are counted over the whole page.
 */
import { Activity, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useLeftPurchase } from '@/hooks/api/useLeftPurchase';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
/** Answers still held when a test ends. */
const held: (() => void)[] = [];
afterEach(() => {
  held.splice(0).forEach((end) => end());
  clients.splice(0).forEach((client) => client.clear());
});

const sovereign = saleHorse({
  name: 'Midnight Sovereign',
  sex: 'Stallion',
  stud: { mode: 'public', fee: 500 },
});
const lullaby = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: null });
const wren = {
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

const leaveCatalog = 'Leave the catalog';
const hisPage = 'His own page';
const comeBack = 'Come back';
const openAgain = 'Open the catalog again';
const hideRing = 'Hide the ring';
const showRing = 'Show the ring';

/** The way between the pages, which stands outside them. */
function Ways() {
  const navigate = useNavigate();
  const ways = {
    [comeBack]: '/',
    [hisPage]: '/horses/100003?tab=stud-sale',
  };
  return Object.entries(ways).map(([name, to]) => (
    <button key={name} type="button" onClick={() => navigate(to)}>
      {name}
    </button>
  ));
}

/** The catalog; its chosen horse stays in the ring when he leaves the page of the book. */
function Catalog({ rings }: { rings: number }) {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const [chosenId, setChosenId] = useState<number | undefined>(sovereign.id);
  const [open, setOpen] = useState(() => Array.from({ length: rings }, (_, at) => at));
  const [isHidden, setHidden] = useState(false);
  const [bought, setBought] = useState<string[]>([]);
  const onPurchased = (name: string) => setBought((before) => [...before, name]);
  const trouble = useLeftPurchase(chosenId, onPurchased);
  const horse = data?.horses.find(({ id }) => id === chosenId);
  const [kept, setKept] = useState<MarketplaceSearchHorse>();
  if (horse && horse !== kept) setKept(horse);
  const shown = horse ?? (kept?.id === chosenId ? kept : undefined);
  return (
    <>
      {[sovereign, lullaby].map(({ id, name }) => (
        <button key={id} type="button" onClick={() => setChosenId(id)}>
          Choose {name}
        </button>
      ))}
      <button type="button" onClick={() => setChosenId(undefined)}>
        Shut
      </button>
      <button type="button" onClick={() => setHidden(!isHidden)}>
        {isHidden ? showRing : hideRing}
      </button>
      {shown &&
        open.map((at) => (
          <div key={at} data-testid={`ring ${at}`}>
            <button type="button" onClick={() => setOpen(open.filter((each) => each !== at))}>
              Close ring {at}
            </button>
            <Activity mode={isHidden ? 'hidden' : 'visible'}>
              <RingPanel
                horse={shown}
                isStarred={false}
                onStar={() => {}}
                onPurchased={onPurchased}
              />
            </Activity>
          </div>
        ))}
      {trouble && <p data-testid="told">{trouble}</p>}
      {bought.map((name, at) => (
        <p key={at} data-testid="told">
          Bought {name}
        </p>
      ))}
    </>
  );
}

/**
 * The catalog goes in the same draw as the press. The router keeps a page until the next one is
 * ready, and draws the answer on it meanwhile.
 */
function Place({ rings }: { rings: number }) {
  const [isAway, setIsAway] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsAway(true)}>
        {leaveCatalog}
      </button>
      <button type="button" onClick={() => setIsAway(false)}>
        {openAgain}
      </button>
      {!isAway && <Catalog rings={rings} />}
    </>
  );
}

const isReading = (client: QueryClient) =>
  client.isFetching() > 0 ||
  client.isMutating({ predicate: ({ state }) => typeof state.variables === 'number' }) > 0;

/** Until nothing is read any more, for two ticks on end. */
async function settle() {
  for (let quiet = 0; quiet < 2; ) {
    await act(() => delay(1));
    quiet = clients.some(isReading) ? 0 : quiet + 1;
  }
}

const refuse = (status: number, code?: string, data?: object) => () =>
  HttpResponse.json({ success: false, message: 'server words', code, data }, { status });
const lost = () => HttpResponse.error();
const bought = () =>
  HttpResponse.json({
    success: true,
    data: { horseName: sovereign.name, salePrice: 3250, newBalance: 6750 },
  });
const inFoal = () => HttpResponse.json({ success: true, data: { pregnancyStarted: true } });

/** Everything the page says of what was pressed, in a ring and outside it. */
const told = () =>
  [
    ...screen.queryAllByTestId('told'),
    ...screen.queryAllByRole('alert'),
    ...screen.queryAllByText(/is in foal to/),
  ].map(({ textContent }) => textContent);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const press = async (name: string) => {
  click(name);
  await settle();
};
const ring = (at: number) => within(screen.getByTestId(`ring ${at}`));

type Says = Partial<MarketplaceSearchHorse>;
const offSale: Says = { sale: null };
const own: Says = { sale: null, isOwnHorse: true };
const offStud: Says = { stud: null };

async function openCatalog(rings = 1) {
  answerSearch({ horses: [sovereign, lullaby] });
  const state = { says: sovereign, sent: 0 };
  server.use(
    http.get('*/api/v1/marketplace/search', ({ request }) => {
      const isLookup = new URL(request.url).searchParams.has('horseId');
      const horses = isLookup ? [state.says] : [state.says, lullaby];
      const pagination = { page: 1, limit: 30, total: horses.length, totalPages: 1 };
      return HttpResponse.json({ success: true, data: { horses, pagination } });
    }),
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
    http.get('*/api/v1/horses/100003', refuse(404)),
    http.get('*/api/v1/horses/100003/visit', () => {
      const { sale, isOwnHorse, color, ...rest } = state.says;
      const terms = { forSale: sale !== null, salePrice: sale?.price ?? null, isOwn: isOwnHorse };
      const more = { colorName: color, displayedHealth: 'Good', dateOfBirth: '2020-01-01' };
      return HttpResponse.json({ success: true, data: { ...rest, ...more, ...terms } });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          <Ways />
          <Routes>
            <Route path="/" element={<Place rings={rings} />} />
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findAllByRole('heading', { name: sovereign.name });
  await settle();

  /** Makes a press whose answer waits, and gives the two ways to let it come. */
  const send = async (
    route: string,
    reply: () => Response,
    after: Says,
    doPress: () => unknown
  ) => {
    let release = () => {};
    const answered = new Promise<void>((resolve) => {
      release = resolve;
    });
    held.push(release);
    const before = state.sent;
    server.use(
      http.post(route, async () => {
        state.sent += 1;
        await answered;
        return reply();
      })
    );
    await doPress();
    const sent = client.getMutationCache().getAll().at(-1)!;
    while (state.sent === before) await settle();
    const untilAnswered = async () => {
      state.says = { ...state.says, ...after };
      release();
      while (sent.state.status === 'pending') await delay(1);
    };
    return {
      answer: async () => {
        await act(untilAnswered);
        await settle();
      },
      /** The answer comes, and this happens before React has drawn anything of it. */
      answerThen: async (next: () => void) => {
        await act(async () => {
          await untilAnswered();
          next();
        });
        await settle();
      },
    };
  };
  return {
    state,
    /** The catalog is read again and says this of him. */
    read: async (now: Says) => {
      state.says = { ...state.says, ...now };
      await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await settle();
    },
    buy: (reply: () => Response, after: Says = {}) =>
      send('*/api/v1/marketplace/buy/:horseId', reply, after, () =>
        fireEvent.click(ring(0).getByRole('button', { name: /^Buy for/ }))
      ),
    book: (reply: () => Response, after: Says = {}) =>
      send('*/api/v1/studs/:sireId/bookings', reply, after, async () => {
        fireEvent.click(ring(0).getByRole('button', { name: /^Breed · / }));
        fireEvent.change(await ring(0).findByLabelText('Choose one of your mares'), {
          target: { value: '11' },
        });
      }),
  };
}

const purchaseAnswers: [string, () => Response, RegExp, Says?][] = [
  ['yes', bought, /^Bought Midnight Sovereign$/, own],
  ['sold', refuse(400, 'notForSale'), /no longer for sale/, offSale],
  ['another price', refuse(409, 'priceChanged', { currentPrice: 3600 }), /The price changed\./],
  ['lost', lost, /^No answer came about Midnight Sovereign\./],
];

describe('a purchase answered just before the player turns away, and not drawn yet', () => {
  it.each(purchaseAnswers)('to another horse: %s', async (_, reply, words, after) => {
    const { buy } = await openCatalog();
    const { answerThen } = await buy(reply, after);
    await answerThen(() => click('Choose Ivory Lullaby'));
    expect(told()).toEqual([expect.stringMatching(words)]);

    await press('Choose Midnight Sovereign');
    expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it.each(purchaseAnswers)('to no horse: %s', async (_, reply, words, after) => {
    const { buy } = await openCatalog();
    const { answerThen } = await buy(reply, after);
    await answerThen(() => click('Shut'));
    expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it.each(purchaseAnswers)('to another page: %s', async (_, reply, words, after) => {
    const { buy } = await openCatalog();
    const { answerThen } = await buy(reply, after);
    await answerThen(() => click(leaveCatalog));
    expect(told()).toEqual([]);

    await press(openAgain);
    expect(told()).toEqual([expect.stringMatching(words)]);
    await press(leaveCatalog);
    await press(openAgain);
    expect(told()).toEqual([]);
  });

  it.each(purchaseAnswers)(
    'to another page, his ring being gone before: %s',
    async (_, reply, words, after) => {
      const { buy } = await openCatalog();
      const { answerThen } = await buy(reply, after);
      await press('Choose Ivory Lullaby');
      await answerThen(() => click(leaveCatalog));
      await press(openAgain);
      expect(told()).toEqual([expect.stringMatching(words)]);
    }
  );

  it('is not told any more once Buy was pressed again', async () => {
    const { state, buy } = await openCatalog();
    const { answerThen } = await buy(lost);
    let again = 0;
    await answerThen(() => {
      state.says = { ...sovereign, ...own };
      server.use(
        http.post('*/api/v1/marketplace/buy/:horseId', () => {
          again += 1;
          return bought();
        })
      );
      fireEvent.click(ring(0).getByRole('button', { name: /^Buy for/ }));
    });
    expect(again).toBe(1);
    expect(told()).toEqual(['Bought Midnight Sovereign']);
    await press('Choose Ivory Lullaby');
    expect(told()).toEqual(['Bought Midnight Sovereign']);
  });
});

describe('a purchase answered while the player is on his own page', () => {
  it('is told there when the words stand where Buy was, and not again in the catalog', async () => {
    const { buy } = await openCatalog();
    const { answer } = await buy(refuse(400, 'notForSale'), offSale);
    await press(hisPage);
    await answer();
    expect(told()).toEqual([expect.stringMatching(/no longer for sale/)]);
    await press(comeBack);
    expect(told()).toEqual([]);
  });

  it('is told in the catalog when his page says nothing of it', async () => {
    const { buy } = await openCatalog();
    const { answer } = await buy(lost);
    await press(hisPage);
    await answer();
    expect(told()).toEqual([]);
    await press(comeBack);
    expect(told()).toEqual([expect.stringMatching(/^No answer came about Midnight Sovereign\./)]);
  });

  it('is not told in the catalog any more once Buy was pressed again on his page', async () => {
    const { state, buy } = await openCatalog();
    const { answer } = await buy(lost);
    await press(hisPage);
    await answer();
    let again = 0;
    server.use(
      http.post('*/api/v1/marketplace/buy/:horseId', () => {
        again += 1;
        state.says = { ...sovereign, ...own };
        return bought();
      })
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Buy Midnight Sovereign/ }));
    await waitFor(() => expect(again).toBe(1));
    await settle();
    await press(comeBack);
    expect(told()).toEqual([]);
  });
});

describe('a purchase whose ring was hidden and shown again', () => {
  it('is told by that ring alone', async () => {
    const { buy } = await openCatalog();
    const { answer } = await buy(refuse(400, 'notForSale'), offSale);
    await press(hideRing);
    await press(showRing);
    await answer();
    expect(told()).toEqual([expect.stringMatching(/no longer for sale/)]);
    expect(ring(0).getByRole('alert')).toBeInTheDocument();
  });
});

describe('two rings of the same horse: a purchase', () => {
  it.each(purchaseAnswers)('is told once: %s', async (_, reply, words, after) => {
    const { buy } = await openCatalog(2);
    const { answer } = await buy(reply, after);
    await answer();
    expect(told()).toHaveLength(1);
    // The ring says a lost answer without his name, beside the button.
    if (reply !== lost) expect(told()).toEqual([expect.stringMatching(words)]);
  });

  it.each(
    purchaseAnswers.flatMap(([name, reply, , after]) => [
      [`the other ring closes: ${name}`, 1, reply, after] as const,
      [`the ring it was pressed in closes: ${name}`, 0, reply, after] as const,
    ])
  )('is told once, though %s', async (_, closed, reply, after) => {
    const { buy } = await openCatalog(2);
    const { answer } = await buy(reply, after);
    await press(`Close ring ${closed}`);
    await answer();
    expect(told()).toHaveLength(1);
  });

  it('keeps its words when the other ring closes', async () => {
    const { buy } = await openCatalog(2);
    const { answer } = await buy(refuse(400, 'notForSale'), offSale);
    await answer();
    expect(told()).toEqual([expect.stringMatching(/no longer for sale/)]);
    await press('Close ring 1');
    expect(told()).toEqual([expect.stringMatching(/no longer for sale/)]);
  });
});

const leftStud = 'Midnight Sovereign is no longer standing at stud.';
const goneOrMare =
  'Midnight Sovereign is no longer standing at stud, or that mare is no longer yours.';
const short = "You don't have enough EQ for this stud fee.";
const isInFoal = 'Wren is in foal to Midnight Sovereign. The foal is due in 7 days.';

describe('two rings of the same stallion: a booking', () => {
  it('refused after a read took him off stud is told once', async () => {
    const { read, book } = await openCatalog(2);
    const { answer } = await book(refuse(404));
    await read(offStud);
    await answer();
    expect(told()).toEqual([leftStud]);
  });

  it('refused before a read takes him off stud is told once', async () => {
    const { book } = await openCatalog(2);
    const { answer } = await book(refuse(404), offStud);
    await answer();
    expect(told()).toEqual([leftStud]);
  });

  it.each([
    ['refused for EQ', refuse(400, 'insufficientFunds'), short],
    ['accepted', inFoal, isInFoal],
  ])('%s is told once', async (_, reply, words) => {
    const { book } = await openCatalog(2);
    const { answer } = await book(reply);
    await answer();
    expect(told()).toEqual([words]);
  });

  it('is told once, though the ring it was pressed in closes while it runs', async () => {
    const { read, book } = await openCatalog(2);
    const { answer } = await book(refuse(404));
    await read(offStud);
    await press('Close ring 0');
    await answer();
    expect(told()).toEqual([leftStud]);
  });

  it('keeps its words when the other ring closes, and they do not move there', async () => {
    const { read, book } = await openCatalog(2);
    const { answer } = await book(refuse(404));
    await read(offStud);
    await answer();
    const teller = [0, 1].find((at) => ring(at).queryByRole('alert'))!;
    await press(`Close ring ${1 - teller}`);
    expect(told()).toEqual([leftStud]);
  });

  it('is not said again by the other ring when the one that told it closes', async () => {
    const { read, book } = await openCatalog(2);
    const { answer } = await book(refuse(404));
    await read(offStud);
    await answer();
    const teller = [0, 1].find((at) => ring(at).queryByRole('alert'))!;
    await press(`Close ring ${teller}`);
    expect(told()).toEqual([]);
  });
});

describe('a booking answered just before the player turns away, and not drawn yet', () => {
  it.each([
    ['refused for EQ', refuse(400, 'insufficientFunds'), short, undefined],
    ['refused as gone', refuse(404), goneOrMare, offStud],
    ['accepted', inFoal, isInFoal, undefined],
  ])('is told on the way back, once: %s', async (_, reply, words, after) => {
    const { book } = await openCatalog();
    const { answerThen } = await book(reply, after);
    await answerThen(() => click('Choose Ivory Lullaby'));
    expect(told()).toEqual([]);

    await press('Choose Midnight Sovereign');
    expect(told()).toEqual([words]);
    await press('Choose Ivory Lullaby');
    await press('Choose Midnight Sovereign');
    expect(told()).toEqual([]);
  });
});
