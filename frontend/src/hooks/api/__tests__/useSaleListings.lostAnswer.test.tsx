/**
 * What Edit listing is told of a change whose answer was lost, or that had been made before
 * (Equoria-aqxv4.6). The real hook and API client; only the network is answered here.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useChangeListing, type ListingChange, type ListingOutcome } from '../useSaleListings';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

async function outcomeOf(change: ListingChange): Promise<ListingOutcome> {
  const client = new QueryClient();
  clients.push(client);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useChangeListing(7), { wrapper });
  return act(async () => (await result.current.save.mutateAsync({ changes: [change] }))[0]);
}

/** The horse as he is read after the lost answer: at stud, Private at 500. */
const answerVisit = (isOwn = true) =>
  server.use(
    http.get('*/api/v1/horses/7/visit', () =>
      HttpResponse.json({
        success: true,
        data: {
          id: 7,
          isOwn,
          forSale: false,
          salePrice: null,
          stud: { mode: 'private', fee: 500 },
        },
      })
    )
  );

describe('a change to a listing', () => {
  it.each([
    ['was made when the listing already has the price asked for', 3000, true],
    ['was not made when the listing has another price', 3100, false],
  ])('%s', async (_, currentPrice, isMade) => {
    server.use(
      http.patch('*/api/v1/marketplace/list/7', () =>
        HttpResponse.json(
          { success: false, message: 'x', code: 'priceChanged', data: { currentPrice } },
          { status: 409 }
        )
      )
    );
    const { error } = await outcomeOf({ kind: 'price', price: 3000, expectedPrice: 3250 });
    expect(error === undefined).toBe(isMade);
  });

  it.each([
    ['is not called made when the fee agrees and the mode does not', 'public' as const, false],
    ['is called made when the fee and the mode agree', 'private' as const, true],
  ])('whose answer was lost %s', async (_, mode, isMade) => {
    server.use(http.post('*/api/v1/horses/7/stud-listing', () => HttpResponse.error()));
    answerVisit();
    const { error, now } = await outcomeOf({ kind: 'stud', fee: 500, mode });
    expect(now?.stud).toEqual({ mode: 'private', fee: 500 });
    expect(error === undefined).toBe(isMade);
  });

  it.each([
    ['is called made when he has the mode, whatever his fee', 'private' as const, true],
    ['is not called made when he has another one', 'public' as const, false],
  ])('of the mode alone whose answer was lost %s', async (_, mode, isMade) => {
    server.use(http.post('*/api/v1/horses/7/stud-listing', () => HttpResponse.error()));
    answerVisit();
    const { error } = await outcomeOf({ kind: 'stud', mode });
    expect(error === undefined).toBe(isMade);
  });

  it.each([
    ['without a mode, which would be Public', undefined, false],
    ['as Private', 'private' as const, true],
  ])('that lists him %s is told from a newer Private listing', async (_, mode, isMade) => {
    server.use(http.post('*/api/v1/horses/7/stud-listing', () => HttpResponse.error()));
    answerVisit();
    const { error } = await outcomeOf({ kind: 'stud', fee: 500, mode, isNew: true });
    expect(error === undefined).toBe(isMade);
  });

  it("whose answer was lost is refused when the horse is another player's by then", async () => {
    server.use(http.post('*/api/v1/horses/7/stud-listing', () => HttpResponse.error()));
    answerVisit(false);
    const { error, now } = await outcomeOf({ kind: 'stud', fee: 500, mode: 'private' });
    expect(error).toMatchObject({ statusCode: 404 });
    expect(now).toBeUndefined();
  });
});
