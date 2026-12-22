/**
 * What the hire lists do while they reload, and when the reload fails
 * (Equoria-srgmd, Equoria-pmaaa).
 *
 * - A hired new groom or trainer loses their Hire button at once, and an older list read
 *   cannot bring them back.
 * - A failed reload says so once, beside the Refresh button, with one Try Again that keeps
 *   the keyboard's place and shows that it is working.
 *
 * Boundary-level: the real hooks and api-client run; only the network is stubbed (MSW).
 */

import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import RiderList from '../rider/RiderList';
import GroomList from '../groom/GroomList';
import TrainerList from '../trainer/TrainerList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const offersUrl = `${base}/api/v1/groom-marketplace`;
const poolUrl = `${offersUrl}/free-agents`;
const trainersUrl = `${base}/api/v1/trainers/marketplace`;
const ridersUrl = `${base}/api/v1/riders/free-agents`;

const offer = (marketplaceId: string, firstName: string) => ({
  marketplaceId,
  firstName,
  lastName: 'Reed',
  personality: 'gentle',
  experience: 3,
  sessionRate: 20,
  starLevel: 'rookie',
  weeklyFee: 200,
  bio: 'Good with foals.',
  availability: true,
});
const market = (people: object) => ({
  ...people,
  lastRefresh: '2026-10-29T00:00:00Z',
  nextFreeRefresh: '2026-10-30T00:00:00Z',
  refreshCost: 50,
  canRefreshFree: false,
  refreshCount: 1,
  maxHorsesPerGroom: 4,
});
const poolGroom = {
  id: 76,
  name: 'Abel Marsh',
  personality: 'gentle',
  personalityLabel: 'Gentle',
  starLevel: 'novice',
  bio: null,
  experience: 3,
  sessionRate: 20,
  weeklyFee: 200,
};
const ok = (data: object, status = 200) => HttpResponse.json({ success: true, data }, { status });
const broken = () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });

const newestMissing = "The newest list of grooms didn't load.";
const newestReturningMissing = "The newest grooms back for hire didn't load.";
const returningMissing = "The grooms back for hire didn't load.";

