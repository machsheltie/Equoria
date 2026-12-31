/**
 * The answer of a press on another player's horse page when the page is read again while it is
 * awaited, or after it (Equoria-4iiq0, with Equoria-ub7jn as its first case): the stallion can
 * leave stud and the sale, and his plaque and Buy go, but what became of the booking or of the
 * purchase is still said, once, in the words the page already has.
 *
 * The real HorseDetailPage with the app's query client; MSW answers at the HTTP boundary.
 */
import React, { useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { useLeftPurchase } from '@/hooks/api/useLeftPurchase';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';

const listed = {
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
  stud: { mode: 'public', fee: 500 } as { mode: string; fee: number } | null,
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

const words = {
  notForSale: 'This horse is no longer for sale. It was sold or taken off sale.',
  leftStud: 'Moonrise Sonata is no longer standing at stud, or that mare is no longer yours.',
  termsChanged: 'Moonrise Sonata’s stud terms or your mare changed. Please look again.',
  inFoal: 'Wren is in foal to Moonrise Sonata. The foal is due in 7 days.',
  shortForStud: "You don't have enough EQ for this stud fee.",
  priceChanged: 'Moonrise Sonata was not bought. The price changed.',
  shortForSale: 'You do not have enough EQ to buy this horse.',
  noAnswer:
    'No answer came about Moonrise Sonata. If the purchase went through, the horse is in your stable.',
};
// The page writes a straight apostrophe.
words.termsChanged = words.termsChanged.replace('’', "'");

const refuse = (status: number, code?: string, more: object = {}) =>
  HttpResponse.json({ success: false, message: 'server words', code, ...more }, { status });
const bought = () =>
  HttpResponse.json({ success: true, data: { horseName: listed.name, newBalance: 800 } });
const inFoal = () => HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
const priceChanged = () => refuse(409, 'priceChanged', { data: { currentPrice: 3600 } });
const lost = () => HttpResponse.error();

/** The horse as the server has it now. */
let stable: typeof listed;
let client: QueryClient;
let sent: { buys: number; bookings: number };
/** Each press waits here for the reply it is given. */
let buyReply: Promise<() => Response>;
let answerBuy: (_reply: () => Response) => void;
let bookingReply: Promise<() => Response>;
let answerBooking: (_reply: () => Response) => void;

beforeEach(() => {
  stable = { ...listed };
  sent = { buys: 0, bookings: 0 };
  buyReply = new Promise((done) => {
    answerBuy = done;
  });
  bookingReply = new Promise((done) => {
    answerBooking = done;
  });
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
    http.get('*/api/v1/horses/:id', () => refuse(404)),
    http.get('*/api/v1/horses/:id/visit', ({ params }) =>
      HttpResponse.json({
        success: true,
        data:
          params.id === '99'
            ? stable
            : { ...listed, id: 98, name: 'Little Sonata', stud: null, forSale: false },
      })
    ),
    http.post('*/api/v1/marketplace/buy/99', async () => {
      sent.buys += 1;
      return (await buyReply)();
    }),
    http.post('*/api/v1/studs/99/bookings', async () => {
      sent.bookings += 1;
      return (await bookingReply)();
    })
  );
});

afterEach(() => {
  answerBuy(lost);
  answerBooking(lost);
  client.clear();
});

/** The page that tells what became of a purchase whose own page is gone (the Sale Catalog). */
const Catalog: React.FC = () => {
  const [name, setName] = useState<string>();
  const left = useLeftPurchase(undefined, setName);
  return (
    <div data-testid="catalog">
      {left}
      {name && `Bought ${name}.`}
    </div>
  );
};

const Elsewhere: React.FC = () => {
  const navigate = useNavigate();
  return (
    <>
      {['/bank', '/catalog', '/horses/98?tab=stud-sale'].map((to) => (
        <button key={to} type="button" onClick={() => navigate(to)}>
          Go to {to}
        </button>
      ))}
    </>
  );
};

const settle = () => act(() => delay(60));

async function open() {
  client = createAppQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={['/horses/99?tab=stud-sale']}>
          <Elsewhere />
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
            <Route path="/bank" element={<p>Bank</p>} />
            <Route path="/catalog" element={<Catalog />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByRole('button', { name: /^Buy Moonrise Sonata/ });
}

const go = async (to: string) => {
  await userEvent.click(screen.getByRole('button', { name: `Go to ${to}` }));
  await settle();
};
const breedButton = () => screen.queryByRole('button', { name: /^Breed to Moonrise Sonata/ });
const anyBuy = () => screen.queryByRole('button', { name: /^(Buy |Buying)/ });
const told = (line: string) => screen.queryAllByText(line).length;
const plaque = () => screen.queryByRole('heading', { name: /Standing at stud/ });

async function pressBuy() {
  fireEvent.click(screen.getByRole('button', { name: /^Buy Moonrise Sonata/ }));
  await waitFor(() => expect(sent.buys).toBe(1));
}

async function bookWren() {
  await userEvent.click(screen.getByRole('button', { name: /^Breed to Moonrise Sonata/ }));
  await userEvent.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
  await waitFor(() => expect(sent.bookings).toBe(1));
}

/** The server's horse changes, and the page reads him again. */
async function reread(changes: Partial<typeof listed>) {
  stable = { ...stable, ...changes };
  await act(() => client.invalidateQueries({ queryKey: ['horses', 99, 'visit'] }));
  await settle();
}
const leavesStud = () => reread({ stud: null });
const leavesSale = () => reread({ forSale: false, salePrice: 0 });

async function answer(of: (_reply: () => Response) => void, reply: () => Response) {
  of(reply);
  await settle();
  await settle();
}

describe('A booking on another player’s horse page when the stallion leaves stud', () => {
  it('says both refusals when he left stud and the sale during a purchase and a booking', async () => {
    await open();
    await bookWren();
    stable = { ...stable, stud: null, forSale: false, salePrice: 0 };
    await pressBuy();
    await answer(answerBuy, () => refuse(400, 'notForSale'));
    await answer(answerBooking, () => refuse(404));

    expect(told(words.notForSale)).toBe(1);
    expect(told(words.leftStud)).toBe(1);
    expect(plaque()).not.toBeInTheDocument();
    expect(breedButton()).not.toBeInTheDocument();
  });

  it('says a refusal that comes after he left stud', async () => {
    await open();
    await bookWren();
    await leavesStud();
    await answer(answerBooking, () => refuse(409));

    expect(told(words.termsChanged)).toBe(1);
    expect(plaque()).not.toBeInTheDocument();
  });

  it('says a yes that comes after he left stud, with the way to the mare', async () => {
    await open();
    await bookWren();
    await leavesStud();
    await answer(answerBooking, inFoal);

    expect(told(words.inFoal)).toBe(1);
    expect(screen.getByRole('link', { name: 'Open Wren' })).toHaveAttribute('href', '/horses/11');
    expect(breedButton()).not.toBeInTheDocument();
  });

  it.each([
    ['a refusal', () => refuse(400, 'insufficientFunds'), words.shortForStud],
    ['a yes', inFoal, words.inFoal],
  ])('keeps the words of %s when he leaves stud after it', async (_, reply, line) => {
    await open();
    await bookWren();
    await answer(answerBooking, reply);
    await leavesStud();

    expect(plaque()).not.toBeInTheDocument();
    expect(told(line)).toBe(1);
  });

  it('says it is breeding while awaited, and sends no second booking when he is back', async () => {
    await open();
    await bookWren();
    await leavesStud();
    expect(screen.getByText('Breeding…')).toBeInTheDocument();
    expect(breedButton()).not.toBeInTheDocument();

    await reread({ stud: { mode: 'public', fee: 500 } });
    expect(breedButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Choose one of your mares'), {
      target: { value: '11' },
    });
    await settle();
    expect(sent.bookings).toBe(1);
    expect(told('Breeding…')).toBe(1);
  });

  it('leaves no empty box for a booking that was told long ago', async () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(resolve(process.cwd(), 'src/styles/studBreeding.css'), 'utf8');
    document.head.appendChild(style);
    await open();
    await bookWren();
    await answer(answerBooking, inFoal);
    await userEvent.click(screen.getByRole('tab', { name: /Overview/ }));
    await leavesStud();
    await userEvent.click(screen.getByRole('tab', { name: /Stud \/ Sale/ }));
    await settle();

    const tab = screen.getByTestId('stud-sale-tab');
    expect(within(tab).queryByText(words.inFoal)).not.toBeInTheDocument();
    for (const part of tab.querySelectorAll(':scope > *')) {
      if (!part.textContent) expect(part).not.toBeVisible();
    }
    style.remove();
  });
});

