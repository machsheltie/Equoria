/**
 * The Sale Catalog as the player has it (Equoria-aqxv4.7, Q-DESK-1251 A): the real page in the
 * app's own query client, with only the network answered. Mostly which horse stands in the
 * ring, because one press on Buy there pays for that horse.
 */
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerSearch,
  asked,
  saleHorse,
  type Answer,
} from '@/components/marketplace/__tests__/saleCatalogHarness';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseMarketplacePage from '../HorseMarketplacePage';

const clients: QueryClient[] = [];
let isWide = true;
beforeEach(() => {
  isWide = true;
  const plain = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...plain(query),
    matches: query === '(min-width: 60em)' && isWide,
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
});

const names = ['Elegant Beauty', 'Ivory Lullaby', 'Bold Heritage'];
const three = names.map((name, at) =>
  saleHorse({ id: 100001 + at, name, sale: { price: 1000 * (at + 1) } })
);
const [beauty, lullaby] = three;

const Address = () => <span data-testid="address">{useLocation().search}</span>;

/** The way to another page and back, which stands outside them. */
function Ways() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/elsewhere')}>
        Leave
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        Go back
      </button>
    </>
  );
}

function openPage(answer: Parameters<typeof answerSearch>[0]) {
  answerSearch(answer);
  const shortlist = { horses: [], pagination: { page: 1, limit: 30, total: 0, totalPages: 0 } };
  server.use(
    http.get('*/api/v1/marketplace/shortlist', () =>
      HttpResponse.json({ success: true, data: shortlist })
    ),
    http.put('*/api/v1/marketplace/shortlist/:horseId', ({ params }) =>
      HttpResponse.json({
        success: true,
        data: { horseId: Number(params.horseId), isShortlisted: true },
      })
    )
  );
  const client = createAppQueryClient();
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter initialEntries={['/marketplace/horses']}>
          <Address />
          <Ways />
          <Routes>
            <Route path="/marketplace/horses" element={<HorseMarketplacePage />} />
            <Route path="/elsewhere" element={<p>Elsewhere</p>} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

const ring = () => screen.getByRole('region', { name: 'In the ring' });
const findRing = () => screen.findByRole('region', { name: 'In the ring' });
const inRing = () => within(ring()).getByRole('heading').textContent;
const buyButton = () => screen.queryByRole('button', { name: /^Buy for/ });
const list = () => screen.getByRole('list', { name: 'Horses' });
const row = (name: string) => within(list()).getByRole('button', { name: new RegExp(`^${name}`) });
const readAgain = (client: QueryClient) =>
  act(() => client.invalidateQueries({ queryKey: ['marketplace'] }));
const settle = () => act(() => delay(60));

function answerBuy(answer: () => Response) {
  const purchases: unknown[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ params }) => {
      purchases.push(Number(params.horseId));
      await held;
      return answer();
    })
  );
  return { purchases, release: () => release() };
}
const refuse = (status: number, code?: string) =>
  HttpResponse.json({ success: false, message: 'server words', code }, { status });
const sell = () =>
  HttpResponse.json({
    success: true,
    data: {
      horseName: beauty.name,
      salePrice: 1000,
      sellerUsername: 'Alder Hollow',
      saleId: 1,
      newBalance: 9000,
    },
  });

