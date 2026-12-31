/**
 * News that comes late on another player's horse page (Equoria-gt5pt, Equoria-s942n): a lower
 * price read after a refusal is the price again, and a booking refused late neither brings Buy
 * back for a horse that is gone nor takes the words of a refusal away. A press made before a new
 * price buys nothing at it, however late the page hears of it.
 *
 * The real HorseDetailPage with the app's query client; MSW answers at the HTTP boundary as the
 * buy and stud routes do.
 */

import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { server } from '@/test/msw/server';
import { drawFrames, holdFrames, painted } from '@/test/paint';
import { MockAuthProvider } from '@/test/utils';

const words = {
  priceChanged: 'The price changed. The button shows the new price.',
  notForSale: 'This horse is no longer for sale. It was sold or taken off sale.',
  studFeeChanged: 'The stud fee changed. The button shows the new fee.',
};

const sonata = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  sex: 'Stallion',
  age: 7,
  colorName: 'Black',
  imageUrl: null,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  displayedHealth: 'Good',
  dateOfBirth: '2020-01-01T00:00:00.000Z',
  sire: null,
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: { mode: 'public', fee: 500 },
  forSale: true,
  salePrice: 3250,
};

const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 1, name: 'Friesian' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

/** The horse as the server has it, and what the page has sent. */
let stable: typeof sonata;
let sent: number[];
let bookings: number;
/** While set, every read of the horse fails. */
let readsFail: boolean;
/** Lets the booking be answered. */
let answerBooking: () => void;
/** Set to keep the owner's own read of the horse waiting, as a slow line does. */
let ownRead: Promise<void> | undefined;

const refuse = (status: number, code?: string, data?: object) =>
  HttpResponse.json({ success: false, message: 'server words', code, data }, { status });

let stopFrames: () => void;

afterEach(() => {
  vi.useRealTimers();
  stopFrames();
});

beforeEach(() => {
  stopFrames = drawFrames();
  stable = { ...sonata };
  sent = [];
  bookings = 0;
  readsFail = false;
  ownRead = undefined;
  const isBookingAnswered = new Promise<void>((resolve) => {
    answerBooking = resolve;
  });
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
    http.get('*/api/v1/horses/99', async () => {
      await ownRead;
      return refuse(404);
    }),
    http.get('*/api/v1/horses/99/visit', () =>
      readsFail ? refuse(400) : HttpResponse.json({ success: true, data: stable })
    ),
    http.post('*/api/v1/marketplace/buy/99', async ({ request }) => {
      const { price } = (await request.json()) as { price: number };
      sent.push(price);
      if (!stable.forSale) return refuse(400, 'notForSale');
      if (price !== stable.salePrice) {
        return refuse(409, 'priceChanged', { currentPrice: stable.salePrice });
      }
      const data = { horseName: stable.name, newBalance: 0 };
      return HttpResponse.json({ success: true, data });
    }),
    http.post('*/api/v1/studs/99/bookings', async () => {
      bookings += 1;
      await isBookingAnswered;
      return refuse(409, 'studFeeChanged', { studFee: stable.stud.fee });
    })
  );
});

