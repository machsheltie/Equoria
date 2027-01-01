/**
 * A press that comes as Buy does (Equoria-aqxv4.7): the tap that chose the horse can have
 * brought the button under the finger. The real panel, hooks and API client; only the network
 * is answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { RingWindow } from '../RingWindow';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const beauty = saleHorse({ id: 87, name: 'Elegant Beauty', sale: { price: 400 } });
const other = saleHorse({ id: 88, name: 'Silver Lining', sale: { price: 700 } });

let client: QueryClient;
let sent: string[];
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sent = [];
  answerSearch();
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', ({ params }) => {
      sent.push(String(params.horseId));
      return HttpResponse.json({ success: true, data: { horseName: 'She', newBalance: 1 } });
    })
  );
});
afterEach(() => client.clear());

const page = (horse: typeof beauty, isPhone: boolean) => {
  const ring = {
    horse,
    isStarred: false,
    onStar: () => undefined,
    onPurchased: () => undefined,
  };
  return (
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          {isPhone ? <RingWindow {...ring} onClose={() => undefined} /> : <RingPanel {...ring} />}
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
};
const pressBuy = async (price: number) => {
  await userEvent.click(screen.getByRole('button', { name: `Buy for ${price} EQ` }));
  await act(() => delay(50));
};
const rest = () => act(() => delay(550));

const places: [string, boolean][] = [
  ['beside the book', false],
  ['in the window', true],
];

it.each(places)('buys nothing when the ring has just come, %s, and then buys', async (_, phone) => {
  render(page(beauty, phone));
  await pressBuy(400);
  expect(sent).toEqual([]);
  await rest();
  await pressBuy(400);
  await waitFor(() => expect(sent).toEqual(['87']));
});

it.each(places)('buys nothing when another horse has just come, %s', async (_, phone) => {
  const { rerender } = render(page(beauty, phone));
  await rest();
  rerender(page(other, phone));
  await pressBuy(700);
  expect(sent).toEqual([]);
  await rest();
  await pressBuy(700);
  await waitFor(() => expect(sent).toEqual(['88']));
});

it.each(places)(
  'buys nothing when Buy comes back after a lost answer, off sale and on sale again, %s',
  async (_, phone) => {
    server.use(
      http.post('*/api/v1/marketplace/buy/:horseId', ({ params }) => {
        sent.push(String(params.horseId));
        return HttpResponse.error();
      })
    );
    const { rerender } = render(page(beauty, phone));
    await rest();
    await pressBuy(400);
    await screen.findByRole('alert');
    // The purchase is still untold, so its part stays while the horse is off sale, unseen.
    rerender(page({ ...beauty, sale: null }, phone));
    expect(screen.queryByRole('button', { name: /^Buy for/ })).toBeNull();
    rerender(page(beauty, phone));
    await pressBuy(400);
    expect(sent).toEqual(['87']);
    await rest();
    await pressBuy(400);
    await waitFor(() => expect(sent).toEqual(['87', '87']));
  }
);
