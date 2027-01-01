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
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    booked: () => refuse(404) as Response,
    bookings: 0,
    buying: undefined as Promise<void> | undefined,
    sent: [] as number[],
    reading: undefined as Promise<void> | undefined,
  };
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
    http.post('*/api/v1/studs/:sireId/bookings', async () => {
      ring.bookings += 1;
      await ring.booking;
      return ring.booked();
    }),
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
      ring.sent.push(((await request.json()) as { price: number }).price);
      await ring.buying;
      return ring.buy();
    }),
    http.get('*/api/v1/marketplace/search', async ({ request }) => {
      const isLookup = new URL(request.url).searchParams.has('horseId');
      const says = isLookup ? ring.lookup : ring.page;
      await ring.reading;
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
    /** Asks the catalog's page again, and does not wait for the answer. */
    askPage: async () => {
      act(() => void client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await settle();
    },
    readPage: async () => {
      await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
      await settle();
    },
    pressBuy: async () => {
      // Buy lets no pointer press it in the half second after it came (useFreshPress).
      await act(() => delay(550));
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

describe('a second booking after a refused one', () => {
  it.each<[string, () => Response, unknown[]]>([
    ['he is gone', () => refuse(404), [leftStud]],
    ['no answer', () => HttpResponse.error(), [expect.any(String)]],
  ])('is told by itself, though he leaves stud while it runs: %s', async (_, answer, words) => {
    const { ring, now, readPage, book } = await openRing();
    ring.booked = () => refuse(400, 'insufficientFunds');
    const refuseFirst = await book();
    await refuseFirst();
    expect(alerts()).toHaveLength(1);

    // Shuts the list, which `book` opens again.
    await userEvent.click(breedButton()!);
    ring.booked = answer;
    const refuseSecond = await book();
    expect(ring.bookings).toBe(2);
    now({ ...stallion, stud: null });
    await readPage();
    expect(breedButton()).not.toBeInTheDocument();
    expect(alerts()).toEqual([]);

    await refuseSecond();
    expect(alerts()).toEqual(words);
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

/** Every way the server can answer a booking, and the words the player must get. */
const short = () => refuse(400, 'insufficientFunds');
const booked = () => HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
const shortWords = "You don't have enough EQ for this stud fee.";
const goneOrMare =
  'Midnight Sovereign is no longer standing at stud, or that mare is no longer yours.';
const inFoal = 'Wren is in foal to Midnight Sovereign. The foal is due in 7 days.';
const offStud = { ...stallion, stud: null };
/** Everything the ring says about a booking, wherever it stands. */
const told = (words: string) => screen.queryAllByText(words).length;

const answers: [string, () => Response, string, string[]][] = [
  ['refused for EQ', short, shortWords, [shortWords]],
  ['accepted', booked, inFoal, []],
];

const shutRing = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};
const reopen = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name }));
  await settle();
};
/** To the other horse and back again. */
const lookAway = async () => {
  await shutRing();
  await reopen('Open the other');
};
const comeBack = async () => {
  await shutRing();
  await reopen('Open him');
};

describe('the answer to a booking is told, though he has left stud', () => {
  it.each(answers)('read before the answer: %s', async (_, answer, words) => {
    const { ring, now, readPage, book } = await openRing();
    ring.booked = answer;
    const answerBooking = await book();
    now(offStud);
    await readPage();
    expect(breedButton()).not.toBeInTheDocument();
    expect(screen.getByText('Breeding…')).toHaveAttribute('role', 'status');
    expect(screen.queryByLabelText('Choose one of your mares')).not.toBeInTheDocument();

    await answerBooking();
    expect(told(words)).toBe(1);
    expect(screen.queryByText('Breeding…')).not.toBeInTheDocument();
    expect(breedButton()).not.toBeInTheDocument();
  });

  it('read before the answer: refused as gone', async () => {
    const { now, readPage, book } = await openRing();
    const answerBooking = await book();
    now(offStud);
    await readPage();
    await answerBooking();
    expect(alerts()).toEqual([leftStud]);
    expect(breedButton()).not.toBeInTheDocument();
  });

  it('read before the answer, after Buy was refused for his color', async () => {
    const { ring, now, pressBuy, book } = await openRing();
    const answerBooking = await book();
    ring.buy = () => refuse(409, 'colorChanged');
    now(offStud);
    await pressBuy();
    expect(breedButton()).not.toBeInTheDocument();
    await answerBooking();
    expect(alerts()).toContain(leftStud);
    expect(alerts()).toContainEqual(expect.stringMatching(/changed color/));
  });

  it.each(answers)('read after the answer: %s', async (_, answer, words) => {
    const { ring, now, readPage, book } = await openRing();
    ring.booked = answer;
    const answerBooking = await book();
    await answerBooking();
    expect(told(words)).toBe(1);

    now(offStud);
    await readPage();
    expect(told(words)).toBe(1);
    expect(breedButton()).not.toBeInTheDocument();
  });

  it.each<[string, () => Response, MarketplaceSearchHorse['stud'], string]>([
    ['refused for EQ', short, stallion.stud, shortWords],
    ['refused as gone, and off stud', () => refuse(404), null, goneOrMare],
    // There is no button that could show the new fee.
    [
      'refused for a new fee',
      () => refuse(409, 'studFeeChanged'),
      { mode: 'public', fee: 600 },
      'The stud fee changed. Nothing was charged.',
    ],
  ])('though the horse was bought meanwhile: %s', async (_, answer, stud, words) => {
    const { ring, now, pressBuy, book } = await openRing();
    ring.booked = answer;
    const answerBooking = await book();
    ring.buy = () =>
      HttpResponse.json({
        success: true,
        data: { horseName: stallion.name, newBalance: 6750, salePrice: 3250 },
      });
    now({ ...stallion, stud });
    await pressBuy();
    expect(screen.getByText('Your horse')).toBeInTheDocument();
    expect(breedButton()).not.toBeInTheDocument();
    await answerBooking();
    expect(alerts()).toEqual([words]);
  });
});

describe('another horse opened while a booking is awaited, and back', () => {
  it.each(answers)(
    'answered while away, it is told once on the way back: %s',
    async (_, answer, words, alertsThen) => {
      const { ring, book } = await openRing();
      ring.booked = answer;
      const answerBooking = await book();
      await lookAway();
      await answerBooking();
      expect(told(words)).toBe(0);

      await comeBack();
      expect(told(words)).toBe(1);
      expect(alerts()).toEqual(alertsThen);
      expect(breedButton()).not.toHaveAttribute('aria-busy');

      await lookAway();
      await comeBack();
      expect(told(words)).toBe(0);
    }
  );

  it.each(answers)(
    'still awaited, he looks busy, nothing more is sent, and it is told: %s',
    async (_, answer, words) => {
      const { ring, book } = await openRing();
      ring.booked = answer;
      const answerBooking = await book();
      await lookAway();
      expect(screen.queryByText('Breeding…')).not.toBeInTheDocument();
      expect(breedButton()).toBeNull();

      await comeBack();
      expect(screen.getByText('Breeding…')).toHaveAttribute('role', 'status');
      expect(breedButton()).toBeDisabled();
      expect(breedButton()).toHaveAttribute('aria-busy', 'true');
      await userEvent.click(breedButton()!);
      expect(screen.queryByLabelText('Choose one of your mares')).not.toBeInTheDocument();

      await answerBooking();
      expect(told(words)).toBe(1);
      expect(breedButton()).toBeEnabled();
      expect(ring.bookings).toBe(1);
    }
  );

  it.each(answers)(
    'off stud meanwhile, no Breed button comes back and it is told: %s',
    async (_, answer, words) => {
      const { ring, now, readPage, book } = await openRing();
      ring.booked = answer;
      const answerBooking = await book();
      await lookAway();
      now(offStud);
      await readPage();
      await comeBack();
      expect(breedButton()).not.toBeInTheDocument();
      expect(screen.getByText('Breeding…')).toBeInTheDocument();

      await answerBooking();
      expect(told(words)).toBe(1);
      expect(breedButton()).not.toBeInTheDocument();
    }
  );

  it('refused as gone while away, he is read again and has no Breed button', async () => {
    const { now, book } = await openRing();
    const answerBooking = await book();
    await lookAway();
    now(offStud);
    await answerBooking();
    await comeBack();
    expect(breedButton()).not.toBeInTheDocument();
    expect(told(goneOrMare)).toBe(1);
  });

  it('is told to a player who is away for longer than the cache keeps things', async () => {
    const { ring, book } = await openRing();
    ring.booked = booked;
    const answerBooking = await book();
    // Before the part goes: the cache sets its clock running then.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await lookAway();
      await answerBooking();
      await act(() => vi.advanceTimersByTimeAsync(6 * 60_000));
    } finally {
      vi.useRealTimers();
    }
    await comeBack();
    expect(told(inFoal)).toBe(1);
  });

  it('words that were seen are not said again, and the button clears them', async () => {
    const { ring, book } = await openRing();
    ring.booked = short;
    const answerBooking = await book();
    await answerBooking();
    await userEvent.click(breedButton()!);
    expect(told(shortWords)).toBe(0);
    await lookAway();
    await comeBack();
    expect(told(shortWords)).toBe(0);
  });
});

describe('a booking refused before the ring is drawn again', () => {
  it('does not bring back a horse that a read had just said was sold', async () => {
    const { now, readPage, book } = await openRing();
    const answerBooking = await book();
    now({ ...stallion, sale: null });
    const redraw = holdRedraw();
    await readPage();
    now('a fault');
    await answerBooking();
    await redraw();
    expect(buyButton()).not.toBeInTheDocument();
  });

  it('nor when that read was asked before the booking was sent', async () => {
    const { ring, now, askPage, book } = await openRing();
    const reading = hold();
    ring.reading = reading.wait;
    now({ ...stallion, sale: null });
    await askPage();
    ring.reading = undefined;
    const answerBooking = await book();
    const redraw = holdRedraw();
    reading.release();
    await settle();
    now('a fault');
    await answerBooking();
    await redraw();
    expect(buyButton()).not.toBeInTheDocument();
  });
});
