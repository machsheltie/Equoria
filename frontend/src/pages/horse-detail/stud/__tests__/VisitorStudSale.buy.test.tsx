/**
 * Buy on another player's horse page (Equoria-gt5pt). One press pays, with no confirm page,
 * so a press meant for other terms must buy nothing, and Buy must not stay for a horse that
 * is no longer for sale.
 *
 * The real HorseDetailPage with the app's query client. MSW at the HTTP boundary answers as
 * buyHorseController.mjs does.
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { createAppQueryClient } from '@/lib/queryClient';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { useBuyHorse } from '@/hooks/api/useMarketplace';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const words = {
  priceChanged: 'The price changed. The button shows the new price.',
  colorChanged:
    'This horse has changed color since you opened it, so take another look before you buy.',
  notForSale: 'This horse is no longer for sale. It was sold or taken off sale.',
  alreadyYours: 'This horse is already yours. Nothing more was charged.',
  insufficientFunds: 'You do not have enough EQ to buy this horse.',
  notFound: "That horse couldn't be found. It may already have been sold.",
};

const listed = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  sex: 'Mare',
  age: 7,
  colorName: 'Black',
  imageUrl: '/images/breeds/morgan/goldenbay.webp',
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  displayedHealth: 'Good',
  dateOfBirth: '2020-01-01T00:00:00.000Z',
  sire: null,
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: null,
  forSale: true as boolean,
  salePrice: 3250 as number | null,
};

/** The horse as the server has it, and what the page has asked and sent. */
let stable: typeof listed;
let isMine: boolean;
let isDeleted: boolean;
let canPay: boolean;
let losesAnswer: boolean;
let sent: unknown[];
let ownReads: number;
let visitReads: number;
/** Set to keep an answer back until it is called. */
let holds: Partial<Record<'own' | 'visit' | 'buy', Promise<void>>>;

function hold(what: 'own' | 'visit' | 'buy') {
  let release!: () => void;
  holds[what] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
}

const refuse = (status: number, message: string, more: object = {}) =>
  HttpResponse.json({ success: false, message, ...more }, { status });

/** In the order the buy route asks. */
function buy(shown: { price: number; color: string }) {
  if (isDeleted) return refuse(404, 'Horse not found');
  if (!stable.forSale) {
    return refuse(400, 'Horse is not for sale', { code: isMine ? 'alreadyYours' : 'notForSale' });
  }
  if (shown.price !== stable.salePrice) {
    const data = { currentPrice: stable.salePrice };
    return refuse(409, 'The price changed', { code: 'priceChanged', data });
  }
  if (shown.color !== stable.colorName) {
    return refuse(409, 'This horse has changed color.', { code: 'colorChanged' });
  }
  if (!canPay) return refuse(400, 'Insufficient funds', { code: 'insufficientFunds' });
  isMine = true;
  stable = { ...stable, forSale: false, salePrice: 0 };
  return HttpResponse.json({ success: true, data: { horseName: stable.name, newBalance: 800 } });
}

beforeEach(() => {
  stable = { ...listed };
  isMine = isDeleted = losesAnswer = false;
  canPay = true;
  sent = [];
  ownReads = visitReads = 0;
  holds = {};
  server.use(
    http.get(`${base}/api/v1/horses/:id`, async () => {
      ownReads += 1;
      await holds.own;
      if (!isMine) return refuse(404, 'Horse not found');
      const { id, name, age, sex, breed } = stable;
      return HttpResponse.json({
        success: true,
        data: { id, name, age, sex, breed: { name: breed }, forSale: false },
      });
    }),
    // The owner's own page reads this too.
    http.get(`${base}/api/v1/horses/:id/overview`, () => refuse(404, 'Horse not found')),
    http.get(`${base}/api/v1/horses/:id/visit`, async ({ params }) => {
      visitReads += 1;
      await holds.visit;
      if (params.id === '98') {
        return HttpResponse.json({
          success: true,
          data: { ...listed, id: 98, name: 'Little Sonata' },
        });
      }
      if (isDeleted) return refuse(404, 'Horse not found');
      return HttpResponse.json({ success: true, data: { ...stable, isOwn: isMine } });
    }),
    http.post(`${base}/api/v1/marketplace/buy/:id`, async ({ request }) => {
      const shown = (await request.json()) as { price: number; color: string };
      sent.push(shown);
      await holds.buy;
      const answer = buy(shown);
      if (!losesAnswer) return answer;
      losesAnswer = false;
      return HttpResponse.error();
    })
  );
});