describe('the page', () => {
  it('shows thirty horses with the first in the ring, and Next turns to page 2', async () => {
    const many = Array.from({ length: 45 }, (_, at) =>
      saleHorse({ id: at + 1, name: `Horse number ${at + 1}` })
    );
    openPage((query) => {
      const from = (Number(query.get('page') ?? 1) - 1) * 30;
      return { horses: many.slice(from, from + 30), total: 45 };
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('The Sale Catalog');
    await findRing();
    expect(inRing()).toBe('Horse number 1');
    expect(within(list()).getAllByRole('listitem')).toHaveLength(30);
    expect(asked.map((query) => query.get('limit'))).toEqual(['30']);
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() => expect(row('Horse number 31')).toBeInTheDocument());
    expect(screen.getByTestId('address')).toHaveTextContent('page=2');
    // Turning a page brings no other horse under Buy.
    expect(inRing()).toBe('Horse number 1');
  });

  it('marks only the book that is open: Shortlist, or one of the four choices', async () => {
    openPage(() => ({ horses: three }));
    await findRing();
    const marked = () =>
      screen.getAllByRole('button', { pressed: true }).map(({ textContent }) => textContent);
    expect(marked()).toEqual(['All offers']);
    fireEvent.click(screen.getByRole('button', { name: /^Shortlist( ·|$)/ }));
    await waitFor(() => expect(marked()).toEqual([expect.stringMatching(/^Shortlist/)]));
    // The one that was open before takes the player back to it.
    fireEvent.click(screen.getByRole('button', { name: 'All offers' }));
    await waitFor(() => expect(marked()).toEqual(['All offers']));
    expect(screen.getByTestId('address')).not.toHaveTextContent('shortlist');
  });

  it('opens on a phone with the book, and a pressed row brings the ring over it', async () => {
    isWide = false;
    openPage({ horses: three });
    await screen.findByRole('list', { name: 'Horses' });
    expect(buyButton()).toBeNull();
    fireEvent.click(row('Ivory Lullaby'));
    expect(await screen.findByRole('button', { name: 'Buy for 2,000 EQ' })).toBeInTheDocument();
  });
});

describe('which horse Buy is for', () => {
  let now: Answer;
  beforeEach(() => {
    now = { horses: three };
  });

  it('keeps the horse when the book is read again and starts with another', async () => {
    const client = openPage(() => now);
    await findRing();
    now = { horses: [saleHorse({ id: 7, name: 'Just Listed', sale: { price: 9000 } }), ...three] };
    await readAgain(client);
    await waitFor(() => expect(row('Just Listed')).toBeInTheDocument());
    expect(inRing()).toBe('Elegant Beauty');
    expect(buyButton()).toHaveTextContent('Buy for 1,000 EQ');
  });

  it('keeps the horse when he has left the list, or everything has', async () => {
    const client = openPage(() => now);
    await findRing();
    now = { horses: [lullaby] };
    await readAgain(client);
    expect(await screen.findByText('1 horse')).toBeInTheDocument();
    expect(inRing()).toBe('Elegant Beauty');
    now = { horses: [] };
    await readAgain(client);
    expect(await screen.findByText(/^No horses match\./)).toBeInTheDocument();
    expect(inRing()).toBe('Elegant Beauty');
  });

  it('empties when the player’s own search finds nothing, and then takes the first again', async () => {
    openPage((query) => (query.get('sex') === 'Stallion' ? { horses: [] } : { horses: three }));
    await findRing();
    fireEvent.click(row('Ivory Lullaby'));
    expect(inRing()).toBe('Ivory Lullaby');
    const sex = screen.getByRole('combobox', { name: 'Sex' });
    fireEvent.change(sex, { target: { value: 'Stallion' } });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'In the ring' })).toBeNull());
    fireEvent.change(sex, { target: { value: '' } });
    await findRing();
    expect(inRing()).toBe('Elegant Beauty');
  });

  it('keeps a refused horse who left the list, with his words and his star', async () => {
    const buy = answerBuy(() => refuse(400, 'notForSale'));
    openPage((query) => (query.has('horseId') ? { horses: [{ ...beauty, sale: null }] } : now));
    await findRing();
    now = { horses: [lullaby] };
    fireEvent.click(buyButton()!);
    buy.release();
    const words = /no longer for sale/;
    expect(await within(ring()).findByText(words)).toBeInTheDocument();
    expect(await screen.findByText('1 horse')).toBeInTheDocument();
    fireEvent.click(within(ring()).getByRole('button', { name: 'Add to shortlist' }));
    expect(
      await within(ring()).findByRole('button', { name: 'Remove from shortlist' })
    ).toBeInTheDocument();
    await settle();
    expect(inRing()).toBe('Elegant Beauty');
    expect(within(ring()).getByText(words)).toBeInTheDocument();
    expect(buyButton()).toBeNull();
  });

  it.each([
    ['still in the book', three],
    ['sold meanwhile', [beauty]],
    ['sold with every other horse of his search', []],
  ])('is the same after another page and Back: %s', async (_, later) => {
    const client = openPage(() => now);
    await findRing();
    fireEvent.click(row('Ivory Lullaby'));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.queryByRole('region', { name: 'In the ring' })).toBeNull();
    now = { horses: later };
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await readAgain(client);
    const count = later.length === 0 ? /^No horses match\./ : /^\d horses?$/;
    expect(await screen.findByText(count)).toBeInTheDocument();
    await settle();
    expect(inRing()).toBe('Ivory Lullaby');
  });

  it('buys once when Buy is pressed again before the sale is drawn', async () => {
    const buy = answerBuy(sell);
    const client = openPage(() => now);
    await findRing();
    const button = buyButton()!;
    fireEvent.click(button);
    // The second press comes as the purchase is over, before anything of it is drawn.
    const stop = client.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.mutation.state.status !== 'success') return;
      stop();
      fireEvent.click(button);
    });
    buy.release();
    expect(await screen.findByText('Elegant Beauty is now in your stable!')).toBeInTheDocument();
    await settle();
    expect(buy.purchases).toEqual([beauty.id]);
  });
});