describe('A purchase on another player’s horse page when a read takes Buy away', () => {
  // A refusal other than a new price is followed by a read, and the tab then says where Buy
  // stood why it went: that is the one line, as before this bead.
  it.each([
    ['the price changed', priceChanged, words.priceChanged],
    ['the EQ is short', () => refuse(400, 'insufficientFunds'), words.notForSale],
    ['no answer comes', lost, words.noAnswer],
  ])('says one line, with no price to press, when %s', async (_, reply, line) => {
    await open();
    await pressBuy();
    await leavesSale();
    expect(anyBuy()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await answer(answerBuy, reply);
    expect(told(line)).toBe(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(anyBuy()).not.toBeInTheDocument();
  });

  it('says once that the horse is no longer for sale', async () => {
    await open();
    await pressBuy();
    await leavesSale();
    await answer(answerBuy, () => refuse(400, 'notForSale'));

    expect(told(words.notForSale)).toBe(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('brings Buy back without those words when the horse is listed again', async () => {
    await open();
    await pressBuy();
    await leavesSale();
    await answer(answerBuy, () => refuse(400, 'notForSale'));
    await reread({ forSale: true, salePrice: 5000 });

    expect(
      screen.getByRole('button', { name: 'Buy Moonrise Sonata (5,000 EQ)' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [
      'the EQ is short',
      () => refuse(400, 'insufficientFunds'),
      words.shortForSale,
      words.notForSale,
    ],
    ['no answer comes', lost, "Can't reach the stable.", words.noAnswer],
  ])(
    'still says one line when %s and the read comes after the answer',
    async (_, reply, underButton, alone) => {
      await open();
      await pressBuy();
      await answer(answerBuy, reply);
      expect(screen.getByRole('alert').textContent).toContain(underButton.slice(0, 16));
      await leavesSale();

      expect(anyBuy()).not.toBeInTheDocument();
      expect(told(alone)).toBe(1);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    }
  );

  it('says nothing of it on another horse’s page', async () => {
    await open();
    await pressBuy();
    await leavesSale();
    await go('/horses/98?tab=stud-sale');
    await answer(answerBuy, priceChanged);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('A purchase whose horse page the player left', () => {
  it.each([
    ['refused', priceChanged, words.priceChanged],
    ['lost', lost, words.noAnswer],
    ['made', bought, 'Bought Moonrise Sonata.'],
  ])('is told by the catalog when it was %s', async (_, reply, line) => {
    await open();
    await pressBuy();
    await go('/bank');
    await answer(answerBuy, reply);
    await go('/catalog');

    expect(screen.getByTestId('catalog')).toHaveTextContent(line);
  });

  it.each([
    ['refused', () => refuse(400, 'insufficientFunds')],
    ['refused as not for sale', () => refuse(400, 'notForSale')],
    ['lost', lost],
    ['made', bought],
  ])('is not told again when the horse page said it was %s', async (_, reply) => {
    await open();
    await pressBuy();
    await answer(answerBuy, reply);
    await go('/catalog');

    expect(screen.getByTestId('catalog')).toBeEmptyDOMElement();
  });

  it('is not told again when it was said alone, with Buy gone', async () => {
    await open();
    await pressBuy();
    await leavesSale();
    await answer(answerBuy, priceChanged);
    expect(told(words.priceChanged)).toBe(1);
    await go('/catalog');

    expect(screen.getByTestId('catalog')).toBeEmptyDOMElement();
  });
});
