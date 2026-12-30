/**
 * The Leaderboards page as Stacey approved it (Equoria-yaagy.5, Q-DESK-1249): the first three on
 * the stand, the places below on the board, eleven at a time, and under the stand what is the
 * player's own: rosettes on Players, horses on Horses and Disciplines, clubs on Clubs.
 *
 * MSW intercepts at the network boundary only: real apiClient, React Query and page.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import LeaderboardsPage from '../LeaderboardsPage';
import { askedFrom, turnReply } from './leaderboardTurn';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-abc';

const horses = Array.from({ length: 40 }, (_, i) => ({
  rank: i + 1,
  horseId: 501 + i,
  horseName: `Horse ${i + 1}`,
  ownerId: `user-${i + 1}`,
  ownerName: `Rider${i + 1}`,
  imageUrl: null,
  breedName: 'Arabian',
  primaryStat: 1000 - i,
  secondaryStats: {},
  isCurrentUser: false,
}));

const own = (rank: number) => ({
  horseId: 500 + rank,
  horseName: `Horse ${rank}`,
  rank,
  primaryStat: 1001 - rank,
  secondaryStats: {},
  ahead: rank === 1 ? null : { horseId: 499 + rank, horseName: `Horse ${rank - 1}`, difference: 1 },
});

let asked: URL[] = [];
const boardsAsked = () => asked.filter(({ pathname }) => !pathname.endsWith('/myHorses'));

/** Every board holds the forty horses; `mine` are the places of the player's own. */
function serve(mine: number[] = []) {
  asked = [];
  server.use(
    http.get(`${base}/api/v1/leaderboards/user-summary/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: { userId, userName: 'Tester', rankings: [], bestRankings: [] },
      })
    ),
    http.get(`${base}/api/v1/leaderboards/boards/:board`, ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json(turnReply(horses, { from: askedFrom(request) }));
    }),
    http.get(`${base}/api/v1/leaderboards/boards/:board/myHorses`, ({ request }) => {
      const url = new URL(request.url);
      asked.push(url);
      const skip = Number(url.searchParams.get('skip') ?? 0);
      return HttpResponse.json({
        success: true,
        data: { horses: mine.slice(skip, skip + 3).map(own), total: mine.length, notRanked: 0 },
      });
    })
  );
}

let address = '';
let goBack = () => {};
function Address() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  address = pathname + search;
  goBack = () => navigate(-1);
  return null;
}

function renderPage(query = '?category=horse-earnings') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
        <MemoryRouter initialEntries={[`/leaderboards${query}`]}>
          <LeaderboardsPage />
          <Address />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const stand = () => screen.findByRole('list', { name: 'The first three' });
/** The first horse of a turn, on the board itself: the own-horses list may name her too. */
const row = (rank: number) => screen.findByRole('button', { name: `Horse ${rank}` });
const press = (name: string | RegExp) =>
  userEvent.setup().click(screen.getByRole('button', { name }));
const places = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((line) => within(line).getAllByRole('cell')[0].textContent);
const span = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => String(first + i));

afterEach(() => {
  vi.useRealTimers();
});

describe('LeaderboardsPage: the stand and the board', () => {
  it('shows three winners on the stand and turns the board beside them', async () => {
    serve();
    renderPage();

    await row(4);
    const winners = await stand();
    for (const name of ['Horse 1', 'Horse 2', 'Horse 3']) {
      expect(within(winners).getByText(name)).toBeInTheDocument();
    }
    expect(places()).toEqual(span(4, 14));

    await press('Further down the board');
    // The stand stays while the turn loads, and after it.
    expect(within(winners).getByText('Horse 1')).toBeInTheDocument();
    await row(25);
    expect(places()).toEqual(span(15, 25));
    expect(within(await stand()).getByText('Horse 1')).toBeInTheDocument();

    await press('Back to the champions');
    await row(4);
    expect(places()).toEqual(span(4, 14));
  });

  it('keeps every turn in the address, so Back steps through them', async () => {
    serve();
    renderPage();
    await row(4);
    await press('Further down the board');
    await row(25);
    expect(address).toBe('/leaderboards?category=horse-earnings&from=15');

    act(() => goBack());
    await row(4);
    expect(address).toBe('/leaderboards?category=horse-earnings');
  });

  it('ignores the page of an old link, and a first place that makes no sense', async () => {
    serve();
    renderPage('?category=horse-earnings&page=3&from=2.5');
    await row(4);
    expect(boardsAsked().map(({ search }) => search)).toEqual(['?period=overall&from=4&take=11']);
  });

  it('starts every other choice at the top of its board', async () => {
    serve();
    renderPage('?category=horse-earnings&from=15');
    await row(25);
    await press('Monthly');
    await row(4);
    expect(address).toBe('/leaderboards?category=horse-earnings&period=monthly');
  });

  it('goes to the last turn when the board no longer reaches the place asked for', async () => {
    serve();
    renderPage('?category=horse-earnings&from=400');
    await row(40);
    expect(places()).toEqual(span(30, 40));
    expect(address).toContain('from=30');
  });

  it('never says a place is empty before it knows', async () => {
    serve();
    server.use(
      http.get(`${base}/api/v1/leaderboards/boards/:board`, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      })
    );
    renderPage();
    expect(await screen.findByText('Loading the leaderboard…')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'The first three' })).not.toBeInTheDocument();
  });

  it('opens a horse from the stand as from the board', async () => {
    serve();
    renderPage();
    const winners = await stand();
    await userEvent.setup().click(within(winners).getByRole('button', { name: /Horse 2/ }));
    expect(await screen.findByTestId('horse-detail-modal')).toBeInTheDocument();
  });
});

describe('LeaderboardsPage: the player’s own horses', () => {
  const ownList = () => screen.findByRole('region', { name: 'My horses in the running' });
  const ownHorse = async (rank: number) =>
    within(await ownList()).findByRole('button', { name: new RegExp(`^#${rank} `) });
  const pick = async (rank: number) => userEvent.setup().click(await ownHorse(rank));

  it('turns the board to the horse pressed, and marks and focuses her row', async () => {
    serve([2, 27]);
    renderPage();
    await row(4);
    await pick(27);

    const found = await row(27);
    expect(places()).toEqual(span(22, 32));
    await waitFor(() => expect(found).toHaveFocus());
    expect(await ownHorse(27)).toHaveAttribute('aria-current', 'true');
  });

  it('marks a winner on the stand, and leaves the board where it is', async () => {
    serve([2, 27]);
    renderPage();
    await row(4);
    await pick(2);

    expect(within(await stand()).getByRole('button', { name: /Horse 2/ })).toHaveFocus();
    expect(places()).toEqual(span(4, 14));
  });

  it('forgets the mark when the board is turned', async () => {
    serve([2, 27]);
    renderPage();
    await row(4);
    await pick(2);
    await press('Further down the board');
    await row(25);
    await press('Back to the champions');
    await row(4);

    expect(await ownHorse(2)).not.toHaveAttribute('aria-current');
    expect(within(await stand()).getByRole('button', { name: /Horse 2/ })).not.toHaveFocus();
  });

  it('shows three at a time, says how many there are, and starts again on another board', async () => {
    serve([2, 6, 9, 20, 31]);
    renderPage();
    await ownHorse(2);
    const list = await ownList();
    expect(within(list).getByText('3 of 5')).toBeInTheDocument();

    await press('More of my horses');
    expect(await ownHorse(31)).toBeInTheDocument();
    expect(within(list).getByText('4 to 5 of 5')).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: 'More of my horses' })).toBeNull();

    await press('Wins');
    expect(await ownHorse(2)).toBeInTheDocument();
    const lists = asked.filter(({ pathname }) => pathname.endsWith('/horseWins/myHorses'));
    expect(lists.map(({ searchParams }) => searchParams.get('skip'))).toEqual(['0']);
  });
});