/** A promise the test lets go of when it chooses. */
function gate() {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

function renderPage(page: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <MockAuthProvider userOverrides={{ money: 50000 }}>{page}</MockAuthProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  return { user: userEvent.setup(), qc };
}

const groomHire = (name: string) => screen.queryByRole('button', { name: `Hire ${name} Reed` });
const trainerHire = (name: string) =>
  screen.queryByRole('button', { name: `Assign Trainer ${name} Reed` });

/** The two lists whose offers are made for one player: each hires Ada, and Bea stays. */
const lists = [
  {
    who: 'groom',
    page: <GroomList />,
    url: offersUrl,
    key: ['grooms', 'marketplace'],
    people: (names: string[]) => market({ grooms: names.map((n) => offer(n, n)) }),
    hire: groomHire,
  },
  {
    who: 'trainer',
    page: <TrainerList horseId={7} />,
    url: trainersUrl,
    key: ['trainers', 'marketplace'],
    people: (names: string[]) => market({ trainers: names.map((n) => offer(n, n)) }),
    hire: trainerHire,
  },
];

describe.each(lists)('a hired new $who (Equoria-pmaaa)', ({ page, url, key, people, hire }) => {
  it('has no Hire button while the reload is on its way', async () => {
    const reload = gate();
    let hired = false;
    server.use(
      http.get(poolUrl, () => ok({ grooms: [], total: 0 })),
      http.get(url, async () => {
        if (hired) await reload.wait;
        return ok(people(hired ? ['Bea'] : ['Ada', 'Bea']));
      }),
      http.post(`${url}/hire`, () => {
        hired = true;
        return ok({ cost: 0 }, 201);
      })
    );
    const { user } = renderPage(page);
    await waitFor(() => expect(hire('Ada')).toBeEnabled());
    await user.click(hire('Ada')!);

    await waitFor(() => expect(hire('Ada')).not.toBeInTheDocument());
    await waitFor(() => expect(hire('Bea')).toBeEnabled());
    expect(hire('Ada')).not.toBeInTheDocument();
    reload.open();
  });

  it('is not brought back by a list read from before the hire', async () => {
    const stale = gate();
    const reload = gate();
    let reads = 0;
    let staleSent = false;
    let hired = false;
    server.use(
      http.get(poolUrl, () => ok({ grooms: [], total: 0 })),
      http.get(url, async () => {
        reads += 1;
        if (hired) {
          await reload.wait;
          return ok(people(['Bea']));
        }
        if (reads === 2) {
          await stale.wait;
          staleSent = true;
        }
        return ok(people(['Ada', 'Bea']));
      }),
      http.post(`${url}/hire`, () => {
        hired = true;
        return ok({ cost: 0 }, 201);
      })
    );
    const { user, qc } = renderPage(page);
    await waitFor(() => expect(hire('Ada')).toBeEnabled());
    void qc.refetchQueries({ queryKey: key });
    await waitFor(() => expect(reads).toBe(2));
    await user.click(hire('Ada')!);
    await waitFor(() => expect(hire('Ada')).not.toBeInTheDocument());

    stale.open();
    await waitFor(() => expect(staleSent).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hire('Ada')).not.toBeInTheDocument();
    reload.open();
  });
});

/** The groom page's two lists. Set `offers` or `pool` to say how the next read ends. */
function groomServer() {
  const state = {
    offers: 'ok' as 'ok' | 'broken',
    pool: 'ok' as 'ok' | 'broken',
    held: null as Promise<void> | null,
    reads: { offers: 0, pool: 0 },
    names: ['Ada', 'Bea'],
  };
  server.use(
    http.get(offersUrl, async () => {
      state.reads.offers += 1;
      await state.held;
      return state.offers === 'ok'
        ? ok(market({ grooms: state.names.map((n) => offer(n, n)) }))
        : broken();
    }),
    http.get(poolUrl, async () => {
      state.reads.pool += 1;
      await state.held;
      return state.pool === 'ok' ? ok({ grooms: [poolGroom], total: 1 }) : broken();
    }),
    http.post(`${offersUrl}/refresh`, () => ok(market({ grooms: [] }))),
    http.post(`${offersUrl}/hire`, () => ok({ cost: 200, remainingMoney: 49800 }, 201))
  );
  return state;
}

const tryAgain = () => screen.getByRole('button', { name: 'Try Again' });

async function groomPage() {
  const state = groomServer();
  const { user, qc } = renderPage(<GroomList />);
  await screen.findByTestId('returning-groom-76-hire');
  await waitFor(() => expect(groomHire('Ada')).toBeEnabled());
  return { state, user, qc };
}

describe('a groom list that fails to reload (Equoria-srgmd)', () => {
  it('after Refresh, says so between the Refresh button and the rest of the page', async () => {
    const { state, user } = await groomPage();
    state.offers = 'broken';
    await user.click(screen.getByTestId('refresh-button'));

    const message = await screen.findByText(newestMissing);
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(
      screen.getByTestId('refresh-button').compareDocumentPosition(message) & follows
    ).toBeTruthy();
    for (const below of [screen.getByText('Your Balance'), screen.getByTestId('groom-filters')]) {
      expect(tryAgain().compareDocumentPosition(below) & follows).toBeTruthy();
    }
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('keeps Refresh switched off until the paid-for list has answered', async () => {
    const { state, user } = await groomPage();
    const reload = gate();
    state.held = reload.wait;
    const before = state.reads.offers;
    await user.click(screen.getByTestId('refresh-button'));
    await waitFor(() => expect(state.reads.offers).toBe(before + 1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('refresh-button')).toBeDisabled();

    reload.open();
    await waitFor(() => expect(screen.getByTestId('refresh-button')).toBeEnabled());
  });

  it('after a hire, the hired groom has no Hire button and the news is told', async () => {
    const { state, user } = await groomPage();
    state.offers = 'broken';
    await user.click(groomHire('Ada')!);

    await screen.findByText(newestMissing);
    expect(groomHire('Ada')).not.toBeInTheDocument();
    expect(groomHire('Bea')).toBeEnabled();
    expect(screen.getByText('Ada Reed has joined your grooms.')).toBeInTheDocument();
  });

  it('when both reloads fail, one message and one Try Again, which reads both lists', async () => {
    const { state, user } = await groomPage();
    state.offers = 'broken';
    state.pool = 'broken';
    await user.click(groomHire('Ada')!);
    await screen.findByText(newestMissing);
    await waitFor(() => expect(state.reads).toEqual({ offers: 2, pool: 2 }));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.getAllByText(/didn't load/)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Try Again' })).toHaveLength(1);

    state.offers = 'ok';
    state.pool = 'ok';
    await user.click(tryAgain());
    await waitFor(() => expect(screen.queryByText(/didn't load/)).not.toBeInTheDocument());
    expect(state.reads).toEqual({ offers: 3, pool: 3 });
  });

  it('names only the grooms back for hire when only they fail', async () => {
    const { state, qc } = await groomPage();
    state.pool = 'broken';
    await qc.refetchQueries({ queryKey: ['grooms', 'freeAgents'] });

    // Those already on screen stay, so the message may not say they are missing.
    expect(await screen.findByText(newestReturningMissing)).toBeInTheDocument();
    expect(screen.getByTestId('returning-groom-76-hire')).toBeInTheDocument();
    expect(screen.queryByText(newestMissing)).not.toBeInTheDocument();
  });

  it('says the grooms back for hire are missing when they never loaded', async () => {
    const state = groomServer();
    state.pool = 'broken';
    const { user } = renderPage(<GroomList />);
    expect(await screen.findByText(returningMissing)).toBeInTheDocument();

    // Their first list has nothing to keep, but the message and its button still stay put.
    const reload = gate();
    state.held = reload.wait;
    state.pool = 'ok';
    await user.click(tryAgain());
    await waitFor(() => expect(state.reads.pool).toBe(2));
    expect(screen.getByText(returningMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trying Again...' })).toHaveFocus();
    reload.open();
    await screen.findByTestId('returning-groom-76-hire');
    expect(screen.queryByText(returningMissing)).not.toBeInTheDocument();
  });
});

describe('Try Again on the groom list (Equoria-srgmd)', () => {
  async function failed() {
    const page = await groomPage();
    page.state.offers = 'broken';
    await page.user.click(screen.getByTestId('refresh-button'));
    await screen.findByText(newestMissing);
    return page;
  }

  it('shows it is working, takes no second press, and hands the keyboard to the heading', async () => {
    const { state, user } = await failed();
    const reload = gate();
    state.held = reload.wait;
    state.offers = 'ok';
    const before = state.reads.offers;
    tryAgain().focus();
    await user.keyboard('{Enter}');

    const busy = await screen.findByRole('button', { name: 'Trying Again...' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(state.reads.offers).toBe(before + 1);

    reload.open();
    await waitFor(() => expect(screen.queryByText(newestMissing)).not.toBeInTheDocument());
    // A heading, not Refresh: a second Enter must never pay.
    expect(screen.getByRole('heading', { name: 'Groom Marketplace' })).toHaveFocus();
  });

  it('keeps the keyboard on the button when the reload fails again', async () => {
    const { state, user } = await failed();
    const before = state.reads.offers;
    await user.click(tryAgain());
    await waitFor(() => expect(state.reads.offers).toBe(before + 1));
    await waitFor(() => expect(tryAgain()).not.toHaveAttribute('aria-busy', 'true'));

    expect(tryAgain()).toHaveFocus();
    expect(screen.getByText(newestMissing)).toBeInTheDocument();
  });

  it('leaves the keyboard alone when the player has moved on', async () => {
    const { state, user } = await failed();
    const reload = gate();
    state.held = reload.wait;
    state.offers = 'ok';
    await user.click(tryAgain());
    screen.getByTestId('sort-select').focus();
    reload.open();

    await waitFor(() => expect(screen.queryByText(newestMissing)).not.toBeInTheDocument());
    expect(screen.getByTestId('sort-select')).toHaveFocus();
  });
});

describe('the name that takes the keyboard after a hire (Equoria-srgmd)', () => {
  // jsdom has no scrollIntoView: this is the browser's own call, put back after the test.
  const own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  afterEach(() => {
    if (own) Object.defineProperty(Element.prototype, 'scrollIntoView', own);
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('is brought into view when the last rider was hired', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element, options) {
      scrolled(this.textContent, options);
    };
    const rider = (id: number) => ({
      id,
      name: `Rider ${id}`,
      personality: 'methodical',
      personalityLabel: 'Methodical',
      starLevel: 'rookie',
      weeklyRate: 100,
      bio: null,
    });
    let waiting = [rider(1), rider(2)];
    server.use(
      http.get(ridersUrl, () => ok({ riders: waiting, total: waiting.length })),
      http.post(`${ridersUrl}/hire`, () => {
        waiting = [rider(1)];
        return ok({ rider: { id: 2 }, cost: 100, remainingMoney: 49900 }, 201);
      })
    );
    const { user } = renderPage(<RiderList />);
    await user.click(await screen.findByTestId('returning-rider-2-hire'));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Rider 1' })).toHaveFocus());
    expect(scrolled).toHaveBeenCalledWith('Rider 1', { block: 'nearest' });
  });
});
