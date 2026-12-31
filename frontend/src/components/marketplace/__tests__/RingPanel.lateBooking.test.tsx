/**
 * A booking whose refusal comes late, beside a purchase of the same stallion (Equoria-aqxv4.7):
 * it says nothing of his sale, and neither refusal takes the other's words away. And the ring
 * that is opened again while its purchase still runs.
 *
 * The real ring over the real catalog query, with the server's answers at the HTTP boundary.
 */
import { useEffect, useRef, useState } from 'react';
import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingWindow } from '../RingWindow';
import { answerSearch, saleHorse } from './saleCatalogHarness';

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

const stallion = saleHorse({
  name: 'Midnight Sovereign',
  sex: 'Stallion',
  stud: { mode: 'public', fee: 500 },
});
const other = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: { price: 3250 } });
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

/** The phone's window over the first horse of the catalog, who stays in it when he leaves the page. */
function Ring() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const [open, setOpen] = useState<number | undefined>(0);
  const horse = data?.horses[open ?? 0];
  const kept = useRef<MarketplaceSearchHorse>(undefined);
  const shown = horse ?? kept.current;
  useEffect(() => {
    kept.current = shown;
  }, [shown]);
  return (
    <>
      <button type="button" onClick={() => setOpen(0)}>
        Open him
      </button>
      <button type="button" onClick={() => setOpen(1)}>
        Open the other
      </button>
      {shown && open !== undefined && (
        <RingWindow
          horse={shown}
          isStarred={false}
          onStar={() => {}}
          onPurchased={() => {}}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

/**
 * Keeps back the query library's word to the page, so what is known can change and the ring is
 * not drawn again yet. As between two answers that come at the same moment.
 */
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

/** What a read says of the horse, or that it cannot be had. */
type Says = MarketplaceSearchHorse | 'a fault';

const buyButton = () => screen.queryByRole('button', { name: /^Buy for/ });
const breedButton = () => screen.queryByRole('button', { name: /^Breed · / });
const settle = () => act(() => delay(60));
const alerts = () => screen.queryAllByRole('alert').map(({ textContent }) => textContent);
const leftStud = 'Midnight Sovereign is no longer standing at stud.';
const offSale = expect.stringMatching(/no longer for sale\./);

const refuse = (status: number, code?: string, data?: object) =>
  HttpResponse.json({ success: false, message: 'server words', code, data }, { status });

async function openRing() {
  answerSearch({ horses: [stallion, other] });
  const ring = {
    page: stallion as Says,
    lookup: stallion as Says,
    buy: () => refuse(400, 'notForSale') as Response,
    booking: undefined as Promise<void> | undefined,
    buying: undefined as Promise<void> | undefined,
    sent: [] as number[],
  };
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
    http.post('*/api/v1/studs/:sireId/bookings', async () => {
      await ring.booking;
      return refuse(404);
    }),
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
      ring.sent.push(((await request.json()) as { price: number }).price);
      await ring.buying;
      return ring.buy();
    }),
    http.get('*/api/v1/marketplace/search', ({ request }) => {
      const isLookup = new URL(request.url).searchParams.has('horseId');
      const says = isLookup ? ring.lookup : ring.page;
      if (says === 'a fault') return HttpResponse.error();
      const horses = isLookup ? [says] : [says, other];
      const pagination = { page: 1, limit: 30, total: horses.length, totalPages: 1 };
      return HttpResponse.json({ success: true, data: { horses, pagination } });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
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
  return {
    ring,
    /** What every read says from now on. */
    now: (says: Says) => {
      ring.page = says;
      ring.lookup = says;
    },
    readPage: async () => {
      await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await settle();
    },
    pressBuy: async () => {
      await userEvent.click(buyButton()!);
      await settle();
    },
    /** Books Wren, and keeps the server's refusal back until it is let go. */
    book: async () => {
      const booking = hold();
      ring.booking = booking.wait;
      await userEvent.click(breedButton()!);
      fireEvent.change(await screen.findByLabelText('Choose one of your mares'), {
        target: { value: '11' },
      });
      await settle();
      return async () => {
        booking.release();
        await settle();
      };
    },
  };
}

describe('a booking that is refused late', () => {
  it('does not bring back a horse whose purchase was refused as sold meanwhile', async () => {
    const { now, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, sale: null });
    await pressBuy();
    expect(buyButton()).not.toBeInTheDocument();

    now('a fault');
    await refuseBooking();
    expect(buyButton()).not.toBeInTheDocument();
    expect(alerts()).toContainEqual(offSale);
  });

  it('does not bring back a sold horse when refused before the ring is drawn again', async () => {
    const { ring, now, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    const buying = hold();
    ring.buying = buying.wait;
    await pressBuy();
    now('a fault');
    const redraw = holdRedraw();
    buying.release();
    await settle();
    await refuseBooking();
    // The ring has not been drawn since the purchase was refused: Buy still stands.
    expect(buyButton()).toBeInTheDocument();

    await redraw();
    expect(buyButton()).not.toBeInTheDocument();
    expect(alerts()).toContainEqual(offSale);
  });

  it('does not bring back a horse that the catalog took off sale meanwhile', async () => {
    const { now, readPage, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, sale: null });
    await readPage();
    expect(buyButton()).not.toBeInTheDocument();

    now('a fault');
    await refuseBooking();
    expect(buyButton()).not.toBeInTheDocument();
  });

  it('keeps the price that the catalog read meanwhile', async () => {
    const { now, readPage, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, sale: { price: 3600 } });
    await readPage();
    now('a fault');
    await refuseBooking();
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
  });

  it('lets a relisted horse be bought once he is read after it', async () => {
    const { now, readPage, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, sale: null });
    await pressBuy();
    now('a fault');
    await refuseBooking();
    expect(buyButton()).not.toBeInTheDocument();

    now(stallion);
    await readPage();
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
  });

  it('says that he left stud and that he is off sale, when both were refused', async () => {
    const { now, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, sale: null });
    await pressBuy();
    now({ ...stallion, sale: null, stud: null });
    await refuseBooking();
    expect(breedButton()).not.toBeInTheDocument();
    expect(buyButton()).not.toBeInTheDocument();
    expect(alerts()).toEqual([offSale, leftStud]);
  });

  it('says that he left stud, though Buy was refused for his color', async () => {
    const { ring, now, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    ring.buy = () => refuse(409, 'colorChanged');
    await pressBuy();
    now({ ...stallion, stud: null });
    await refuseBooking();
    expect(breedButton()).not.toBeInTheDocument();
    expect(buyButton()).toBeInTheDocument();
    expect(alerts()).toContain(leftStud);
    expect(alerts()).toContainEqual(expect.stringMatching(/changed color/));
  });
});

