/**
 * The Buy button of the Marketplace window takes no press that was meant for another price or
 * color (Equoria-s942n), and a horse refused at a higher price can be bought again once a lower
 * one is read (Equoria-gt5pt). One press pays, with no confirm page.
 *
 * The real search with its window, real hooks and api client; MSW answers at the HTTP boundary
 * as buyHorseController.mjs does.
 */

import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { drawFrames, holdFrames, painted } from '@/test/paint';
import { HorseSearch } from '../HorseSearch';
import { ListingDetailDialog } from '../ListingDetailDialog';

const nimbus = {
  id: 21,
  name: 'Nimbus',
  breed: 'Arabian',
  age: 5,
  sex: 'Mare',
  color: 'Golden Bay',
  owner: { username: 'Someone' },
  imageUrl: '/golden.webp',
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  sale: { price: 1_000 },
  stud: null,
};

/** The horse as the server has it, and what the page has sent. */
let stable: typeof nimbus;
let isSold: boolean;
let sent: { price: number; color: string }[];
/** Set to keep an answer back until it is let go. */
let holds: Partial<Record<'buy' | 'search', Promise<void>>>;
let client: QueryClient;
let stopFrames: () => void;

const sell = (price: number) => {
  stable = { ...stable, sale: { price } };
};

function hold(what: 'buy' | 'search') {
  let letGo!: () => void;
  holds[what] = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  return () => {
    delete holds[what];
    letGo();
  };
}

const refuse = (code: string, more: object = {}) =>
  HttpResponse.json({ success: false, message: 'server words', code, ...more }, { status: 409 });

const found = (horses: (Omit<typeof nimbus, 'sale'> & { sale: { price: number } | null })[]) =>
  HttpResponse.json({
    success: true,
    data: { horses, pagination: { page: 1, limit: 20, totalPages: 1, total: horses.length } },
  });

beforeEach(() => {
  stopFrames = drawFrames();
  stable = { ...nimbus };
  isSold = false;
  sent = [];
  holds = {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      await holds.search;
      const wanted = new URL(request.url).searchParams.get('color');
      return found(!isSold && (!wanted || wanted === stable.color) ? [stable] : []);
    }),
    http.post('*/api/v1/marketplace/buy/:id', async ({ request }) => {
      const shown = (await request.json()) as { price: number; color: string };
      sent.push(shown);
      await holds.buy;
      if (isSold) return refuse('notForSale');
      const { price } = stable.sale;
      if (shown.price !== price) return refuse('priceChanged', { data: { currentPrice: price } });
      if (shown.color !== stable.color) return refuse('colorChanged');
      const data = { horseName: stable.name, salePrice: price, newBalance: 0 };
      return HttpResponse.json({ success: true, data });
    })
  );
});

afterEach(() => {
  client.clear();
  vi.useRealTimers();
  stopFrames();
});

const purchased = vi.fn();
const buyNow = () => screen.getByRole('button', { name: /buy now/i });
/** Long enough for a press that is going to send to have sent, and for reads to be answered. */
const settle = () => act(() => delay(60));

async function openNimbus(link = '/marketplace') {
  purchased.mockReset();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[link]}>
        <HorseSearch userBalance={5_000} onPurchased={purchased} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Buy Nimbus' }));
  await waitFor(() => expect(buyNow()).toHaveTextContent('1,000'));
  await painted();
}

/** The horse is another color now, and has the picture of it. */
const recolor = () => {
  stable = { ...stable, color: 'Copper Bay', imageUrl: '/copper.webp' };
};
const showsCopper = async () => {
  await waitFor(() => {
    const picture = within(screen.getByRole('dialog')).getByRole('img', { name: 'Nimbus' });
    expect(picture).toHaveAttribute('src', expect.stringContaining('copper'));
  });
  await painted();
};

const hasPrice = (price: string) =>
  waitFor(() => {
    expect(buyNow()).toHaveTextContent(price);
    expect(buyNow()).toBeEnabled();
  });
const showsPrice = async (price: string) => {
  await hasPrice(price);
  await painted();
};

/** A press of its own: down, up and one click. */
async function press() {
  await userEvent.click(buyNow());
  await settle();
}

async function readAgain(price: number) {
  sell(price);
  await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
  await settle();
}

