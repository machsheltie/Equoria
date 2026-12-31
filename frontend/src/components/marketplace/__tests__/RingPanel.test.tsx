/**
 * The horse in the ring (Equoria-aqxv4.6, Q-DESK-1251 A): the real panel, hooks and API
 * client; only the network is answered here, in the server's own shapes.
 */
import { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useStarHorse } from '@/hooks/api/useHorseShortlist';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { RingWindow } from '../RingWindow';
import { answerSearch, asked, lineOf, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

const beauty = saleHorse({ name: 'Elegant Beauty' });

/**
 * The catalog's search holds the horses; the panel shows the first, as the page will. A horse
 * that leaves the rows stays in the ring until another is chosen.
 */
function Ring({ chosen = 0, isPhone = false }: { chosen?: number; isPhone?: boolean }) {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const { onStar, trouble } = useStarHorse();
  const [bought, setBought] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(true);
  const kept = useRef<MarketplaceSearchHorse>(undefined);
  const horse = data?.horses[chosen] ?? kept.current;
  useEffect(() => {
    kept.current = horse;
  }, [horse]);
  const ring = horse && {
    horse,
    isStarred: horse.isShortlisted === true,
    onStar,
    starTrouble: trouble,
    onPurchased: (name: string) => setBought((before) => [...before, name]),
  };
  return (
    <>
      {ring && !isPhone && <RingPanel {...ring} />}
      {ring && isPhone && isOpen && <RingWindow {...ring} onClose={() => setIsOpen(false)} />}
      <output data-testid="bought">{bought.join(', ')}</output>
    </>
  );
}

async function openRing(horses: MarketplaceSearchHorse[], money = 10_000, isPhone = false) {
  const catalog = answerCatalog(horses);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = (chosen: number) => (
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter>
          <Ring chosen={chosen} isPhone={isPhone} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(page(0));
  await screen.findByRole('heading', { name: horses[0].name });
  const choose = (chosen: number) => rerender(page(chosen));
  return { user: userEvent.setup(), catalog, choose };
}

type Refusal = { status: number; body: object };
/** The answers buyHorseController.mjs gives; its own cases hold it to them (buyHorseShownPrice). */
const serverSays = {
  sold: {
    status: 400,
    body: { success: false, message: 'Horse is not for sale', code: 'notForSale' },
  },
  yours: {
    status: 400,
    body: { success: false, message: 'Horse is not for sale', code: 'alreadyYours' },
  },
  tooPoor: {
    status: 400,
    body: { success: false, message: 'Insufficient funds', code: 'insufficientFunds' },
  },
  soldThatMoment: {
    status: 409,
    body: { success: false, message: 'This listing changed before your purchase completed' },
  },
  noSuchHorse: { status: 404, body: { success: false, message: 'Horse not found' } },
  priceIs3600: {
    status: 409,
    body: {
      success: false,
      message: 'The price changed',
      code: 'priceChanged',
      data: { currentPrice: 3600 },
    },
  },
} satisfies Record<string, Refusal>;
/** No answer came at all. */
const lost: Refusal = { status: 0, body: {} };

const refusal = (status: number, code?: string, data?: object): Refusal => ({
  status,
  body: { success: false, message: 'server words', ...(code && { code }), ...(data && { data }) },
});

/** Answers purchases in turn; what was sent is kept. */
function answerBuying(...refusals: Refusal[]) {
  const sent: { horseId: string; body: unknown }[] = [];
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request, params }) => {
      sent.push({ horseId: String(params.horseId), body: await request.json() });
      await delay(30);
      const refused = refusals.shift();
      if (refused === lost) return HttpResponse.error();
      if (refused) return HttpResponse.json(refused.body, { status: refused.status });
      return HttpResponse.json({
        success: true,
        data: {
          horseName: 'Elegant Beauty',
          salePrice: 3250,
          sellerUsername: 'Alder Hollow',
          saleId: 1,
          newBalance: 6750,
        },
      });
    })
  );
  return sent;
}

const buyButton = () => screen.getByRole('button', { name: /^Buy for/ });
const noBuyButton = () =>
  expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();

/** Long enough after new terms were shown that a press is a new one. */
const lookFirst = () => act(() => delay(600));