describe('a purchase refused after the booking', () => {
  it.each<[string, () => Response, MarketplaceSearchHorse['sale']]>([
    ['off sale', () => refuse(400, 'notForSale'), null],
    [
      'at another price',
      () => refuse(409, 'priceChanged', { currentPrice: 3600 }),
      { price: 3600 },
    ],
  ])('leaves the words that he left stud: %s', async (_, answer, sale) => {
    const { ring, now, pressBuy, book } = await openRing();
    const refuseBooking = await book();
    now({ ...stallion, stud: null });
    await refuseBooking();
    expect(alerts()).toEqual([leftStud]);

    ring.buy = answer;
    now({ ...stallion, sale, stud: null });
    await pressBuy();
    expect(ring.sent).toEqual([3250]);
    if (sale) expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
    else expect(buyButton()).not.toBeInTheDocument();
    expect(alerts()).toContain(leftStud);
  });
});

describe('the ring opened again while the horse is being bought', () => {
  const shutRing = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  };
  const reopen = (name: string) => userEvent.click(screen.getByRole('button', { name }));

  it('looks busy until the answer comes, and sends nothing more', async () => {
    const { ring, pressBuy } = await openRing();
    const buying = hold();
    ring.buying = buying.wait;
    ring.buy = () => refuse(409);
    await pressBuy();
    await shutRing();
    await reopen('Open him');
    expect(buyButton()).toHaveAttribute('aria-busy', 'true');
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');
    await pressBuy();
    expect(ring.sent).toEqual([3250]);

    buying.release();
    await settle();
    expect(buyButton()).not.toHaveAttribute('aria-busy');
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
  });

  it('does not look busy for another horse', async () => {
    const { ring, pressBuy } = await openRing();
    ring.buying = hold().wait;
    await pressBuy();
    await shutRing();
    await reopen('Open the other');
    expect(screen.getByRole('heading', { name: other.name })).toBeInTheDocument();
    expect(buyButton()).not.toHaveAttribute('aria-busy');
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
  });
});
