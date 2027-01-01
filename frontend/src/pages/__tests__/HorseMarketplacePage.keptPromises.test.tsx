/**
 * What the Marketplace promised before it became the Sale Catalog, held on the real page
 * (Equoria-aqxv4.7, Q-DESK-1251 A). Each case names the bead or ruling it came with. The app's
 * own hooks and API client; only the network is answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerSearch,
  asked,
  lastAsked,
  lineOf,
  saleHorse,
} from '@/components/marketplace/__tests__/saleCatalogHarness';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseMarketplacePage from '../HorseMarketplacePage';

const clients: QueryClient[] = [];
beforeEach(() => {
  const plain = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...plain(query),
    matches: query === '(min-width: 60em)',
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const none = { horses: [], pagination: { page: 1, limit: 30, total: 0, totalPages: 0 } };
  server.use(
    http.get('*/api/v1/marketplace/shortlist', () =>
      HttpResponse.json({ success: true, data: none })
    )
  );
});
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
});

const Address = () => <span data-testid="address">{useLocation().search}</span>;

function openPage(address = '', money = 10_000) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter initialEntries={[`/marketplace/horses${address}`]}>
          <Address />
          <HorseMarketplacePage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { client, user: userEvent.setup() };
}

const findRing = () => screen.findByRole('region', { name: 'In the ring' });
const inRing = async () => within(await findRing());
const buyButton = () => screen.getByRole('button', { name: /^Buy for/ });
/** Buy lets no pointer press it in the half second after it came (useFreshPress). */
const buyHasRested = () => act(() => delay(550));
/** Long enough after new terms were shown that a press is a new one. */
const lookFirst = () => act(() => delay(600));

describe('the search', () => {
  it('a saved link opens its search, and new words are written to the link (843)', async () => {
    answerSearch({ horses: [] });
    const { user } = openPage('?name=Storm&forSale=0');
    const box = await screen.findByLabelText('Horse name or number');
    expect(box).toHaveValue('Storm');
    await waitFor(() => expect(lastAsked()?.get('name')).toBe('Storm'));
    expect(lastAsked().get('forSale')).toBe('false');
    await user.clear(box);
    await user.type(box, 'Dawn');
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent('find=Dawn'));
  });

  it('starts with sale and stud, and All horses asks for every horse (BF-02)', async () => {
    answerSearch({ horses: [saleHorse()] });
    const { user } = openPage();
    await findRing();
    expect(lastAsked().get('forSale')).toBe('true');
    expect(lastAsked().get('atStud')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'All horses' }));
    await waitFor(() => expect(lastAsked().get('forSale')).toBe('false'));
    expect(lastAsked().get('atStud')).toBe('false');
  });

  it('names EQ at every price and fee (919)', async () => {
    answerSearch();
    const { user } = openPage();
    await user.click(await screen.findByRole('button', { name: 'More filters' }));
    const refine = within(await screen.findByRole('dialog'));
    for (const label of ['Min. sale price', 'Max. sale price', 'Min. stud fee', 'Max. stud fee']) {
      expect(refine.getByRole('textbox', { name: `${label} EQ` })).toBeInTheDocument();
    }
  });

  it('offers every coat color the server lists, and asks for the one chosen with the other limits (merxy)', async () => {
    answerSearch();
    server.use(
      http.get('*/api/v1/marketplace/colors', () =>
        HttpResponse.json({ success: true, data: ['Bay', 'Dark Bay', 'Steel Gray'] })
      )
    );
    const { user } = openPage();
    await user.click(await screen.findByRole('button', { name: 'More filters' }));
    const refine = within(await screen.findByRole('dialog'));
    const color = refine.getByRole('combobox', { name: 'Coat color' });
    await within(color).findByRole('option', { name: 'Steel Gray' });
    const [, ...colors] = within(color).getAllByRole('option');
    expect(colors.map(({ textContent }) => textContent)).toEqual(['Bay', 'Dark Bay', 'Steel Gray']);
    await user.selectOptions(color, 'Steel Gray');
    await user.type(refine.getByRole('textbox', { name: 'Min. stud fee EQ' }), '100');
    await user.type(refine.getByRole('textbox', { name: 'Max. sale price EQ' }), '5000');
    await user.click(refine.getByRole('button', { name: 'See horses' }));
    await waitFor(() => expect(lastAsked().get('color')).toBe('Steel Gray'));
    expect(lastAsked().get('minStudFee')).toBe('100');
    expect(lastAsked().get('maxPrice')).toBe('5000');
  });

  it('says neither "no horses" nor the server’s words when the book cannot be read', async () => {
    answerSearch();
    server.use(
      http.get('*/api/v1/marketplace/search', () =>
        HttpResponse.json({ status: 'error', message: 'market boom detail' }, { status: 500 })
      )
    );
    openPage();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/No horses match/)).not.toBeInTheDocument();
    expect(screen.queryByText(/market boom/)).not.toBeInTheDocument();
  });

  it('does not say "no horses" while the book is still being read', async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    answerSearch(async () => {
      await held;
      return { horses: [] };
    });
    openPage();
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.queryByText(/No horses match/)).not.toBeInTheDocument();
    answer();
    expect(await screen.findByText(/No horses match/)).toBeInTheDocument();
  });
});