const OtherHorse: React.FC = () => {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/horses/98?tab=stud-sale')}>
        Another horse
      </button>
      <button type="button" onClick={() => navigate('/horses/99?tab=stud-sale')}>
        The first horse
      </button>
    </>
  );
};

/** The same purchase, begun on another screen: the old Marketplace window, say. */
const Elsewhere: React.FC = () => {
  const buyHorse = useBuyHorse();
  return (
    <button
      type="button"
      onClick={() => buyHorse.mutate({ horseId: 99, price: 3250, color: 'Black' })}
    >
      Bought elsewhere
    </button>
  );
};

function open() {
  const client = createAppQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={['/horses/99?tab=stud-sale']}>
          <OtherHorse />
          <Elsewhere />
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

const buyName = (price: string) => `Buy Moonrise Sonata (${price} EQ)`;
const buyButton = (price = '3,250') => screen.findByRole('button', { name: buyName(price) });
const anyBuy = () => screen.queryByRole('button', { name: /^(Buy |Buying)/ });
const skeleton = () => screen.queryByLabelText('Loading horse details');
const tab = (name: string) => userEvent.click(screen.getByRole('tab', { name }));
const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
/** Long enough for a press that is going to send to have sent. */
const sends = () => wait(60);
/** Longer than the pause after new terms. */
const readTheTerms = () => wait(600);
function pressEnter(button: HTMLElement, repeat = false) {
  if (fireEvent.keyDown(button, { key: 'Enter', repeat })) fireEvent.click(button);
}
const readVisitAgain = (client: ReturnType<typeof open>) =>
  act(() => client.invalidateQueries({ queryKey: ['horses', 99, 'visit'] }));

describe('Buy on another player’s horse page', () => {
  it('keeps the page and the words when the price has changed', async () => {
    open();
    const button = await buyButton();
    stable.salePrice = 3600;
    const release = hold('own');
    fireEvent.click(button);

    await waitFor(() => expect(visitReads).toBe(2));
    await sends();
    expect(skeleton()).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(words.priceChanged);
    expect(await buyButton('3,600')).toBeEnabled();
    expect(ownReads).toBe(1);
    release();
  });

  it('after the price changed, buys only on a press made for the new price', async () => {
    open();
    const button = await buyButton();
    stable.salePrice = 3600;
    fireEvent.click(button);

    const now = await buyButton('3,600');
    await waitFor(() => expect(now).toBeEnabled());
    pressEnter(now, true);
    fireEvent.click(now, { detail: 2 });
    fireEvent.click(now);
    await sends();
    expect(sent).toEqual([{ price: 3250, color: 'Black' }]);

    await readTheTerms();
    pressEnter(await buyButton('3,600'));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({ price: 3600, color: 'Black' });
  });

  it('a press begun before the price changed buys nothing', async () => {
    const client = open();
    const button = await buyButton();
    fireEvent.pointerDown(button);
    stable.salePrice = 3600;
    await readVisitAgain(client);
    const now = await buyButton('3,600');
    await readTheTerms();
    fireEvent.click(now, { detail: 1 });
    await sends();
    expect(sent).toEqual([]);
  });

  it('a key pressed while the button is held does not remake the press', async () => {
    const client = open();
    const button = await buyButton();
    fireEvent.pointerDown(button);
    stable.salePrice = 3600;
    await readVisitAgain(client);
    const now = await buyButton('3,600');
    await readTheTerms();
    fireEvent.keyDown(now, { key: 'Shift' });
    fireEvent.keyUp(now, { key: 'Shift' });
    fireEvent.pointerUp(now);
    fireEvent.click(now, { detail: 1 });
    await sends();
    expect(sent).toEqual([]);
  });

  it('a press begun before the color changed, a double click and a held key buy nothing', async () => {
    const client = open();
    const button = await buyButton();
    fireEvent.pointerDown(button);
    stable = { ...stable, colorName: 'Bay', imageUrl: '/images/breeds/morgan/copperbay.webp' };
    await readVisitAgain(client);
    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Moonrise Sonata' }).getAttribute('src')).toContain(
        'copperbay'
      )
    );
    const now = await buyButton();
    fireEvent.click(now, { detail: 1 });
    pressEnter(now, true);
    fireEvent.click(now, { detail: 2 });
    await sends();
    expect(sent).toEqual([]);

    // A press of its own buys at once: the price is the one already read.
    fireEvent.click(now);
    await waitFor(() => expect(sent).toEqual([{ price: 3250, color: 'Bay' }]));
  });

  it.each([
    [
      'sold to someone else or taken off sale',
      () => {
        stable = { ...stable, forSale: false, salePrice: 0 };
      },
      words.notForSale,
    ],
    [
      'gone from the game',
      () => {
        isDeleted = true;
      },
      words.notFound,
    ],
  ])('takes Buy away at once and says so when the horse is %s', async (_what, change, sentence) => {
    open();
    const button = await buyButton();
    change();
    const release = hold('visit');
    fireEvent.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
    expect(anyBuy()).not.toBeInTheDocument();
    release();
    await sends();
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(anyBuy()).not.toBeInTheDocument();
    expect(skeleton()).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(ownReads).toBe(1);
  });

  it('brings Buy back, without the words, when the horse is listed again', async () => {
    const client = open();
    const button = await buyButton();
    stable = { ...stable, forSale: false, salePrice: 0 };
    fireEvent.click(button);
    await screen.findByText(words.notForSale);
    await waitFor(() => expect(screen.getByText('Not Listed')).toBeInTheDocument());

    stable = { ...stable, forSale: true, salePrice: 5000 };
    await readVisitAgain(client);
    expect(await buyButton('5,000')).toBeEnabled();
    expect(screen.queryByText(words.notForSale)).not.toBeInTheDocument();
  });

  it('brings Buy back when the horse is listed again at the same price', async () => {
    open();
    const button = await buyButton();
    stable = { ...stable, forSale: false, salePrice: 0 };
    const release = hold('visit');
    fireEvent.click(button);
    await screen.findByText(words.notForSale);
    expect(anyBuy()).not.toBeInTheDocument();

    // Listed again before the page has read the horse: that read shows what the last one did.
    stable = { ...listed };
    release();
    expect(await buyButton()).toBeEnabled();
    expect(screen.queryByText(words.notForSale)).not.toBeInTheDocument();
  });

  it('does not take a read that was on its way before the refusal for a newer one', async () => {
    const client = open();
    const button = await buyButton();
    // Each read answers with the horse as it was when it was asked.
    const answers: (() => void)[] = [];
    server.use(
      http.get(`${base}/api/v1/horses/:id/visit`, async () => {
        const asked = { ...stable, isOwn: false };
        await new Promise<void>((resolve) => answers.push(resolve));
        return HttpResponse.json({ success: true, data: asked });
      })
    );
    act(() => void client.invalidateQueries({ queryKey: ['horses', 99, 'visit'] }));
    await waitFor(() => expect(answers).toHaveLength(1));
    stable = { ...stable, forSale: false, salePrice: 0 };
    fireEvent.click(button);
    await screen.findByText(words.notForSale);
    await waitFor(() => expect(answers).toHaveLength(2));

    answers[0]();
    await sends();
    expect(screen.getByRole('alert')).toHaveTextContent(words.notForSale);
    expect(anyBuy()).not.toBeInTheDocument();
    answers[1]();
    await waitFor(() => expect(screen.getByText('Not Listed')).toBeInTheDocument());
    expect(anyBuy()).not.toBeInTheDocument();
  });

  it('says why Buy went when a refusal without a reason turns out to be a sale', async () => {
    open();
    const button = await buyButton();
    server.use(
      http.post(`${base}/api/v1/marketplace/buy/:id`, () => {
        stable = { ...stable, forSale: false, salePrice: 0 };
        return refuse(409, 'This listing changed before your purchase completed');
      })
    );
    fireEvent.click(button);

    expect(await screen.findByText(words.notForSale)).toBeInTheDocument();
    expect(anyBuy()).not.toBeInTheDocument();
  });

  it('tells the new owner after a lost answer that the horse is theirs, on their page', async () => {
    open();
    const button = await buyButton();
    losesAnswer = true;
    fireEvent.click(button);
    await screen.findByRole('alert');
    pressEnter(await buyButton());

    expect(await screen.findByText(words.alreadyYours)).toBeInTheDocument();
    expect(await screen.findByTestId('sale-listing-btn')).toBeInTheDocument();
    expect(screen.getByText(words.alreadyYours)).toBeInTheDocument();
    expect(anyBuy()).not.toBeInTheDocument();
    expect(screen.queryByText('Error Loading Horse')).not.toBeInTheDocument();
    expect(sent).toHaveLength(2);
  });

  it('tells it too when the player is on another tab as the answer comes', async () => {
    open();
    const button = await buyButton();
    isMine = true;
    stable = { ...stable, forSale: false, salePrice: 0 };
    const release = hold('buy');
    fireEvent.click(button);
    await waitFor(() => expect(sent).toHaveLength(1));
    await tab('Overview');
    await waitFor(() => expect(anyBuy()).not.toBeInTheDocument());
    release();
    await waitFor(() => expect(ownReads).toBe(2));
    await sends();
    expect(screen.queryByText('Error Loading Horse')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Stud / Sale' })).toBeVisible());
    await tab('Stud / Sale');
    expect(await screen.findByText(words.alreadyYours)).toBeInTheDocument();
  });

  it('drops the words on another horse’s page', async () => {
    open();
    const button = await buyButton();
    stable = { ...stable, forSale: false, salePrice: 0 };
    fireEvent.click(button);
    await screen.findByText(words.notForSale);

    fireEvent.click(screen.getByRole('button', { name: 'Another horse' }));
    expect(
      await screen.findByRole('button', { name: 'Buy Little Sonata (3,250 EQ)' })
    ).toBeEnabled();
    expect(screen.queryByText(words.notForSale)).not.toBeInTheDocument();
  });

  it('does not keep the words of a refusal that came when no page showed the horse', async () => {
    open();
    const button = await buyButton();
    const release = hold('buy');
    sell();
    fireEvent.click(button);
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Another horse' }));
    await screen.findByRole('button', { name: 'Buy Little Sonata (3,250 EQ)' });
    release();
    await sends();

    fireEvent.click(screen.getByRole('button', { name: 'The first horse' }));
    expect(await screen.findByText('Not Listed')).toBeInTheDocument();
    expect(anyBuy()).not.toBeInTheDocument();
    expect(screen.queryByText(words.notForSale)).not.toBeInTheDocument();
  });

  it('is still busy after leaving and coming back during the purchase', async () => {
    open();
    const button = await buyButton();
    const release = hold('buy');
    fireEvent.click(button);
    await waitFor(() => expect(sent).toHaveLength(1));
    await tab('Overview');
    await waitFor(() => expect(anyBuy()).not.toBeInTheDocument());
    await tab('Stud / Sale');

    const busy = await screen.findByRole('button', { name: 'Buying…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    await sends();
    expect(sent).toHaveLength(1);
    release();
    await waitFor(() => expect(anyBuy()).not.toBeInTheDocument());
  });

  it('a press begun on “Buying…”, which names no price, buys nothing', async () => {
    open();
    const button = await buyButton();
    canPay = false;
    const release = hold('buy');
    fireEvent.click(button);
    const busy = await screen.findByRole('button', { name: 'Buying…' });
    fireEvent.pointerDown(busy);
    release();
    const again = await buyButton();
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.pointerUp(again);
    fireEvent.click(again, { detail: 1 });
    await sends();
    expect(sent).toHaveLength(1);

    fireEvent.click(again);
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('two presses before the page is drawn again send one purchase', async () => {
    open();
    const button = await buyButton();
    const release = hold('buy');
    act(() => {
      button.click();
      button.click();
    });
    await sends();
    expect(sent).toHaveLength(1);
    release();
  });

  it('keeps Buy and says why when the EQ is short', async () => {
    open();
    const button = await buyButton();
    canPay = false;
    fireEvent.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(words.insufficientFunds);
    await sends();
    expect(skeleton()).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(words.insufficientFunds);
    expect(await buyButton()).toBeEnabled();
  });
});

/** What a held read of the horse comes back with. */
type Answer = 'as before' | 'sold' | 'listed again' | 'listed at 3,600' | 'a fault' | 'signed out';

/** Every read of the horse waits, and is told then what to answer. */
function holdReads() {
  const reads: ((answer: Answer) => void)[] = [];
  server.use(
    http.get(`${base}/api/v1/horses/:id/visit`, async () => {
      const answer = await new Promise<Answer>((resolve) => reads.push(resolve));
      if (answer === 'a fault') return refuse(500, 'Something went wrong');
      if (answer === 'signed out') return refuse(401, 'Token expired');
      const data = {
        ...listed,
        forSale: answer !== 'sold',
        salePrice: answer === 'sold' ? 0 : answer === 'listed at 3,600' ? 3600 : 3250,
      };
      return HttpResponse.json({ success: true, data });
    })
  );
  return reads;
}

const sell = () => {
  stable = { ...stable, forSale: false, salePrice: 0 };
};

/** The page's first read of the horse is still under way when the refusal comes. */
async function refusedDuringTheFirstRead() {
  const reads = holdReads();
  open();
  await waitFor(() => expect(reads).toHaveLength(1));
  sell();
  fireEvent.click(screen.getByRole('button', { name: 'Bought elsewhere' }));
  return { before: 0, reads };
}

/** The page shows the horse, and is reading it again when the refusal comes. */
async function refusedDuringAReadAgain() {
  const reads = holdReads();
  const client = open();
  await waitFor(() => expect(reads).toHaveLength(1));
  reads[0]('as before');
  const button = await buyButton();
  act(() => void client.invalidateQueries({ queryKey: ['horses', 99, 'visit'] }));
  await waitFor(() => expect(reads).toHaveLength(2));
  sell();
  fireEvent.click(button);
  return { before: 1, reads };
}

describe('a read asked before a refusal, and the one asked after it', () => {
  const after: [Answer, string | null][] = [
    ['sold', null],
    ['listed again', '3,250'],
    ['listed at 3,600', '3,600'],
    ['a fault', null],
  ];
  const cases = [
    ['the first read', refusedDuringTheFirstRead],
    ['a read again', refusedDuringAReadAgain],
  ].flatMap(([under, begin]) =>
    after.flatMap(([says, price]) =>
      ['answers first', 'answers last'].map((order) => [under, order, says, price, begin] as const)
    )
  );

  it.each(cases)(
    '%s, under way, %s; the newer one says %s',
    async (_under, order, says, price, begin) => {
      const { before, reads } = await (begin as typeof refusedDuringTheFirstRead)();
      await waitFor(() => expect(reads).toHaveLength(before + 2));
      const older = () => reads[before]('as before');
      const newer = () => reads[before + 1](says as Answer);

      if (order === 'answers first') {
        older();
        await sends();
        expect(anyBuy()).not.toBeInTheDocument();
        newer();
      } else {
        newer();
        await sends();
        older();
      }
      await sends();

      if (price) {
        expect(await buyButton(price as string)).toBeEnabled();
        expect(screen.queryByText(words.notForSale)).not.toBeInTheDocument();
      } else {
        expect(anyBuy()).not.toBeInTheDocument();
      }
      expect(sent).toHaveLength(1);
    }
  );

  it('a read sent again after a renewed sign-in does not count either', async () => {
    server.use(
      http.post('*/api/v1/auth/refresh-token', () => HttpResponse.json({ success: true, data: {} }))
    );
    const { reads } = await refusedDuringTheFirstRead();
    await waitFor(() => expect(reads).toHaveLength(2));
    reads[1]('sold');
    await screen.findByText(words.notForSale);
    reads[0]('signed out');
    await waitFor(() => expect(reads).toHaveLength(3));
    reads[2]('as before');
    await sends();
    expect(screen.getByRole('alert')).toHaveTextContent(words.notForSale);
    expect(anyBuy()).not.toBeInTheDocument();
  });
});
