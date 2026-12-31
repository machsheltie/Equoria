/**
 * The Marketplace window as the player opens it (Equoria-s942n): the real search with its
 * window, real hooks and api client; MSW answers at the HTTP boundary as
 * buyHorseController.mjs does.
 */

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { drawFrames, painted } from '@/test/paint';
import { HorseSearch } from '../HorseSearch';

export const nimbus = {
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
export let stable: typeof nimbus;
let isSold: boolean;
export let sent: { price: number; color: string }[];
/** Set to keep an answer back until it is let go. */
export let holds: Partial<Record<'buy' | 'search', Promise<void>>>;
export let client: QueryClient;
let stopFrames: () => void;

/** Sold to another player, or on sale again. */
export const setSold = (now: boolean) => {
  isSold = now;
};

export const sell = (price: number) => {
  stable = { ...stable, sale: { price } };
};

export function hold(what: 'buy' | 'search') {
  let letGo!: () => void;
  holds[what] = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  return () => {
    delete holds[what];
    letGo();
  };
}

export const refuse = (code: string, more: object = {}) =>
  HttpResponse.json({ success: false, message: 'server words', code, ...more }, { status: 409 });

export const found = (
  horses: (Omit<typeof nimbus, 'sale'> & { sale: { price: number } | null })[]
) =>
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

export const purchased = vi.fn();
export const buyNow = () => screen.getByRole('button', { name: /buy now/i });
/** Long enough for a press that is going to send to have sent, and for reads to be answered. */
export const settle = () => act(() => delay(60));

export async function openNimbus(link = '/marketplace') {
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
export const recolor = () => {
  stable = { ...stable, color: 'Copper Bay', imageUrl: '/copper.webp' };
};
export const showsCopper = async () => {
  await waitFor(() => {
    const picture = within(screen.getByRole('dialog')).getByRole('img', { name: 'Nimbus' });
    expect(picture).toHaveAttribute('src', expect.stringContaining('copper'));
  });
  await painted();
};

export const hasPrice = (price: string) =>
  waitFor(() => {
    expect(buyNow()).toHaveTextContent(price);
    expect(buyNow()).toBeEnabled();
  });
export const showsPrice = async (price: string) => {
  await hasPrice(price);
  await painted();
};

/** A press of its own: down, up and one click. */
export async function press() {
  await userEvent.click(buyNow());
  await settle();
}

export async function readAgain(price: number) {
  sell(price);
  await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
  await settle();
}