describe('an answer whose horse is not in the ring', () => {
  it('a purchase refused after the phone’s window was shut is told on the page', async () => {
    isWide = false;
    const buy = answerBuy(() => refuse(400, 'notForSale'));
    openPage({ horses: three });
    await screen.findByRole('list', { name: 'Horses' });
    fireEvent.click(row('Elegant Beauty'));
    fireEvent.click(await screen.findByRole('button', { name: /^Buy for/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    buy.release();
    expect(await screen.findByRole('alert')).toHaveTextContent('Elegant Beauty was not bought.');
  });

  const wren = {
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

  it.each([
    ['refused', () => refuse(404), 'Midnight Sovereign is no longer standing at stud'],
    ['accepted', () => HttpResponse.json({ success: true, data: {} }), 'Wren'],
    [
      'refused for the EQ',
      () => refuse(400, 'insufficientFunds'),
      "The breeding to Midnight Sovereign did not go ahead. You don't have enough EQ for this stud fee.",
    ],
    [
      'refused for a new fee',
      () => refuse(409, 'studFeeChanged'),
      'The breeding to Midnight Sovereign did not go ahead. The stud fee changed. Nothing was charged.',
    ],
    [
      'refused for a mare who waits',
      () => refuse(409, 'mareHasPendingRequest'),
      'The breeding to Midnight Sovereign did not go ahead. That mare already has a request waiting for an answer.',
    ],
    // Beside another horse's Buy, "try again" alone would be about that horse.
    [
      'refused as one too many',
      () => refuse(429),
      'The breeding to Midnight Sovereign did not go ahead. Slow down a moment',
    ],
    [
      'left without an answer',
      () => refuse(500),
      'No answer came about the breeding to Midnight Sovereign. Look at your mare to see if it went through.',
    ],
  ] as const)('a booking %s after another was chosen is told once', async (_, answer, said) => {
    const stallion = saleHorse({
      id: 100009,
      name: 'Midnight Sovereign',
      sex: 'Stallion',
      stud: { mode: 'public', fee: 500 },
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    openPage({ horses: [stallion, lullaby] });
    server.use(
      http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
      http.post('*/api/v1/studs/:sireId/bookings', async () => {
        await held;
        return answer();
      })
    );
    await findRing();
    fireEvent.click(screen.getByRole('button', { name: /^Breed · / }));
    await userEvent.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    await screen.findByText('Breeding…');
    fireEvent.click(row('Ivory Lullaby'));
    release();
    const aside = ring().parentElement!;
    await waitFor(() => expect(aside).toHaveTextContent(said));
    // Back at him it is not said a second time.
    fireEvent.click(row('Midnight Sovereign'));
    await settle();
    expect(inRing()).toBe('Midnight Sovereign');
    expect(aside.textContent!.split(said)).toHaveLength(2);
    expect(within(aside).queryAllByRole('alert').length).toBeLessThanOrEqual(1);
  });

  // The menu at the foot of the screen lies over what stands under the buttons (Equoria-aqxv4.7).
  describe('what the ring says and opens stands clear of the menu', () => {
    const stallion = saleHorse({
      id: 100009,
      name: 'Midnight Sovereign',
      sex: 'Stallion',
      sale: { price: 3000 },
      stud: { mode: 'public', fee: 500 },
    });
    const isAboveBuy = (words: HTMLElement) =>
      Boolean(words.compareDocumentPosition(buyButton()!) & Node.DOCUMENT_POSITION_FOLLOWING);
    const answerMares = () =>
      server.use(
        http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
        http.post('*/api/v1/studs/:sireId/bookings', async () => {
          await delay(80);
          return refuse(409, 'mareHasPendingRequest');
        })
      );
    const breedButton = () => screen.findByRole('button', { name: /^Breed · / });
    const mares = () => screen.findByLabelText('Choose one of your mares');

    it('beside the book the mare list and every refusal stand above the buttons', async () => {
      openPage({ horses: [stallion, lullaby] });
      answerMares();
      const buy = answerBuy(() => refuse(409, 'priceChanged'));
      buy.release();
      await findRing();
      fireEvent.click(buyButton()!);
      expect(isAboveBuy(await within(ring()).findByRole('alert'))).toBe(true);

      await userEvent.click(await breedButton());
      expect(isAboveBuy(await mares())).toBe(true);
      await userEvent.selectOptions(await mares(), '11');
      fireEvent.click(row('Ivory Lullaby'));
      const words = await screen.findByText(/The breeding to Midnight Sovereign did not go ahead/);
      expect(inRing()).toBe('Ivory Lullaby');
      expect(isAboveBuy(words)).toBe(true);
    });

    it('the keyboard goes to a list that a key opened above the button', async () => {
      openPage({ horses: [stallion, lullaby] });
      answerMares();
      await findRing();
      (await breedButton()).focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(async () => expect(await mares()).toHaveFocus());
    });

    it("in the phone's window they stay under the buttons", async () => {
      isWide = false;
      openPage({ horses: [stallion, lullaby] });
      answerMares();
      await screen.findByRole('list', { name: 'Horses' });
      fireEvent.click(row('Midnight Sovereign'));
      await userEvent.click(await breedButton());
      expect(isAboveBuy(await mares())).toBe(false);
    });
  });
});