describe('the horse in the ring', () => {
  it('reads an old answer without trait names as words, never as the stored name', async () => {
    answerSearch({
      horses: [
        saleHorse({
          revealedTraits: { positive: ['trustBuilding'], negative: ['skittishAtGates'] },
        }),
      ],
    });
    openPage();
    const ring = await findRing();
    expect(ring).toHaveTextContent(/trust building/i);
    expect(ring).toHaveTextContent(/skittish at gates/i);
    expect(ring).not.toHaveTextContent(/trustBuilding|skittishAtGates/);
  });

  it('leads to its own page and its owner’s', async () => {
    answerSearch({ horses: [saleHorse({ id: 31, owner: { username: 'keeper' } })] });
    openPage();
    const ring = await inRing();
    expect(ring.getByRole('link', { name: 'Horse details' })).toHaveAttribute('href', '/horses/31');
    expect(ring.getByRole('link', { name: 'keeper' })).toHaveAttribute('href', '/players/keeper');
  });
});

describe('Buy', () => {
  const mare = saleHorse({ id: 77, name: 'Nimbus', color: 'Golden Bay', sale: { price: 400 } });
  const sentence =
    'This horse has changed color since you opened it, so take another look before you buy.';
  let now: MarketplaceSearchHorse;
  let isDown: boolean;
  let sent: unknown[];

  beforeEach(() => {
    now = mare;
    isDown = false;
    sent = [];
    answerSearch((query) => {
      const color = query.get('color');
      return { horses: now.sale && (!color || color === now.color) ? [now] : [] };
    });
    server.use(
      http.get('*/api/v1/marketplace/search', () =>
        isDown ? HttpResponse.json({}, { status: 400 }) : undefined
      ),
      http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
        const body = (await request.json()) as { color: string | null };
        sent.push(body);
        if (body.color !== now.color) {
          return HttpResponse.json(
            { success: false, message: 'Server words', code: 'colorChanged' },
            { status: 409 }
          );
        }
        return HttpResponse.json({
          success: true,
          data: {
            horseName: 'Nimbus',
            salePrice: 400,
            sellerUsername: 'Alder Hollow',
            saleId: 1,
            newBalance: 600,
          },
        });
      })
    );
  });

  it('is one press at the price on it, with no second question (ga4l, wmjc0)', async () => {
    const { user } = openPage();
    await findRing();
    expect(buyButton()).toHaveTextContent('Buy for 400 EQ');
    await buyHasRested();
    await user.click(buyButton());
    expect(await screen.findByTestId('cinematic-moment-subtitle')).toHaveTextContent(
      'Nimbus is now in your stable!'
    );
    expect(sent).toEqual([{ price: 400, color: 'Golden Bay' }]);
    expect(screen.queryByText(/confirm/i)).not.toBeInTheDocument();
  });

  it('sends nothing for a player with too little EQ, and says why (ga4l)', async () => {
    const { user } = openPage('', 399);
    await findRing();
    expect(buyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(buyButton()).toHaveAccessibleDescription(/not have enough EQ/);
    await buyHasRested();
    await user.click(buyButton());
    await act(() => delay(60));
    expect(sent).toEqual([]);
  });

  it('sends null for a horse shown without a color', async () => {
    now = { ...mare, color: null };
    const { user } = openPage();
    await findRing();
    await buyHasRested();
    await user.click(buyButton());
    await waitFor(() => expect(sent).toEqual([{ price: 400, color: null }]));
  });

  // With a color picked in the search, the changed horse is no longer in the book.
  it.each(['', '?color=Golden+Bay'])(
    'shows a changed color, and buys that one on the next press: "%s" (1270)',
    async (address) => {
      const { user } = openPage(address);
      await findRing();
      now = { ...mare, color: 'Copper Bay' };
      await buyHasRested();
      await user.click(buyButton());
      const ring = await inRing();
      expect(await ring.findByText(lineOf('Copper Bay · #77'))).toBeInTheDocument();
      expect(ring.getByRole('alert')).toHaveTextContent(sentence);
      await lookFirst();
      await user.click(buyButton());
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]).toEqual({ price: 400, color: 'Copper Bay' });
    }
  );

  it('reads a changed horse again on the next press when the first read failed', async () => {
    const { user } = openPage();
    const ring = await inRing();
    now = { ...mare, color: 'Copper Bay' };
    isDown = true;
    await buyHasRested();
    await user.click(buyButton());
    expect(await ring.findByRole('alert')).toHaveTextContent(sentence);
    expect(ring.getByText(lineOf('Golden Bay · #77'))).toBeInTheDocument();
    isDown = false;
    await waitFor(() => expect(buyButton()).not.toHaveAttribute('aria-disabled'));
    await lookFirst();
    await user.click(buyButton());
    expect(await ring.findByText(lineOf('Copper Bay · #77'))).toBeInTheDocument();
    expect(sent).toEqual([
      { price: 400, color: 'Golden Bay' },
      { price: 400, color: 'Golden Bay' },
    ]);
  });

  it('never buys the old color of a horse who is off sale by then', async () => {
    const { user } = openPage();
    const ring = await inRing();
    now = { ...mare, color: 'Copper Bay', sale: null };
    await buyHasRested();
    await user.click(buyButton());
    expect(await ring.findByRole('alert')).toBeInTheDocument();
    expect(ring.getByRole('heading', { name: 'Nimbus' })).toBeInTheDocument();
    expect(screen.queryByTestId('cinematic-moment-subtitle')).not.toBeInTheDocument();
    expect(sent).toEqual([{ price: 400, color: 'Golden Bay' }]);
  });

  it.each([
    ['another price', { sale: { price: 300 } }],
    ['another color', { color: 'Copper Bay' }],
  ])('is not pressed by a press that began before a read brought %s', async (_, change) => {
    const { client } = openPage();
    await findRing();
    await buyHasRested();
    fireEvent.pointerDown(buyButton(), { pointerType: 'mouse', button: 0, buttons: 1 });
    now = { ...mare, ...change };
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    const shown = 'sale' in change ? 'Buy for 300 EQ' : lineOf('Copper Bay · #77');
    expect(await (await inRing()).findByText(shown)).toBeInTheDocument();
    await lookFirst();
    fireEvent.click(buyButton(), { detail: 1 });
    await act(() => delay(60));
    expect(sent).toEqual([]);
  });
});