describe('LeaderboardsPage: what stands under the winners', () => {
  it('is the rosettes on Players, and the own horses on Horses and Disciplines', async () => {
    const rosettes = () => screen.queryByRole('region', { name: 'Your rosettes' });
    const list = () => screen.queryByRole('region', { name: 'My horses in the running' });
    serve([2]);
    renderPage('');
    await stand();
    expect(rosettes()).toBeInTheDocument();
    expect(list()).toBeNull();

    for (const sign of ['Horses', 'Disciplines']) {
      await userEvent.setup().click(screen.getByRole('tab', { name: sign }));
      await waitFor(() => expect(list()).toBeInTheDocument());
      expect(rosettes()).toBeNull();
    }
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Clubs' }));
    await waitFor(() => expect(list()).toBeNull());
    expect(rosettes()).toBeNull();
  });
});

describe('LeaderboardsPage: a new game month', () => {
  it('reads a monthly board again when the month turns in Eastern time', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    // One minute before midnight Eastern, New Year's Eve.
    vi.setSystemTime(new Date('2027-01-01T04:59:00Z'));
    serve();
    renderPage('?category=horse-earnings&period=monthly');
    await row(4);
    expect(boardsAsked()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    await waitFor(() => expect(boardsAsked()).toHaveLength(2));
  });
});