/** Enter as a browser gives it: the key, and a click unless the key was stopped. */
function pressEnter(button: HTMLElement, repeat = false) {
  if (fireEvent.keyDown(button, { key: 'Enter', repeat })) fireEvent.click(button);
}

/** The catalog holds the horses; `now` says what became of the first, who then leaves the page. */
function answerCatalog(horses: MarketplaceSearchHorse[]) {
  const state: { now?: Partial<MarketplaceSearchHorse> } = {};
  answerSearch((query) => {
    const rows = horses.map((each, at) => (at === 0 ? { ...each, ...state.now } : each));
    const number = query.get('horseId');
    if (number) return { horses: rows.filter(({ id }) => id === Number(number)) };
    return { horses: state.now ? rows.slice(1) : rows };
  });
  return state;
}

describe('the horse in the ring', () => {
  it('says who it is, whose it is and where to read more', async () => {
    await openRing([
      {
        ...beauty,
        revealedTraits: { positive: ['curiousMind'], negative: [] },
        traitLabels: { curiousMind: 'Curious' },
      },
    ]);
    const ring = within(screen.getByRole('region', { name: 'In the ring' }));
    expect(ring.getByRole('img', { name: 'Elegant Beauty' })).toBeInTheDocument();
    expect(ring.getByText('American Saddlebred · 7 years · Mare')).toBeInTheDocument();
    expect(ring.getByText(lineOf('Red Chestnut · #100003'))).toBeInTheDocument();
    expect(ring.getByRole('link', { name: 'Alder Hollow' })).toHaveAttribute(
      'href',
      '/players/Alder%20Hollow'
    );
    expect(ring.getByText('By Mist Flight out of Desert Fire')).toBeInTheDocument();
    expect(ring.getByText('Revealed trait · Curious')).toBeInTheDocument();
    expect(ring.getByRole('link', { name: 'Horse details' })).toHaveAttribute(
      'href',
      '/horses/100003'
    );
  });

  it('writes the number in record lettering, as on every other list of horses', async () => {
    await openRing([beauty]);
    expect(screen.getByText('#100003')).toHaveClass('type-record');
  });

  it('leaves out the lines a store horse has nothing for, and says when it is not listed', async () => {
    await openRing([{ ...beauty, sire: null, dam: null, sale: null }]);
    expect(screen.queryByText(/out of/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Revealed trait/)).not.toBeInTheDocument();
    expect(screen.getByText('Unlisted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
  });

  it('says a portrait is pending when the picture cannot be drawn', async () => {
    await openRing([beauty]);
    fireEvent.error(screen.getByRole('img', { name: 'Elegant Beauty' }));
    expect(screen.getByText('Portrait pending · Red Chestnut')).toBeInTheDocument();
  });

  it("marks the player's own horse, with nothing to buy or star", async () => {
    await openRing([{ ...beauty, isOwnHorse: true }]);
    expect(screen.getByText('Your horse')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buy|shortlist/ })).not.toBeInTheDocument();
  });
});

