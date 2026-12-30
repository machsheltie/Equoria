/**
 * The horse in the ring (Equoria-aqxv4.6, Q-DESK-1251 A): the real panel, hooks and API
 * client; only the network is answered here, in the server's own shapes.
 */
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useStarHorse } from '@/hooks/api/useHorseShortlist';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { RingWindow } from '../RingWindow';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

const beauty = saleHorse({ name: 'Elegant Beauty' });

/** The catalog's search holds the horses; the panel shows the first, as the page will. */
function Ring({ chosen = 0, isPhone = false }: { chosen?: number; isPhone?: boolean }) {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const { onStar, trouble } = useStarHorse();
  const [bought, setBought] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(true);
  const horse = data?.horses[chosen];
  const ring = horse && {
    horse,
    isStarred: horse.isShortlisted === true,
    onStar,
    starTrouble: trouble,
    onPurchased: (name: string) => setBought((before) => [...before, name]),
  };
  return (
    <>
      {ring && !isPhone && <RingPanel {...ring} />}
      {ring && isPhone && isOpen && <RingWindow {...ring} onClose={() => setIsOpen(false)} />}
      <output data-testid="bought">{bought.join(', ')}</output>
    </>
  );
}

async function openRing(horses: MarketplaceSearchHorse[], money = 10_000, isPhone = false) {
  answerSearch({ horses });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = (chosen: number) => (
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter>
          <Ring chosen={chosen} isPhone={isPhone} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(page(0));
  await screen.findByRole('heading', { name: horses[0].name });
  return { user: userEvent.setup(), choose: (chosen: number) => rerender(page(chosen)) };
}

type Refusal = { status: number; body: object };
const refusal = (status: number, code?: string, data?: object): Refusal => ({
  status,
  body: { success: false, message: 'server words', ...(code && { code }), ...(data && { data }) },
});

/** Answers purchases in turn; what was sent is kept. */
function answerBuying(...refusals: Refusal[]) {
  const sent: { horseId: string; body: unknown }[] = [];
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request, params }) => {
      sent.push({ horseId: String(params.horseId), body: await request.json() });
      await delay(30);
      const refused = refusals.shift();
      if (refused) return HttpResponse.json(refused.body, { status: refused.status });
      return HttpResponse.json({
        success: true,
        data: {
          horseName: 'Elegant Beauty',
          salePrice: 3250,
          sellerUsername: 'Alder Hollow',
          saleId: 1,
          newBalance: 6750,
        },
      });
    })
  );
  return sent;
}

const buyButton = () => screen.getByRole('button', { name: /^Buy for/ });

describe('the horse in the ring', () => {
  it('says who it is, whose it is and where to read more', async () => {
    await openRing([
      {
        ...beauty,
        revealedTraits: { positive: ['curiousMind'], negative: [] },
        traitLabels: { curiousMind: 'Curious' },
      },
    ]);
    const ring = within(screen.getByRole('region', { name: 'In the ring' }));
    expect(ring.getByRole('img', { name: 'Elegant Beauty' })).toBeInTheDocument();
    expect(ring.getByText('American Saddlebred · 7 years · Mare')).toBeInTheDocument();
    expect(ring.getByText('Red Chestnut · #100003')).toBeInTheDocument();
    expect(ring.getByRole('link', { name: 'Alder Hollow' })).toHaveAttribute(
      'href',
      '/players/Alder%20Hollow'
    );
    expect(ring.getByText('By Mist Flight out of Desert Fire')).toBeInTheDocument();
    expect(ring.getByText('Revealed trait · Curious')).toBeInTheDocument();
    expect(ring.getByRole('link', { name: 'Horse details' })).toHaveAttribute(
      'href',
      '/horses/100003'
    );
  });

  it('leaves out the lines a store horse has nothing for, and says when it is not listed', async () => {
    await openRing([{ ...beauty, sire: null, dam: null, sale: null }]);
    expect(screen.queryByText(/out of/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Revealed trait/)).not.toBeInTheDocument();
    expect(screen.getByText('Unlisted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
  });

  it('says a portrait is pending when the picture cannot be drawn', async () => {
    await openRing([beauty]);
    fireEvent.error(screen.getByRole('img', { name: 'Elegant Beauty' }));
    expect(screen.getByText('Portrait pending · Red Chestnut')).toBeInTheDocument();
  });

  it("marks the player's own horse, with nothing to buy or star", async () => {
    await openRing([{ ...beauty, isOwnHorse: true }]);
    expect(screen.getByText('Your horse')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buy|shortlist/ })).not.toBeInTheDocument();
  });
});

