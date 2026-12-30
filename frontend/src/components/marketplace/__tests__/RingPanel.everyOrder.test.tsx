/**
 * Many long orders of reads, refusals and changes of one horse on sale (Equoria-gt5pt): two
 * pages of the catalog, the shortlist, a visit to the horse's page and the ring's own lookup
 * are asked at any time, and are answered late, in any order, not at all, or after they were
 * dropped.
 *
 * The rule the ring is held to: of everything answered since the first refusal, what was asked
 * last says whether there is a Buy button, and a refusal beats everything asked before it.
 *
 * Every order is a ring of its own, and many of them take their steps together. The real
 * panel, hooks, API client and query client; only the browser's `fetch` is answered here.
 */
import { useEffect, useRef, useState } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteRefusal } from '@/hooks/api/saleNews';
import { useHorseShortlist } from '@/hooks/api/useHorseShortlist';
import { useSaleNow } from '@/hooks/api/useLeftPurchase';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useHorseVisit } from '@/hooks/api/useStuds';
import type { ApiError, MarketplaceSearchHorse } from '@/lib/api-client';
import { createAppQueryClient } from '@/lib/queryClient';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { saleHorse } from './saleCatalogHarness';

const plays = 240;
const turns = 24;
/** So many rings are drawn at once. */
const atOnce = 40;

interface Request {
  asked: number;
  /** What the server knew when it was asked. */
  price: number | null;
  what: 'catalog' | 'shortlist' | 'visit' | 'lookup' | 'buy';
  answer: (_response: Response) => void;
}

/** One horse, what the server knows of it, and what the player may know. */
interface Sale {
  id: number;
  client: QueryClient;
  price: number | null;
  requests: Request[];
  /** The newest thing known, by the rule. */
  known: { asked: number; isForSale: boolean };
  said: string[];
  wrong?: string;
  isOtherPage: boolean;
  /** Whether a horse off sale also leaves the catalog's page, which then says nothing of it. */
  isLeaving: boolean;
  turnPage: (_isOther: boolean) => void;
}

let asked = 0;
const later = () => (asked += 1);

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const rowOf = ({ id }: Sale, price: number | null) =>
  saleHorse({ id, sale: price === null ? null : { price } });

function answerOf(sale: Sale, { what, price }: Request) {
  if (what === 'visit') {
    const { name, breed, age, sex, owner } = rowOf(sale, price);
    const more = { colorName: 'Red Chestnut', stud: null, isOwn: false };
    const forSale = { forSale: price !== null, salePrice: price };
    const data = { id: sale.id, name, breed, age, sex, owner, ...more, ...forSale };
    return json(200, { success: true, data });
  }
  const isGone = what === 'catalog' && price === null && sale.isLeaving;
  const horses = isGone ? [] : [rowOf(sale, price)];
  const pagination = { page: 1, limit: 30, total: horses.length, totalPages: 1 };
  return json(200, { success: true, data: { horses, pagination } });
}

/** Whether that answer says anything of the horse. */
const saysAnything = (sale: Sale, { what, price }: Request) =>
  !(what === 'catalog' && price === null && sale.isLeaving);

function learn(sale: Sale, when: number, isForSale: boolean) {
  if (when > sale.known.asked) sale.known = { asked: when, isForSale };
}

function Ring({ sale }: { sale: Sale }) {
  const [isOther, setIsOther] = useState(false);
  useEffect(() => {
    sale.turnPage = setIsOther;
  }, [sale]);
  const { data } = useSaleCatalog({ forSale: true, atStud: isOther, horseId: sale.id });
  useHorseShortlist(sale.id);
  useHorseVisit(sale.id);
  const { sale: onItsPage } = useSaleNow(sale.id);
  const kept = useRef<MarketplaceSearchHorse>(undefined);
  // A horse that leaves the page stays in the ring, as on the Sale Catalog.
  const horse = data?.horses[0] ?? kept.current;
  useEffect(() => {
    kept.current = horse;
  }, [horse]);
  return (
    <div data-page={onItsPage === undefined ? 'nothing new' : onItsPage ? 'for sale' : 'gone'}>
      {horse && (
        <RingPanel horse={horse} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
      )}
    </div>
  );
}