describe('buying', () => {
  it('buys nothing at 3,250 when the price is 3,600 now, and the button then says 3,600', async () => {
    const sent = answerBuying(refusal(409, 'priceChanged', { currentPrice: 3600 }));
    const { user } = await openRing([beauty]);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    await user.click(buyButton());
    expect(await screen.findByText(/The price changed/)).toBeInTheDocument();
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
    expect(buyButton()).toHaveFocus();
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.getByTestId('bought')).toBeEmptyDOMElement();

    await lookFirst();
    await user.click(buyButton());
    await waitFor(() => expect(screen.getByTestId('bought')).toHaveTextContent('Elegant Beauty'));
    expect(sent.map(({ body }) => body)).toEqual([
      { price: 3250, color: 'Red Chestnut' },
      { price: 3600, color: 'Red Chestnut' },
    ]);
  });

  it('pays once for two presses in one moment, and then the horse is theirs', async () => {
    const sent = answerBuying();
    await openRing([beauty]);
    const button = buyButton();
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    fireEvent.click(button);
    expect(await screen.findByText('Your horse')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(screen.getByTestId('bought')).toHaveTextContent(/^Elegant Beauty$/);
    expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Elegant Beauty' })).toHaveFocus();
  });

  it('pays once when the player looks at another horse and comes back while it is bought', async () => {
    const sent = answerBuying();
    const other = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: { price: 3250 } });
    const { choose } = await openRing([beauty, other]);
    fireEvent.click(buyButton());
    choose(1);
    expect(screen.getByRole('heading', { name: 'Ivory Lullaby' })).toBeInTheDocument();
    choose(0);
    fireEvent.click(buyButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    await delay(80);
    expect(sent).toHaveLength(1);
  });

  it('buys nothing at the new price by a held Enter or the second click of a double click', async () => {
    const sent = answerBuying(serverSays.priceIs3600);
    await openRing([beauty]);
    const button = buyButton();
    button.focus();
    pressEnter(button);
    pressEnter(button, true);
    await waitFor(() => expect(button).toHaveTextContent('Buy for 3,600 EQ'));
    pressEnter(button, true);
    fireEvent.click(button, { detail: 2 });
    // Two quick taps are no better: nobody has read the new price yet.
    pressEnter(button);
    await lookFirst();
    pressEnter(button, true);
    fireEvent.click(button, { detail: 2 });
    await act(() => delay(60));
    expect(sent.map(({ body }) => body)).toEqual([{ price: 3250, color: 'Red Chestnut' }]);

    pressEnter(button);
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toEqual({ price: 3600, color: 'Red Chestnut' });
  });

  // Safari on a Mac can leave the pointerdown out after a list was used; a finger's mousedown
  // comes only when it is lifted.
  it.each([
    ['pointerDown', undefined],
    ['mouseDown', undefined],
    ['pointerDown', 'mouseDown'],
  ] as const)(
    'buys nothing by a press that began before the new price was shown: %s, then %s',
    async (began, late) => {
      const sent = answerBuying(serverSays.priceIs3600);
      await openRing([beauty]);
      const button = buyButton();
      fireEvent.click(button);
      fireEvent[began](button);
      await waitFor(() => expect(button).toHaveTextContent('Buy for 3,600 EQ'));
      await lookFirst();
      if (late) fireEvent[late](button);
      fireEvent.click(button, { detail: 1 });
      await act(() => delay(60));
      expect(sent).toHaveLength(1);
    }
  );

  it('buys nothing by a held press that another key was pressed during', async () => {
    const sent = answerBuying(serverSays.priceIs3600);
    await openRing([beauty]);
    const button = buyButton();
    fireEvent.click(button);
    fireEvent.pointerDown(button);
    await waitFor(() => expect(button).toHaveTextContent('Buy for 3,600 EQ'));
    await lookFirst();
    fireEvent.keyDown(button, { key: 'Shift' });
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    await act(() => delay(60));
    expect(sent).toHaveLength(1);
  });

  it.each([
    ['sold before the press', serverSays.sold],
    ['sold in the same moment', serverSays.soldThatMoment],
    ['gone from the game', serverSays.noSuchHorse],
  ])('takes the button away from a horse %s, says so and reads again', async (_, answer) => {
    const sent = answerBuying(answer);
    const { user, catalog } = await openRing([beauty]);
    catalog.now = { sale: null, owner: { username: 'Clove Creek' } };
    const before = asked.length;
    await user.click(buyButton());
    expect(
      await screen.findByText('This horse is no longer for sale. It was sold or taken off sale.')
    ).toBeInTheDocument();
    noBuyButton();
    expect(screen.queryByText(answer.body.message)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Elegant Beauty' })).toHaveFocus();
    // The page of the book, not only this horse.
    await waitFor(() =>
      expect(asked.slice(before).some((query) => !query.has('horseId'))).toBe(true)
    );
    expect(await screen.findByRole('link', { name: 'Clove Creek' })).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('takes the button away from a sold horse even when the catalog cannot be read', async () => {
    answerBuying(serverSays.sold);
    const { user } = await openRing([beauty]);
    server.use(http.get('*/api/v1/marketplace/search', () => HttpResponse.error()));
    await user.click(buyButton());
    expect(await screen.findByText(/no longer for sale\./)).toBeInTheDocument();
    noBuyButton();
  });

  it('says the horse is theirs when the purchase went through and its answer was lost', async () => {
    answerBuying(lost, serverSays.yours);
    const { user, catalog } = await openRing([beauty]);
    await user.click(buyButton());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    catalog.now = { sale: null, isOwnHorse: true };
    await user.click(buyButton());
    expect(await screen.findByText('Your horse')).toBeInTheDocument();
    expect(
      screen.getByText('This horse is already yours. Nothing more was charged.')
    ).toBeInTheDocument();
    noBuyButton();
    expect(screen.queryByText(/could.t be bought|no longer for sale/)).not.toBeInTheDocument();
  });

  it('says it is the EQ when only the EQ is short', async () => {
    answerBuying(serverSays.tooPoor);
    const { user } = await openRing([beauty]);
    await user.click(buyButton());
    expect(await screen.findByText('You do not have enough EQ to buy this horse.')).toBeVisible();
    expect(buyButton()).toHaveFocus();
  });

  it('keeps the price on a button the player cannot afford, and sends nothing', async () => {
    const sent = answerBuying();
    const { user } = await openRing([beauty], 3249);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(buyButton()).toHaveAccessibleDescription(/not have enough EQ/);
    await user.click(buyButton());
    await delay(50);
    expect(sent).toHaveLength(0);
  });

  it('cannot be pressed when the new price is more than the player has', async () => {
    const sent = answerBuying(serverSays.priceIs3600);
    const { user } = await openRing([beauty], 3500);
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
    await user.click(buyButton());
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(buyButton()).toHaveAccessibleDescription(/not have enough EQ/);
    await lookFirst();
    await user.click(buyButton());
    await act(() => delay(50));
    expect(sent.map(({ body }) => body)).toEqual([{ price: 3250, color: 'Red Chestnut' }]);
  });

  it('shows the color a horse has now when it changed, and buys that one next', async () => {
    const sent = answerBuying(refusal(409, 'colorChanged'));
    const { user } = await openRing([beauty]);
    answerSearch((query) => ({
      horses: [query.get('horseId') ? { ...beauty, color: 'Liver Chestnut' } : beauty],
    }));
    await user.click(buyButton());
    expect(await screen.findByText(lineOf('Liver Chestnut · #100003'))).toBeInTheDocument();
    fireEvent.click(buyButton(), { detail: 2 });
    await lookFirst();
    expect(sent).toHaveLength(1);
    await user.click(buyButton());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toEqual({ price: 3250, color: 'Liver Chestnut' });
  });

  it('says the horse is theirs even when the catalog cannot be read', async () => {
    answerBuying(serverSays.yours);
    const { user } = await openRing([beauty]);
    server.use(http.get('*/api/v1/marketplace/search', () => HttpResponse.error()));
    await user.click(buyButton());
    expect(await screen.findByText('Your horse')).toBeInTheDocument();
    noBuyButton();
  });

  it('buys nothing while a refused horse is still being read again', async () => {
    const sent = answerBuying(serverSays.soldThatMoment);
    const { user } = await openRing([beauty]);
    const reads: (() => void)[] = [];
    const held = () => new Promise<undefined>((resolve) => reads.push(() => resolve(undefined)));
    server.use(http.get('*/api/v1/marketplace/search', held));
    await user.click(buyButton());
    await screen.findByRole('alert');
    // Long after the refusal, and nothing on the button has changed.
    await lookFirst();
    await user.click(buyButton());
    await act(() => delay(60));
    expect(sent).toHaveLength(1);

    reads.forEach((answer) => answer());
    await waitFor(() => expect(buyButton()).not.toHaveAttribute('aria-disabled'));
    await user.click(buyButton());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('buys nothing by a quick press right after a new color was shown', async () => {
    const sent = answerBuying(refusal(409, 'colorChanged'));
    const { user } = await openRing([beauty]);
    answerSearch((query) => ({
      horses: [query.get('horseId') ? { ...beauty, color: 'Liver Chestnut' } : beauty],
    }));
    await user.click(buyButton());
    await screen.findByText(lineOf('Liver Chestnut · #100003'));
    // The button is ready again, so only the new color can stop this press.
    await waitFor(() => expect(buyButton()).not.toHaveAttribute('aria-disabled'));
    pressEnter(buyButton());
    await act(() => delay(60));
    expect(sent.map(({ body }) => body)).toEqual([{ price: 3250, color: 'Red Chestnut' }]);
  });

  // The server looks at the sale before it looks at any of these (buyHorseController.mjs), so
  // each of them says that she is for sale. From ListingDetailDialog.offSale, "comes back ...".
  const forSaleStill: [string, Refusal, string, RegExp][] = [
    ['color', refusal(409, 'colorChanged'), '3,250', /changed color/],
    ['price', serverSays.priceIs3600, '3,600', /price changed/i],
    ['player\u2019s EQ', serverSays.tooPoor, '3,250', /not have enough EQ/],
  ];
  it.each(forSaleStill)(
    'can be bought after a refusal for the %s, though a read asked before had her off sale',
    async (_, { status, body }, price, words) => {
      await openRing([beauty]);
      const client = clients[clients.length - 1];
      let refuse = () => {};
      const refused = new Promise<void>((resolve) => (refuse = resolve));
      const sent: unknown[] = [];
      server.use(
        http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
          sent.push(await request.json());
          if (sent.length === 1) await refused;
          return HttpResponse.json(body, { status });
        })
      );
      // Off sale for a moment, and the page was read just then.
      answerSearch(() => ({ horses: [{ ...beauty, sale: null }] }));
      fireEvent.click(buyButton());
      await waitFor(() => expect(sent).toHaveLength(1));
      await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await waitFor(noBuyButton);
      // For sale again, but no read says so: none of them gets an answer.
      server.use(http.get('*/api/v1/marketplace/search', () => HttpResponse.error()));
      refuse();
      await waitFor(() => expect(buyButton()).toHaveTextContent(`Buy for ${price} EQ`));
      await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.getByRole('alert')).toHaveTextContent(words);
      expect(buyButton()).toHaveTextContent(`Buy for ${price} EQ`);

      // The next press sends what the button and the line above it say, nothing else.
      expect(screen.getByText(lineOf('Red Chestnut · #100003'))).toBeInTheDocument();
      await lookFirst();
      fireEvent.click(buyButton());
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]).toEqual({ price: Number(price.replace(',', '')), color: 'Red Chestnut' });
    }
  );

  it('keeps the price an earlier refusal gave, after a read had her off sale and her color was refused', async () => {
    await openRing([beauty]);
    let answerRead = () => {};
    const read = new Promise<void>((resolve) => (answerRead = resolve));
    let refuse = () => {};
    const refused = new Promise<void>((resolve) => (refuse = resolve));
    const reads: string[] = [];
    // She costs 3,600 now. The read after that, asked before the second press, says "off sale";
    // later she is on no page, and the read of her alone fails.
    answerSearch(async () => {
      reads.push('page');
      if (reads.filter((what) => what === 'page').length > 1) return { horses: [] };
      await read;
      return { horses: [{ ...beauty, sale: null }] };
    });
    server.use(
      http.get('*/api/v1/marketplace/search', ({ request }) =>
        new URL(request.url).searchParams.has('horseId')
          ? HttpResponse.json({}, { status: 500 })
          : undefined
      ),
      http.post('*/api/v1/marketplace/buy/:horseId', async () => {
        reads.push('buy');
        const isFirst = reads.filter((what) => what === 'buy').length === 1;
        if (!isFirst) await refused;
        const { status, body } = isFirst ? serverSays.priceIs3600 : refusal(409, 'colorChanged');
        return HttpResponse.json(body, { status });
      })
    );
    const client = clients[clients.length - 1];
    fireEvent.click(buyButton());
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    await waitFor(() => expect(reads).toEqual(['buy', 'page']));
    await lookFirst();
    fireEvent.click(buyButton());
    await waitFor(() => expect(reads).toEqual(['buy', 'page', 'buy']));
    answerRead();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    noBuyButton();
    refuse();
    await waitFor(() => expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
    expect(screen.getByRole('alert')).toHaveTextContent(/changed color/);
  });

  it('stays away after a refusal that says nothing of the sale, when a read had her off sale', async () => {
    await openRing([beauty]);
    const client = clients[clients.length - 1];
    answerBuying(serverSays.soldThatMoment);
    answerSearch(() => ({ horses: [{ ...beauty, sale: null }] }));
    fireEvent.click(buyButton());
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer for sale/);
    await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
    noBuyButton();
  });

  it('forgets a refusal when another horse comes into the ring', async () => {
    answerBuying(refusal(409, 'priceChanged', { currentPrice: 3600 }));
    const other = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: { price: 3250 } });
    const { user, choose } = await openRing([beauty, other]);
    await user.click(buyButton());
    await screen.findByText(/The price changed/);
    choose(1);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    expect(screen.queryByText(/The price changed/)).not.toBeInTheDocument();
  });
});