describe('buying', () => {
  it('buys nothing at 3,250 when the price is 3,600 now, and the button then says 3,600', async () => {
    const sent = answerBuying(refusal(409, 'priceChanged', { currentPrice: 3600 }));
    const { user } = await openRing([beauty]);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    await user.click(buyButton());
    expect(await screen.findByText(/The price changed/)).toBeInTheDocument();
    expect(buyButton()).toHaveTextContent('Buy for 3,600 EQ');
    expect(buyButton()).toHaveFocus();
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.getByTestId('bought')).toBeEmptyDOMElement();

    await user.click(buyButton());
    await waitFor(() => expect(screen.getByTestId('bought')).toHaveTextContent('Elegant Beauty'));
    expect(sent.map(({ body }) => body)).toEqual([
      { price: 3250, color: 'Red Chestnut' },
      { price: 3600, color: 'Red Chestnut' },
    ]);
  });

  it('pays once for two presses in one moment, and then the horse is theirs', async () => {
    const sent = answerBuying();
    await openRing([beauty]);
    const button = buyButton();
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    fireEvent.click(button);
    expect(await screen.findByText('Your horse')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(screen.getByTestId('bought')).toHaveTextContent(/^Elegant Beauty$/);
    expect(screen.queryByRole('button', { name: /^Buy for/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Elegant Beauty' })).toHaveFocus();
  });

  it('pays once when the player looks at another horse and comes back while it is bought', async () => {
    const sent = answerBuying();
    const other = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: { price: 3250 } });
    const { choose } = await openRing([beauty, other]);
    fireEvent.click(buyButton());
    choose(1);
    expect(screen.getByRole('heading', { name: 'Ivory Lullaby' })).toBeInTheDocument();
    choose(0);
    fireEvent.click(buyButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    await delay(80);
    expect(sent).toHaveLength(1);
  });

  it('gives the button back when the horse was sold, and says so', async () => {
    answerBuying(refusal(409));
    const { user } = await openRing([beauty]);
    await user.click(buyButton());
    expect(await screen.findByText(/It may already be sold/)).toBeInTheDocument();
    expect(screen.queryByText('server words')).not.toBeInTheDocument();
    expect(buyButton()).toHaveFocus();
    expect(buyButton()).not.toHaveAttribute('aria-disabled');
  });

  it('keeps the price on a button the player cannot afford, and sends nothing', async () => {
    const sent = answerBuying();
    const { user } = await openRing([beauty], 3249);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(buyButton()).toHaveAccessibleDescription(/not have enough EQ/);
    await user.click(buyButton());
    await delay(50);
    expect(sent).toHaveLength(0);
  });

  it('shows the color a horse has now when it changed, and buys that one next', async () => {
    const sent = answerBuying(refusal(409, 'colorChanged'));
    const { user } = await openRing([beauty]);
    answerSearch((query) => ({
      horses: [query.get('horseId') ? { ...beauty, color: 'Liver Chestnut' } : beauty],
    }));
    await user.click(buyButton());
    expect(await screen.findByText('Liver Chestnut · #100003')).toBeInTheDocument();
    await user.click(buyButton());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toEqual({ price: 3250, color: 'Liver Chestnut' });
  });

  it('forgets a refusal when another horse comes into the ring', async () => {
    answerBuying(refusal(409, 'priceChanged', { currentPrice: 3600 }));
    const other = saleHorse({ id: 100005, name: 'Ivory Lullaby', sale: { price: 3250 } });
    const { user, choose } = await openRing([beauty, other]);
    await user.click(buyButton());
    await screen.findByText(/The price changed/);
    choose(1);
    expect(buyButton()).toHaveTextContent('Buy for 3,250 EQ');
    expect(screen.queryByText(/The price changed/)).not.toBeInTheDocument();
  });
});

describe('a stallion at stud', () => {
  const stallion = saleHorse({
    name: 'Midnight Sovereign',
    sex: 'Stallion',
    sale: null,
    stud: { mode: 'private', fee: 500 },
  });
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

  function answerStud(status = 200) {
    const sent: { path: string; body: unknown }[] = [];
    const answer = async ({ request }: { request: Request }) => {
      sent.push({ path: new URL(request.url).pathname, body: await request.json() });
      await delay(30);
      return HttpResponse.json(
        status === 200 ? { success: true, data: { requestId: 1 } } : { success: false },
        { status }
      );
    };
    server.use(
      http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
      http.post('*/api/v1/studs/:sireId/requests', answer),
      http.post('*/api/v1/studs/:sireId/bookings', answer),
      http.post('*/api/v1/horses/foals', answer)
    );
    return sent;
  }

  it('names the fee on a short button, and choosing the mare asks once', async () => {
    const sent = answerStud();
    const { user } = await openRing([stallion]);
    await user.click(screen.getByRole('button', { name: 'Request · 500 EQ' }));
    const list = await screen.findByLabelText('Choose one of your mares');
    fireEvent.change(list, { target: { value: '11' } });
    fireEvent.change(list, { target: { value: '11' } });
    expect(await screen.findByText('Your request for Wren is with Alder Hollow.')).toBeVisible();
    expect(sent).toEqual([
      { path: '/api/v1/studs/100003/requests', body: { damId: 11, expectedStudFee: 500 } },
    ]);
  });

  it('gives the mare list back with the keyboard after a refusal', async () => {
    answerStud(409);
    const { user } = await openRing([{ ...stallion, stud: { mode: 'public', fee: 500 } }]);
    await user.click(screen.getByRole('button', { name: 'Breed · 500 EQ' }));
    const list = await screen.findByLabelText('Choose one of your mares');
    await user.selectOptions(list, '11');
    // A browser takes the keyboard's place from a disabled list; jsdom does not.
    await waitFor(() => expect(list).toBeDisabled());
    act(() => {
      // By way of a link, because jsdom ignores blur() on a disabled list.
      const link = screen.getByRole('link', { name: 'Horse details' });
      link.focus();
      link.blur();
    });
    expect(document.body).toHaveFocus();
    expect(await screen.findByText(/stud terms or your mare changed/)).toBeInTheDocument();
    expect(list).toBeEnabled();
    expect(list).toHaveFocus();
  });

  it('puts the keyboard on the mare once she is accepted', async () => {
    answerStud();
    const { user } = await openRing([stallion]);
    await user.click(screen.getByRole('button', { name: 'Request · 500 EQ' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Open Wren' })).toHaveFocus());
  });

  it("keeps the horse page's words for the player's own stallion, free", async () => {
    const sent = answerStud();
    const { user } = await openRing([{ ...stallion, isOwnHorse: true }]);
    await user.click(screen.getByRole('button', { name: 'Breed to Midnight Sovereign' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
    await waitFor(() =>
      expect(sent).toEqual([{ path: '/api/v1/horses/foals', body: { sireId: 100003, damId: 11 } }])
    );
  });
});

describe('the star', () => {
  function answerStars(status = 200) {
    const sent: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const answer = async ({ request, params }: { request: Request; params: object }) => {
      sent.push(`${request.method} ${(params as { horseId: string }).horseId}`);
      await held;
      return HttpResponse.json(
        status === 200
          ? { success: true, data: { horseId: 100003, isShortlisted: request.method === 'PUT' } }
          : { success: false, message: 'server words' },
        { status }
      );
    };
    server.use(
      http.put('*/api/v1/marketplace/shortlist/:horseId', answer),
      http.delete('*/api/v1/marketplace/shortlist/:horseId', answer)
    );
    return { sent, release };
  }

  it('marks at once, sends one request for a double press, and can be taken away again', async () => {
    const { sent, release } = answerStars();
    const { user } = await openRing([beauty]);
    await user.dblClick(screen.getByRole('button', { name: 'Add to shortlist' }));
    expect(await screen.findByRole('button', { name: 'Remove from shortlist' })).toHaveFocus();
    release();
    await waitFor(() => expect(sent).toEqual(['PUT 100003']));
    await delay(50);
    await user.click(screen.getByRole('button', { name: 'Remove from shortlist' }));
    expect(await screen.findByRole('button', { name: 'Add to shortlist' })).toBeInTheDocument();
    await waitFor(() => expect(sent).toEqual(['PUT 100003', 'DELETE 100003']));
  });

  it('goes back with a message when the server refuses', async () => {
    const { release } = answerStars(404);
    const { user } = await openRing([beauty]);
    await user.click(screen.getByRole('button', { name: 'Add to shortlist' }));
    expect(await screen.findByRole('button', { name: 'Remove from shortlist' })).toBeVisible();
    release();
    expect(await screen.findByRole('button', { name: 'Add to shortlist' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Elegant Beauty was not added to your shortlist. That horse could not be found.'
    );
  });
});

describe('on a phone', () => {
  it('opens as a window, "In the ring", that Close shuts', async () => {
    const { user } = await openRing([beauty], 10_000, true);
    const ring = within(await screen.findByRole('dialog', { name: 'In the ring' }));
    expect(ring.getByRole('heading', { name: 'Elegant Beauty', level: 3 })).toBeInTheDocument();
    expect(ring.getByRole('button', { name: 'Buy for 3,250 EQ' })).toBeInTheDocument();
    await user.click(ring.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