/** Each way to press: how it begins, and how it ends in a click. */
const ways = [
  [
    'mouse',
    () => fireEvent.pointerDown(buyNow(), { pointerType: 'mouse', button: 0, buttons: 1 }),
    () => {
      fireEvent.pointerUp(buyNow(), { pointerType: 'mouse', button: 0 });
      fireEvent.click(buyNow(), { detail: 1 });
    },
  ],
  [
    'finger',
    () => fireEvent.pointerDown(buyNow(), { pointerType: 'touch', pointerId: 7, button: 0 }),
    () => {
      fireEvent.pointerUp(buyNow(), { pointerType: 'touch', pointerId: 7, button: 0 });
      fireEvent.click(buyNow(), { detail: 1 });
    },
  ],
  [
    'space bar',
    () => fireEvent.keyDown(buyNow(), { key: ' ' }),
    () => {
      if (fireEvent.keyUp(buyNow(), { key: ' ' })) fireEvent.click(buyNow());
    },
  ],
] as const;

describe('Buy in the Marketplace window, after a refusal at a new price', () => {
  it.each([
    ['the second click of a double click', () => fireEvent.click(buyNow(), { detail: 2 })],
    [
      'a held Enter',
      () => {
        if (fireEvent.keyDown(buyNow(), { key: 'Enter', repeat: true })) fireEvent.click(buyNow());
      },
    ],
  ])('%s sends nothing, and a later press buys', async (_what, goOn) => {
    await openNimbus();
    sell(3_000);
    await press();
    await showsPrice('3,000');
    goOn();
    await settle();
    expect(sent).toEqual([{ price: 1_000, color: 'Golden Bay' }]);

    await press();
    expect(sent[1]).toEqual({ price: 3_000, color: 'Golden Bay' });
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it.each(ways)('a %s press begun before it sends nothing', async (_what, begin, end) => {
    await openNimbus();
    sell(3_000);
    const answer = hold('buy');
    fireEvent.click(buyNow());
    await waitFor(() => expect(sent).toHaveLength(1));
    begin();
    answer();
    await showsPrice('3,000');
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 3_000, color: 'Golden Bay' });
  });

  // The browser is busy with the redraw: it stamps the press as it is made, and the page hears
  // of it only once the new price stands (Codex, s942n round 1).
  it.each<[string, () => Event, () => void]>([
    [
      'mouse',
      () => createEvent.pointerDown(buyNow(), { pointerType: 'mouse', button: 0, buttons: 1 }),
      ways[0][2],
    ],
    [
      'finger',
      () => createEvent.pointerDown(buyNow(), { pointerType: 'touch', pointerId: 7, button: 0 }),
      ways[1][2],
    ],
    ['space bar', () => createEvent.keyDown(buyNow(), { key: ' ' }), ways[2][2]],
    [
      'Enter',
      () => createEvent.keyDown(buyNow(), { key: 'Enter' }),
      () => fireEvent.click(buyNow()),
    ],
  ])('a %s press made before it, but heard after, sends nothing', async (_what, make, end) => {
    await openNimbus();
    sell(3_000);
    const answer = hold('buy');
    fireEvent.click(buyNow());
    await waitFor(() => expect(sent).toHaveLength(1));
    const made = make();
    answer();
    await showsPrice('3,000');
    fireEvent(buyNow(), made);
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 3_000, color: 'Golden Bay' });
  });

  // The page has the new price, and the screen still the old one (Codex, s942n round 2).
  it.each(ways)('a %s press made before it is painted sends nothing', async (...way) => {
    const [, begin, end] = way;
    await openNimbus();
    sell(3_000);
    const frames = holdFrames();
    try {
      await press();
      await hasPrice('3,000');
      begin();
    } finally {
      frames.letGo();
    }
    await painted();
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 3_000, color: 'Golden Bay' });
  });

  it('two presses before the window is drawn again send one request', async () => {
    await openNimbus();
    const answer = hold('buy');
    act(() => {
      buyNow().click();
      buyNow().click();
    });
    await settle();
    expect(sent).toHaveLength(1);
    answer();
    await settle();
  });
});

describe('Buy in the Marketplace window, when a read changes it under a press', () => {
  /** Refused for its color; the read that follows is on its way. */
  async function refusedForItsColor() {
    await openNimbus();
    recolor();
    const answer = hold('search');
    await press();
    await showsPrice('1,000');
    expect(sent).toHaveLength(1);
    return answer;
  }

  it.each(ways)('a %s press does not buy at the price the color read brings', async (...way) => {
    const [, begin, end] = way;
    const answer = await refusedForItsColor();
    begin();
    sell(3_000);
    answer();
    await showsPrice('3,000');
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 3_000, color: 'Copper Bay' });
  });

  it.each(ways)('a %s press does not buy a color it was not begun on', async (...way) => {
    const [, begin, end] = way;
    const answer = await refusedForItsColor();
    begin();
    answer();
    // Seen before the press ends: until then the old color still stands, and the press is good.
    await showsCopper();
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 1_000, color: 'Copper Bay' });
  });

  it.each(ways)('a %s press does not buy at a lower price the search brings', async (...way) => {
    const [, begin, end] = way;
    await openNimbus();
    sell(3_000);
    await press();
    await showsPrice('3,000');
    begin();
    await readAgain(2_000);
    await showsPrice('2,000');
    end();
    await settle();
    expect(sent).toHaveLength(1);

    await press();
    expect(sent[1]).toEqual({ price: 2_000, color: 'Golden Bay' });
  });
});