describe('a stallion at stud', () => {
  const stallion = saleHorse({
    name: 'Midnight Sovereign',
    sex: 'Stallion',
    sale: null,
    stud: { mode: 'private', fee: 500 },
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

  function answerStud(status = 200) {
    const sent: { path: string; body: unknown }[] = [];
    const answer = async ({ request }: { request: Request }) => {
      sent.push({ path: new URL(request.url).pathname, body: await request.json() });
      await delay(30);
      return HttpResponse.json(
        status === 200 ? { success: true, data: { requestId: 1 } } : { success: false },
        { status }
      );
    };
    server.use(
      http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
      http.post('*/api/v1/studs/:sireId/requests', answer),
      http.post('*/api/v1/studs/:sireId/bookings', answer),
      http.post('*/api/v1/horses/foals', answer)
    );
    return sent;
  }

  it('names the fee on a short button, and choosing the mare asks once', async () => {
    const sent = answerStud();
    const { user } = await openRing([stallion]);
    await user.click(screen.getByRole('button', { name: 'Request · 500 EQ' }));
    const list = await screen.findByLabelText('Choose one of your mares');
    fireEvent.change(list, { target: { value: '11' } });
    fireEvent.change(list, { target: { value: '11' } });
    expect(await screen.findByText('Your request for Wren is with Alder Hollow.')).toBeVisible();
    expect(sent).toEqual([
      { path: '/api/v1/studs/100003/requests', body: { damId: 11, expectedStudFee: 500 } },
    ]);
  });

  it('gives the mare list back with the keyboard after a refusal', async () => {
    answerStud(409);
    const { user } = await openRing([{ ...stallion, stud: { mode: 'public', fee: 500 } }]);
    await user.click(screen.getByRole('button', { name: 'Breed · 500 EQ' }));
    const list = await screen.findByLabelText('Choose one of your mares');
    await user.selectOptions(list, '11');
    // A browser takes the keyboard's place from a disabled list; jsdom does not.
    await waitFor(() => expect(list).toBeDisabled());
    act(() => {
      // By way of a link, because jsdom ignores blur() on a disabled list.
      const link = screen.getByRole('link', { name: 'Horse details' });
      link.focus();
      link.blur();
    });
    expect(document.body).toHaveFocus();
    expect(await screen.findByText(/stud terms or your mare changed/)).toBeInTheDocument();
    expect(list).toBeEnabled();
    expect(list).toHaveFocus();
  });

  it('puts the keyboard on the mare once she is accepted', async () => {
    answerStud();
    const { user } = await openRing([stallion]);
    await user.click(screen.getByRole('button', { name: 'Request · 500 EQ' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Open Wren' })).toHaveFocus());
  });

  /** The fee went from 500 to 600 as the only mare was sent; the ring shows the new one. */
  async function refuseOnlyMare() {
    const sent: unknown[] = [];
    answerStud();
    server.use(
      http.post('*/api/v1/studs/:sireId/bookings', async ({ request }) => {
        sent.push(await request.json());
        return sent.length === 1
          ? HttpResponse.json(
              { success: false, message: 'server words', code: 'studFeeChanged' },
              { status: 409 }
            )
          : HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
      })
    );
    const { user, catalog } = await openRing([{ ...stallion, stud: { mode: 'public', fee: 500 } }]);
    catalog.now = { stud: { mode: 'public', fee: 600 } };
    await user.click(screen.getByRole('button', { name: 'Breed · 500 EQ' }));
    const list = await screen.findByLabelText<HTMLSelectElement>('Choose one of your mares');
    fireEvent.pointerDown(list);
    pickInOpenList(list, '11');
    await screen.findByRole('button', { name: 'Breed · 600 EQ' });
    expect(await screen.findByText(/The stud fee changed/)).toBeInTheDocument();
    await waitFor(() => expect(list).toBeEnabled());
    expect(list).toHaveValue('11');
    return { sent, list };
  }

  /** A browser says nothing when the choice is the one the list already stands on. */
  function pickInOpenList(list: HTMLSelectElement, value: string) {
    if (list.value !== value) fireEvent.change(list, { target: { value } });
  }

  const bothFees = [
    { damId: 11, expectedStudFee: 500 },
    { damId: 11, expectedStudFee: 600 },
  ];

  it.each([
    ['mouse or finger', (list: HTMLElement) => fireEvent.pointerDown(list)],
    ['Space', (list: HTMLElement) => fireEvent.keyDown(list, { key: ' ' })],
    [
      'Alt and Down',
      (list: HTMLElement) => fireEvent.keyDown(list, { key: 'ArrowDown', altKey: true }),
    ],
  ])('sends the only mare again, at the new fee, from the list opened by %s', async (_, open) => {
    const { sent, list } = await refuseOnlyMare();
    open(list);
    // Nobody chooses sooner than this in a list that a key has just opened.
    await act(() => delay(150));
    expect(sent).toHaveLength(1);
    pickInOpenList(list, '11');
    expect(await screen.findByText(/Wren is in foal to Midnight Sovereign/)).toBeInTheDocument();
    expect(sent).toEqual(bothFees);
  });

  it.each(['ArrowDown', 'Enter'])(
    'sends the only mare again from the shut list: %s, then Enter as the words say',
    async (key) => {
      const { sent, list } = await refuseOnlyMare();
      await lookFirst();
      // She is the last in the list, so a browser gives no change for the arrow.
      fireEvent.keyDown(list, { key });
      expect(await screen.findByText('Press Enter to choose Wren.')).toBeInTheDocument();
      fireEvent.keyDown(list, { key: 'Enter', repeat: true });
      await act(() => delay(60));
      expect(sent).toHaveLength(1);
      fireEvent.keyDown(list, { key: 'Enter' });
      await screen.findByText(/Wren is in foal to Midnight Sovereign/);
      expect(sent).toEqual(bothFees);
    }
  );

  it('sends no mare by an Enter pressed as the new fee appears', async () => {
    const { sent, list } = await refuseOnlyMare();
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Enter' });
    await act(() => delay(60));
    expect(sent).toHaveLength(1);
    await lookFirst();
    fireEvent.keyDown(list, { key: 'Enter' });
    await waitFor(() => expect(sent).toEqual(bothFees));
  });

  it('sends nothing when the list is opened after a refusal and left again', async () => {
    const { sent, list } = await refuseOnlyMare();
    fireEvent.pointerDown(list);
    fireEvent.keyDown(list, { key: 'Escape' });
    fireEvent.keyDown(list, { key: 'Enter' });
    await act(() => delay(60));
    expect(sent).toHaveLength(1);
  });

  it('pays no fee that came while the list was open, says so, and pays it when chosen again', async () => {
    const sent = answerStud();
    const { user } = await openRing([stallion]);
    await user.click(screen.getByRole('button', { name: 'Request · 500 EQ' }));
    const list = await screen.findByLabelText<HTMLSelectElement>('Choose one of your mares');
    fireEvent.pointerDown(list);
    // The player's return to the tab, or any other change on the page, reads the catalog again.
    answerSearch({ horses: [{ ...stallion, stud: { mode: 'public', fee: 700 } }] });
    act(() => void clients[0].invalidateQueries({ queryKey: ['marketplace'] }));
    await screen.findByRole('button', { name: 'Breed · 700 EQ' });
    pickInOpenList(list, '11');
    expect(await screen.findByText(/stud terms changed.*Public Stud at 700 EQ/)).toBeVisible();
    await act(() => delay(60));
    expect(sent).toEqual([]);
    fireEvent.pointerDown(list);
    pickInOpenList(list, '11');
    await screen.findByText(/Wren is in foal to Midnight Sovereign/);
    expect(sent).toEqual([
      { path: '/api/v1/studs/100003/bookings', body: { damId: 11, expectedStudFee: 700 } },
    ]);
  });

  /** What studBookingShared.mjs answers for a stallion off stud and for a mare who was sold. */
  const refuseBooking = (message: string) =>
    server.use(
      http.post('*/api/v1/studs/:sireId/bookings', () =>
        HttpResponse.json({ success: false, message, status: 'fail' }, { status: 404 })
      )
    );
  const atStud = { ...stallion, stud: { mode: 'public' as const, fee: 500 } };

  it('takes the button away from a stallion who left stud, and says so', async () => {
    answerStud();
    refuseBooking('Stallion not available at stud');
    const { user, catalog } = await openRing([atStud]);
    catalog.now = { stud: null };
    await user.click(screen.getByRole('button', { name: 'Breed · 500 EQ' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    expect(
      await screen.findByText('Midnight Sovereign is no longer standing at stud.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Breed/ })).not.toBeInTheDocument();
  });

  it('does not say the stallion left stud when it is the mare who is gone', async () => {
    answerStud();
    refuseBooking('Mare not found');
    const { user } = await openRing([atStud]);
    await user.click(screen.getByRole('button', { name: 'Breed · 500 EQ' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    expect(
      await screen.findByText(
        'Midnight Sovereign is no longer standing at stud, or that mare is no longer yours.'
      )
    ).toBeInTheDocument();
    await act(() => delay(60));
    expect(screen.getByRole('button', { name: 'Breed · 500 EQ' })).toBeInTheDocument();
  });

  it("keeps the horse page's words for the player's own stallion, free", async () => {
    const sent = answerStud();
    const { user } = await openRing([{ ...stallion, isOwnHorse: true }]);
    await user.click(screen.getByRole('button', { name: 'Breed to Midnight Sovereign' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    await waitFor(() =>
      expect(sent).toEqual([{ path: '/api/v1/horses/foals', body: { sireId: 100003, damId: 11 } }])
    );
  });
});

describe('the star', () => {
  function answerStars(status = 200) {
    const sent: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const answer = async ({ request, params }: { request: Request; params: object }) => {
      sent.push(`${request.method} ${(params as { horseId: string }).horseId}`);
      await held;
      return HttpResponse.json(
        status === 200
          ? { success: true, data: { horseId: 100003, isShortlisted: request.method === 'PUT' } }
          : { success: false, message: 'server words' },
        { status }
      );
    };
    server.use(
      http.put('*/api/v1/marketplace/shortlist/:horseId', answer),
      http.delete('*/api/v1/marketplace/shortlist/:horseId', answer)
    );
    return { sent, release };
  }

  it('marks at once, sends one request for a double press, and can be taken away again', async () => {
    const { sent, release } = answerStars();
    const { user } = await openRing([beauty]);
    await user.dblClick(screen.getByRole('button', { name: 'Add to shortlist' }));
    expect(await screen.findByRole('button', { name: 'Remove from shortlist' })).toHaveFocus();
    release();
    await waitFor(() => expect(sent).toEqual(['PUT 100003']));
    await delay(50);
    await user.click(screen.getByRole('button', { name: 'Remove from shortlist' }));
    expect(await screen.findByRole('button', { name: 'Add to shortlist' })).toBeInTheDocument();
    await waitFor(() => expect(sent).toEqual(['PUT 100003', 'DELETE 100003']));
  });

  it('is drawn, because the body letters hold no star', async () => {
    await openRing([beauty]);
    const star = screen.getByRole('button', { name: 'Add to shortlist' });
    expect(star.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(star.textContent).not.toMatch(/[★☆]/);
  });

  it('goes back with a message when the server refuses', async () => {
    const { release } = answerStars(404);
    const { user } = await openRing([beauty]);
    await user.click(screen.getByRole('button', { name: 'Add to shortlist' }));
    expect(await screen.findByRole('button', { name: 'Remove from shortlist' })).toBeVisible();
    release();
    expect(await screen.findByRole('button', { name: 'Add to shortlist' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Elegant Beauty was not added to your shortlist. That horse could not be found.'
    );
  });
});

describe('on a phone', () => {
  it('opens as a window, "In the ring", that Close shuts', async () => {
    const { user } = await openRing([beauty], 10_000, true);
    const ring = within(await screen.findByRole('dialog', { name: 'In the ring' }));
    expect(ring.getByRole('heading', { name: 'Elegant Beauty', level: 3 })).toBeInTheDocument();
    expect(ring.getByRole('button', { name: 'Buy for 3,250 EQ' })).toBeInTheDocument();
    await user.click(ring.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