function open() {
  const client = createAppQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={['/horses/99?tab=stud-sale']}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

const hasBuy = (price = '3,250') =>
  screen.findByRole('button', { name: `Buy Moonrise Sonata (${price} EQ)` });
/** Buy, once it is on the screen too. */
async function buyButton(price?: string) {
  const button = await hasBuy(price);
  await painted();
  return button;
}
const anyBuy = () => screen.queryByRole('button', { name: /^(Buy |Buying)/ });
const settle = (ms = 60) => act(() => delay(ms));
/** Longer than the pause after new terms. */
const readTheTerms = () => settle(600);

async function readAgain(client: ReturnType<typeof open>, salePrice: number) {
  stable = { ...stable, salePrice };
  await act(() => client.invalidateQueries({ queryKey: ['horses', 99, 'visit'] }));
  await settle();
}

/** Wren is chosen, and the answer is waited for. */
async function book() {
  await userEvent.click(await screen.findByRole('button', { name: /^Breed to / }));
  await userEvent.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
  await waitFor(() => expect(bookings).toBe(1));
}

describe('The price on another player’s horse page after a refusal at a higher one', () => {
  it('is a lower one read since, and Buy buys at it', async () => {
    // The clock that the page reads goes only by hand: the pause is as long on any runner.
    vi.useFakeTimers({ toFake: ['performance', 'Date'] });
    const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    const client = open();
    const button = await buyButton();
    pass(1000);
    stable = { ...stable, salePrice: 9000 };
    fireEvent.click(button);
    await buyButton('9,000');
    await settle();
    pass(1000);

    await readAgain(client, 3250);
    const lower = await buyButton();
    pass(499);
    fireEvent.click(lower);
    await settle();
    expect(sent).toHaveLength(1);
    pass(1);
    fireEvent.click(lower);
    await waitFor(() => expect(sent).toEqual([3250, 3250]));
  });

  it('is a lower one also when no read ever gave the higher one', async () => {
    const client = open();
    const button = await buyButton();
    stable = { ...stable, salePrice: 9000 };
    readsFail = true;
    fireEvent.click(button);
    await buyButton('9,000');
    await settle();

    readsFail = false;
    await readAgain(client, 3250);
    expect(await buyButton()).toBeEnabled();
  });
});

describe('A press on another player’s horse page that is heard late', () => {
  it('buys nothing at a price that came after it was made', async () => {
    const client = open();
    const made = createEvent.pointerDown(await buyButton());
    await readAgain(client, 3600);
    const button = await buyButton('3,600');
    fireEvent(button, made);
    await readTheTerms();
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    await settle();
    expect(sent).toEqual([]);

    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([3600]));
  });
});

describe('A press on another player’s horse page before a new price is painted', () => {
  it('buys nothing at it, however long it is held', async () => {
    const client = open();
    await buyButton();
    const frames = holdFrames();
    let button: HTMLElement;
    try {
      await readAgain(client, 3600);
      button = await hasBuy('3,600');
      fireEvent.pointerDown(button);
    } finally {
      frames.letGo();
    }
    await readTheTerms();
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    await settle();
    expect(sent).toEqual([]);

    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([3600]));
  });
});

describe('A booking refused late on another player’s horse page', () => {
  it('says why, and the page stays', async () => {
    open();
    await buyButton();
    await book();
    stable = { ...stable, stud: { mode: 'public', fee: 800 } };
    answerBooking();

    expect(await screen.findByText(words.studFeeChanged)).toBeInTheDocument();
    await settle();
    expect(screen.getByText(words.studFeeChanged)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Breed to .*800 EQ/ })).toBeEnabled();
  });

  it('says why, and the page stays, while the reads after it are slow', async () => {
    open();
    const button = await buyButton();
    await book();
    stable = { ...stable, salePrice: 3600 };
    fireEvent.click(button);
    await screen.findByText(words.priceChanged);
    await settle();

    let answerOwnRead!: () => void;
    ownRead = new Promise<void>((resolve) => {
      answerOwnRead = resolve;
    });
    answerBooking();
    await settle();
    await settle();
    expect(screen.queryByLabelText('Loading horse details')).not.toBeInTheDocument();
    answerOwnRead();
    await settle();
    expect(screen.getByText(/stud fee changed/i)).toBeInTheDocument();
    expect(screen.getByText(words.priceChanged)).toBeInTheDocument();
    expect(await buyButton('3,600')).toBeEnabled();
  });

  it.each([
    ['the reads after it answer', false],
    ['the reads after it fail', true],
  ])('does not bring Buy back for a horse known to be gone, when %s', async (_what, fail) => {
    open();
    const button = await buyButton();
    await book();
    stable = { ...stable, forSale: false, salePrice: 0 };
    readsFail = fail;
    fireEvent.click(button);
    await screen.findByText(words.notForSale);

    answerBooking();
    await settle();
    await settle();
    expect(anyBuy()).not.toBeInTheDocument();
    expect(screen.getByText(words.notForSale)).toBeInTheDocument();
  });

  it('leaves the refused purchase its words and its new price', async () => {
    open();
    const button = await buyButton();
    await book();
    stable = { ...stable, salePrice: 3600 };
    fireEvent.click(button);
    await screen.findByText(words.priceChanged);

    answerBooking();
    await settle();
    await settle();
    expect(screen.getByText(words.priceChanged)).toBeInTheDocument();
    expect(await buyButton('3,600')).toBeEnabled();
  });
});