const settles = () =>
  act(async () => {
    for (let round = 0; round < 3; round += 1) {
      for (let turn = 0; turn < 5; turn += 1) await new Promise((done) => setImmediate(done));
      await new Promise((done) => setTimeout(done, 0));
    }
  });

/** The same numbers every time (mulberry32). */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % sides;
  };
}

const buyIn = (ring: Element) =>
  [...ring.querySelectorAll('button')].find(({ textContent }) =>
    textContent?.startsWith('Buy for')
  );

/** A stallion's booking was refused: nothing is said of his sale, and he is looked up. */
function refuseBooking(sale: Sale) {
  sale.known.asked = later();
  const shown = rowOf(sale, sale.known.isForSale ? 3250 : null);
  noteRefusal(sale.client, sale.id, 'stud', { statusCode: 409 } as ApiError, shown);
}

/** What can happen now, by its name. */
function open(sale: Sale, ring: Element): [string, () => void][] {
  const { client, requests } = sale;
  const isBuying = requests.some(({ what }) => what === 'buy');
  const again = (name: string, queryKey: unknown[]): [string, () => void] => [
    `${name} asked again`,
    () => void client.invalidateQueries({ queryKey }),
  ];
  const buy = buyIn(ring);
  const can: [string, () => void][] = [
    [sale.price === null ? 'listed' : 'sold', () => (sale.price = sale.price ? null : 3250)],
    ['the price changes', () => (sale.price = sale.price === 3250 ? 3600 : 3250)],
    again('the catalog', ['marketplace', 'search']),
    again('the shortlist', ['marketplace', 'shortlist']),
    again('the visit', ['horses', sale.id, 'visit']),
    ['every read is dropped', () => void client.cancelQueries()],
    [
      'another page',
      () => {
        sale.isOtherPage = !sale.isOtherPage;
        sale.turnPage(sale.isOtherPage);
      },
    ],
    ['a booking is refused', () => refuseBooking(sale)],
  ];
  if (buy && !isBuying) can.push(['Buy is pressed', () => void fireEvent.click(buy)]);
  for (const request of requests) {
    const settle = (response: Response) => {
      requests.splice(requests.indexOf(request), 1);
      request.answer(response);
    };
    const name = `${request.what} ${request.asked}`;
    if (request.what === 'buy') {
      can.push([`${name} refused`, () => refuseBuying(sale, settle, request)]);
      continue;
    }
    can.push(
      [
        `${name} answered`,
        () => {
          if (saysAnything(sale, request)) learn(sale, request.asked, request.price !== null);
          settle(answerOf(sale, request));
        },
      ],
      [`${name} fails`, () => settle(json(500, { success: false, message: 'fault' }))]
    );
  }
  return can;
}

/** As buyHorseController.mjs refuses; the horse is never sold to this player. */
function refuseBuying(sale: Sale, settle: (_response: Response) => void, { price }: Request) {
  sale.known.asked = later();
  const refuse = (status: number, code?: string, data?: object) =>
    settle(json(status, { success: false, message: 'server words', code, data }));
  if (sale.price === null) {
    sale.known.isForSale = false;
    refuse(400, 'notForSale');
  } else if (sale.price !== price) refuse(409, 'priceChanged', { currentPrice: sale.price });
  else refuse(409);
}