describe('the sale books', () => {
  const past = (id: number, horseName: string) => ({
    id,
    horseId: id,
    horseName,
    breedName: 'Arabian',
    imageUrl: null,
    salePrice: 1000,
    soldAt: '2026-04-01T12:00:00Z',
    type: 'sold',
    counterparty: 'Clove Creek',
  });

  it.each([
    ['My listings', 'my-listings'],
    ['Sales book', 'history'],
  ])('%s says nothing in the server’s words when it cannot be read (l22ki)', async (name, path) => {
    answerSearch();
    server.use(
      http.get(`*/api/v1/marketplace/${path}`, () =>
        HttpResponse.json({ status: 'error', message: 'boom detail' }, { status: 500 })
      )
    );
    const { user } = openPage();
    await user.click(await screen.findByRole('button', { name }));
    const book = within(await screen.findByRole('dialog'));
    expect(await book.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(book.queryByText(/boom detail/)).not.toBeInTheDocument();
  });

  it('keeps the sales shown when older ones cannot be read, and asks for those again (1199)', async () => {
    answerSearch();
    const cursors: (string | null)[] = [];
    let isDown = true;
    server.use(
      http.get('*/api/v1/marketplace/history', ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        if (cursor && isDown) {
          return HttpResponse.json({ success: false, message: 'exploded' }, { status: 500 });
        }
        return HttpResponse.json({
          success: true,
          data: cursor ? [past(1, 'Oldest')] : [past(2, 'Newest')],
          pageInfo: { nextCursor: cursor ? null : 'older', hasMore: !cursor },
        });
      })
    );
    const { user } = openPage();
    await user.click(await screen.findByRole('button', { name: 'Sales book' }));
    await user.click(await screen.findByRole('button', { name: 'Show older sales' }));
    const book = within(screen.getByRole('dialog'));
    expect(await book.findByRole('alert')).not.toHaveTextContent('exploded');
    expect(book.getByText('Newest')).toBeInTheDocument();
    isDown = false;
    await user.click(book.getByRole('button', { name: 'Show older sales' }));
    expect(await book.findByText('Oldest')).toBeInTheDocument();
    expect(book.getAllByText('Newest')).toHaveLength(1);
    expect(book.queryByRole('alert')).not.toBeInTheDocument();
    expect(book.queryByRole('button', { name: 'Show older sales' })).not.toBeInTheDocument();
    expect(cursors).toEqual([null, 'older', 'older']);
  });

  it('keeps the sales when only a new look at them fails', async () => {
    answerSearch();
    let isDown = false;
    let reads = 0;
    server.use(
      http.get('*/api/v1/marketplace/history', () => {
        reads += 1;
        if (isDown) return HttpResponse.json({ success: false }, { status: 500 });
        const pageInfo = { nextCursor: null, hasMore: false };
        return HttpResponse.json({ success: true, data: [past(2, 'Newest')], pageInfo });
      })
    );
    const { user, client } = openPage();
    await user.click(await screen.findByRole('button', { name: 'Sales book' }));
    await screen.findByText('Newest');
    expect(screen.queryByRole('button', { name: 'Show older sales' })).not.toBeInTheDocument();
    isDown = true;
    await act(() => client.invalidateQueries({ queryKey: ['marketplace'] }));
    await waitFor(() => expect(reads).toBe(2));
    await act(() => delay(60));
    expect(screen.getByText('Newest')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
