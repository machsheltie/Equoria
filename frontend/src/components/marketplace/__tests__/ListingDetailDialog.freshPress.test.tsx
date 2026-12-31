/**
 * The Buy button of the Marketplace window takes no press that was meant for another price or
 * color (Equoria-s942n), and a horse refused at a higher price can be bought again once a lower
 * one is read (Equoria-gt5pt). One press pays, with no confirm page.
 *
 * The real search with its window, real hooks and api client; MSW answers at the HTTP boundary
 * as buyHorseController.mjs does.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { HorseSearch } from '../HorseSearch';

const nimbus = {
  id: 21,
  name: 'Nimbus',
  breed: 'Arabian',
  age: 5,
  sex: 'Mare',
  color: 'Golden Bay',
  owner: { username: 'Someone' },
  imageUrl: null,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  sale: { price: 1_000 },
  stud: null,
};

/** The horse as the server has it, and what the page has sent. */
let stable: typeof nimbus;
let sent: { price: number; color: string }[];
/** Set to keep an answer back until it is let go. */
let holds: Partial<Record<'buy' | 'search', Promise<void>>>;
let client: QueryClient;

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

const found = (horses: (typeof nimbus)[]) =>
  HttpResponse.json({
    success: true,
    data: { horses, pagination: { page: 1, limit: 20, totalPages: 1, total: horses.length } },
  });

beforeEach(() => {
  stable = { ...nimbus };
  sent = [];
  holds = {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      await holds.search;
      const wanted = new URL(request.url).searchParams.get('color');
      return found(!wanted || wanted === stable.color ? [stable] : []);
    }),
    http.post('*/api/v1/marketplace/buy/:id', async ({ request }) => {
      const shown = (await request.json()) as { price: number; color: string };
      sent.push(shown);
      await holds.buy;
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
}

const showsPrice = (price: string) =>
  waitFor(() => {
    expect(buyNow()).toHaveTextContent(price);
    expect(buyNow()).toBeEnabled();
  });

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
    stable = { ...stable, color: 'Copper Bay' };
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
    await settle();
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