/** Plays them all together, and says where a ring differed from the rule. */
async function playAll(first: number) {
  const sales = Array.from({ length: atOnce }, (_sale, index): Sale => {
    const client = createAppQueryClient();
    client.setDefaultOptions({ queries: { retry: false } });
    return {
      id: first + index + 1,
      client,
      price: 3250,
      requests: [],
      known: { asked: 0, isForSale: true },
      said: [],
      isOtherPage: false,
      isLeaving: index % 2 === 1,
      turnPage: () => {},
    };
  });
  let isPlaying = false;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const { pathname, searchParams } = url;
    if (pathname.includes('csrf')) return Promise.resolve(json(200, { csrfToken: 'x' }));
    const isShortlist = pathname.endsWith('/shortlist');
    const number = isShortlist
      ? searchParams.get('page')
      : (searchParams.get('horseId') ?? /\/(\d+)(\/visit)?$/.exec(pathname)?.[1]);
    const sale = sales.find(({ id }) => id === Number(number));
    // The player's profile and the like.
    if (!sale) return Promise.resolve(json(404, { success: false, message: 'none' }));
    const isBuying = pathname.includes('/buy/');
    const reading = searchParams.has('limit') ? 'catalog' : 'lookup';
    const what = isBuying
      ? 'buy'
      : isShortlist
        ? 'shortlist'
        : pathname.endsWith('/visit')
          ? 'visit'
          : reading;
    const price = isBuying
      ? (JSON.parse(String(init?.body)) as { price: number }).price
      : sale.price;
    return new Promise<Response>((answer) => {
      const request = { asked: later(), price, what, answer } as Request;
      if (isPlaying || isBuying) sale.requests.push(request);
      else answer(answerOf(sale, request));
    });
  });
  const { container, unmount } = render(
    <MockAuthProvider userOverrides={{ money: 10_000 }}>
      <MemoryRouter>
        {sales.map((sale) => (
          <QueryClientProvider key={sale.id} client={sale.client}>
            <Ring sale={sale} />
          </QueryClientProvider>
        ))}
      </MemoryRouter>
    </MockAuthProvider>
  );
  const rings = [...container.children];
  await waitFor(() => expect(rings.every((ring) => buyIn(ring))).toBe(true));
  await settles();

  // A read of each kind is under way when the first refusal comes, of a booking or of a
  // purchase. Some are sold just then.
  isPlaying = true;
  act(() => sales.forEach(({ client }) => void client.invalidateQueries()));
  await settles();
  const isFirstBuying = (index: number) => index % 8 > 3;
  act(() => sales.forEach((_sale, index) => isFirstBuying(index) && buyIn(rings[index])!.click()));
  await settles();
  act(() =>
    sales.forEach((sale, index) => {
      if (!isFirstBuying(index)) refuseBooking(sale);
      else open(sale, rings[index]).find(([name]) => name.startsWith('buy'))![1]();
    })
  );
  await settles();
  sales.forEach((sale, index) => {
    if (index % 4 > 1) sale.price = null;
  });

  const rolls = sales.map(({ id }) => dice(id));
  const seen = { gone: 0, 'for sale': 0 };
  for (let turn = 0; turn < turns; turn += 1) {
    act(() =>
      sales.forEach((sale, index) => {
        const can = open(sale, rings[index]);
        const [name, happens] = can[rolls[index](can.length)];
        sale.said.push(name);
        happens();
      })
    );
    await settles();
    sales.forEach((sale, index) => {
      const rule = sale.known.isForSale ? 'for sale' : 'gone';
      seen[rule] += 1;
      const inRing = buyIn(rings[index]) ? 'for sale' : 'gone';
      const onItsPage = rings[index].getAttribute('data-page');
      if (inRing === rule && (onItsPage === rule || onItsPage === 'nothing new')) return;
      sale.wrong ??= `${sale.said.join(' > ')}: ${rule}, but ${inRing} in the ring and ${onItsPage} on its page`;
    });
  }
  unmount();
  sales.forEach(({ client }) => client.clear());
  return { wrong: sales.flatMap(({ wrong }) => wrong ?? []), seen };
}

describe('Buy, whatever is asked, refused and answered', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is there exactly when the thing asked last says the horse is for sale', async () => {
    const wrong: string[] = [];
    const seen = { gone: 0, 'for sale': 0 };
    for (let first = 0; first < plays; first += atOnce) {
      const played = await playAll(first);
      wrong.push(...played.wrong);
      seen.gone += played.seen.gone;
      seen['for sale'] += played.seen['for sale'];
    }
    wrong.sort((one, other) => one.length - other.length);
    expect({ wrong: wrong.length, first: wrong.slice(0, 4) }).toEqual({ wrong: 0, first: [] });
    // The orders say both things often.
    expect(seen.gone).toBeGreaterThan(1000);
    expect(seen['for sale']).toBeGreaterThan(1000);
  }, 60_000);
});