describe('Buy in the Marketplace window, for a horse that was sold to another player', () => {
  it('stays off once that is known, and keeps the words that say why', async () => {
    await openNimbus();
    isSold = true;
    await press();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Buy Nimbus' })).toBeNull());
    expect(screen.getByRole('alert')).toHaveTextContent(/no longer for sale/i);
    expect(buyNow()).toBeDisabled();

    await press();
    expect(sent).toHaveLength(1);
  });

  it('comes back when a later read has the horse for sale again', async () => {
    await openNimbus();
    isSold = true;
    await press();
    expect(buyNow()).toBeDisabled();
    isSold = false;
    await readAgain(1_000);
    await showsPrice('1,000');
    await press();
    expect(sent).toHaveLength(2);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  /**
   * All horses, where a horse off sale keeps its row. Refused at 1,500, and again at 3,000 for a
   * press made before the read after the first refusal was answered: that one has it off sale.
   */
  async function refusedAfterAnOffSaleRead() {
    await openNimbus('/marketplace?forSale=0&atStud=0');
    sell(1_500);
    const answers: (() => void)[] = [];
    server.use(
      http.get(
        '*/api/v1/marketplace/search',
        async () => {
          await new Promise<void>((resolve) => answers.push(resolve));
          return found([{ ...stable, sale: null }]);
        },
        { once: true }
      ),
      // At its new price the horse is on another page of the search.
      http.get('*/api/v1/marketplace/search', () => found([]))
    );
    await press();
    await showsPrice('1,500');
    await waitFor(() => expect(answers).toHaveLength(1));

    sell(3_000);
    const answer = hold('buy');
    await press();
    expect(sent).toHaveLength(2);
    const inTheList = () => screen.queryByRole('button', { name: 'Buy Nimbus', hidden: true });
    expect(inTheList()).not.toBeNull();
    answers[0]();
    await waitFor(() => expect(inTheList()).toBeNull());
    answer();
    await settle();
    await showsPrice('3,000');
  }

  it('comes back when a refusal newer than that read gives its price', async () => {
    await refusedAfterAnOffSaleRead();
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 1_500, 3_000]);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it('stays off when a second refusal, not a read, says so after one that gave a price', async () => {
    await openNimbus();
    sell(2_000);
    const answer = hold('search');
    await press();
    await showsPrice('2,000');
    isSold = true;
    await press();
    expect(sent).toHaveLength(2);
    expect(buyNow()).toBeDisabled();
    answer();
    await settle();
    expect(buyNow()).toBeDisabled();
  });

  it('goes again when a read newer than that refusal has the horse off sale', async () => {
    await refusedAfterAnOffSaleRead();
    server.use(http.get('*/api/v1/marketplace/search', () => found([{ ...stable, sale: null }])));
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    await waitFor(() => expect(buyNow()).toBeDisabled());
    await press();
    expect(sent).toHaveLength(2);
  });
});

describe('The price in the Marketplace window after a refusal at a higher one', () => {
  it('is a lower one read since, so the horse can be bought again', async () => {
    await openNimbus();
    sell(9_000);
    await press();
    expect(buyNow()).toHaveTextContent('9,000');
    expect(buyNow()).toBeDisabled();

    await readAgain(1_000);
    await showsPrice('1,000');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 1_000]);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it('is not one that was asked before the refusal', async () => {
    await openNimbus();
    // Each read answers with the horse as it was when it was asked.
    const answers: (() => void)[] = [];
    server.use(
      http.get('*/api/v1/marketplace/search', async () => {
        const asked = stable;
        await new Promise<void>((resolve) => answers.push(resolve));
        return found([asked]);
      })
    );
    stable = { ...stable, color: 'Copper Bay' };
    await press();
    // The page of the search, and the horse alone for its color.
    await waitFor(() => expect(answers).toHaveLength(2));
    sell(3_000);
    await press();
    await showsPrice('3,000');

    answers.splice(0, 2).forEach((answer) => answer());
    await settle();
    expect(buyNow()).toHaveTextContent('3,000');
    answers.forEach((answer) => answer());
    await settle();
    expect(buyNow()).toHaveTextContent('3,000');
  });

  /**
   * Refused for its color in a search that then holds it no more. Each read after that answers
   * with the horse as it was when it was asked, once it is let go.
   */
  async function colorReadWaits() {
    await openNimbus('/marketplace?color=Golden+Bay');
    recolor();
    sell(9_000);
    const answers: (() => void)[] = [];
    server.use(
      http.get('*/api/v1/marketplace/search', async ({ request }) => {
        const asked = stable;
        if (new URL(request.url).searchParams.has('color')) return found([]);
        await new Promise<void>((resolve) => answers.push(resolve));
        return found([asked]);
      }),
      http.post(
        '*/api/v1/marketplace/buy/:id',
        async ({ request }) => {
          sent.push((await request.json()) as { price: number; color: string });
          return refuse('colorChanged');
        },
        { once: true }
      )
    );
    await press();
    await waitFor(() => expect(answers).toHaveLength(1));
    return answers;
  }

  it('is that of a refusal, not of a color read asked before it', async () => {
    const answers = await colorReadWaits();
    sell(2_000);
    await press();
    await showsPrice('2,000');
    answers[0]();
    await settle();
    await showsPrice('2,000');

    // The color is read again after the next refusal, and then the horse is bought.
    await press();
    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1]();
    await showsCopper();
    await showsPrice('2,000');
    await press();
    expect(sent.at(-1)).toEqual({ price: 2_000, color: 'Copper Bay' });
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it('is that of a refusal, also when such a read is answered while the purchase is', async () => {
    const answers = await colorReadWaits();
    sell(2_000);
    const answer = hold('buy');
    await press();
    expect(sent).toHaveLength(2);
    answers[0]();
    await showsCopper();
    answer();
    await showsPrice('2,000');
  });

  // The read is answered before the refusal, and the window is given it only afterwards.
  it('is that of a refusal, also when the read before it is drawn after it', async () => {
    sell(2_000);
    const stats = { speed: 1, stamina: 1, agility: 1, precision: 1, strength: 1, intelligence: 1 };
    const windowAt = (salePrice: number) => (
      <QueryClientProvider client={client}>
        <ListingDetailDialog
          listing={{ ...nimbus, salePrice, seller: 'Someone', stats }}
          userBalance={5_000}
          onClose={() => {}}
          onPurchased={purchased}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(windowAt(1_000));
    await showsPrice('1,000');
    await press();
    await showsPrice('2,000');
    rerender(windowAt(9_000));
    await showsPrice('2,000');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 2_000]);
  });

  it('is that of a newer read of the search, not of an older color read', async () => {
    const answers = await colorReadWaits();
    sell(2_000);
    server.use(http.get('*/api/v1/marketplace/search', () => found([stable])));
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    answers[0]();
    await showsCopper();
    await showsPrice('2,000');
    await press();
    expect(sent.at(-1)).toEqual({ price: 2_000, color: 'Copper Bay' });
  });

  it('is never raised by the search alone, but by the next refusal, with its words', async () => {
    await openNimbus();
    sell(2_000);
    await press();
    await showsPrice('2,000');
    await readAgain(3_000);
    expect(buyNow()).toHaveTextContent('2,000');
    await readAgain(1_500);
    expect(buyNow()).toHaveTextContent('1,500');
    await readAgain(1_800);
    expect(buyNow()).toHaveTextContent('1,500');

    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 1_500]);
    expect(buyNow()).toHaveTextContent('1,800');
    expect(screen.getByRole('alert')).toHaveTextContent(/price changed/i);
  });

  it('is the one of a second refusal, though a lower one was read before it', async () => {
    await openNimbus();
    sell(2_000);
    await press();
    await readAgain(2_000);
    await showsPrice('2,000');
    sell(3_000);
    // The read after the refusal is slow, so the button is seen before it.
    const answer = hold('search');
    await press();
    await showsPrice('3,000');
    answer();
    await settle();
    await showsPrice('3,000');
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 2_000, 3_000]);
  });

  it('is a lower one read long after the refusal too', async () => {
    // Longer than a query that nobody watches is kept.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openNimbus();
    sell(9_000);
    await press();
    expect(buyNow()).toHaveTextContent('9,000');
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    await readAgain(1_000);
    await showsPrice('1,000');
  });

  it('is the one read with the new color, when the search holds the horse no more', async () => {
    await openNimbus('/marketplace?color=Golden+Bay');
    sell(2_000);
    await press();
    await showsPrice('2,000');
    stable = { ...stable, color: 'Copper Bay' };
    const answer = hold('search');
    await press();
    expect(sent).toHaveLength(2);
    sell(1_000);
    answer();
    await showsPrice('1,000');
    await press();
    expect(sent[2]).toEqual({ price: 1_000, color: 'Copper Bay' });
  });
});
