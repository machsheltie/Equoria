/**
 * LeaderboardsPage: the Club Wins board (Equoria-1dhvv, owner ruling Q-DESK-883 B).
 *
 * One standings list of clubs, the viewer's own clubs marked in words and their
 * places written above it, even when they are off the page. A club row names no
 * player and opens nothing.
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import LeaderboardsPage from '../LeaderboardsPage';
import { boardRows, turnReply, winners } from './leaderboardTurn';
import { MyClubTab } from '../clubs/MyClubTab';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-abc';
const summaryPath = `${base}/api/v1/leaderboards/user-summary/${userId}`;
const clubWinsPath = `${base}/api/v1/leaderboards/boards/clubWins`;

const emptySummary = { userId, userName: 'Tester', rankings: [], bestRankings: [] };

const club = (rank: number, clubId: number, clubName: string, extra = {}) => ({
  rank,
  clubId,
  clubName,
  clubCategory: 'Dressage',
  memberCount: 12,
  primaryStat: 40 - rank,
  secondaryStats: {},
  ownerId: null,
  ownerName: null,
  isCurrentUser: false,
  ...extra,
});

const nightRiders = club(1, 7, 'Night Riders', { isCurrentUser: true });
const loneStar = club(2, 9, 'Lone Star', { clubCategory: 'Friesian', memberCount: 1 });

const board = (entries: { rank: number }[], yourClubs: unknown[] = []) =>
  turnReply(entries, { yourClubs });

const serve = (entries: { rank: number }[], yourClubs: unknown[] = []) =>
  server.use(http.get(clubWinsPath, () => HttpResponse.json(board(entries, yourClubs))));

function renderPage(query = 'category=club-wins') {
  server.use(http.get(summaryPath, () => HttpResponse.json({ success: true, data: emptySummary })));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = (
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
        <MemoryRouter initialEntries={[`/leaderboards?${query}`]}>
          <LeaderboardsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { page, ...render(page) };
}

describe('LeaderboardsPage: Club Wins', () => {
  it('has its own sign, the last one, and says it ranks clubs', async () => {
    serve([nightRiders]);
    renderPage();

    const tabs = screen.getAllByRole('tab');
    expect(tabs[tabs.length - 1]).toHaveTextContent('Clubs');
    expect(screen.getByRole('heading', { name: 'Most club wins' })).toBeInTheDocument();
    expect(screen.getByText('Clubs, over the whole game')).toBeInTheDocument();
    expect(await screen.findByText('Night Riders')).toBeInTheDocument();
  });

  it('lists each club with what it is for, its members and its wins', async () => {
    serve([nightRiders, loneStar]);
    renderPage();

    const [first, second] = await winners();
    expect(first).toHaveTextContent('Night Riders');
    expect(first).toHaveTextContent('Dressage · 12 members');
    expect(first).toHaveTextContent('39 wins');
    expect(second).toHaveTextContent('Lone Star');
    expect(second).toHaveTextContent('Friesian · 1 member');
    expect(second).not.toHaveTextContent('1 members');
  });

  it("marks the viewer's club in words", async () => {
    serve([nightRiders, loneStar]);
    renderPage();

    const [first, second] = await winners();
    expect(within(first).getByText('Your club')).toBeInTheDocument();
    expect(within(second).queryByText('Your club')).not.toBeInTheDocument();
  });

  it.each([
    ['club-wins', 'clubWins', ['Place', 'Club', 'Wins']],
    ['player-wins', 'playerWins', ['Place', 'Player', 'Wins']],
  ])('%s names its columns, with none that is always empty', async (category, name, columns) => {
    const four = [1, 2, 3, 4].map((rank) =>
      club(rank, rank, `Club ${rank}`, { ownerName: 'June' })
    );
    server.use(
      http.get(`${base}/api/v1/leaderboards/boards/${name}`, () => HttpResponse.json(board(four)))
    );
    renderPage(`category=${category}`);

    const [fourth] = await boardRows();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(
      columns
    );
    // Place, name, wins: nothing empty holding room beside the name.
    expect(fourth.children).toHaveLength(3);
  });

  it("heads the viewer's clubs so a player can see whose places these are", async () => {
    serve([nightRiders], [{ clubId: 7, clubName: 'Night Riders', rank: 14, wins: 23 }]);
    renderPage();

    const heading = await screen.findByRole('heading', { name: 'Your clubs' });
    expect(screen.getByRole('list', { name: 'Your clubs' })).toBeInTheDocument();
    expect(heading).toBeVisible();
  });

  it('opens nothing when a club is clicked', async () => {
    serve([nightRiders]);
    const user = userEvent.setup();
    renderPage();

    const [row] = await winners();
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    await user.click(row);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("writes the place of each of the viewer's clubs, on the page or not", async () => {
    serve(
      [nightRiders],
      [
        { clubId: 7, clubName: 'Night Riders', rank: 14, wins: 23 },
        { clubId: 8, clubName: 'Barn Owls', rank: 122, wins: 1 },
        { clubId: 11, clubName: 'Quiet Ones', rank: null, wins: 0 },
      ]
    );
    renderPage();

    expect(await screen.findByText('Night Riders: 14th, 23 wins')).toBeInTheDocument();
    expect(screen.getByText('Barn Owls: 122nd, 1 win')).toBeInTheDocument();
    expect(screen.getByText('Quiet Ones: no wins yet')).toBeInTheDocument();
  });

  it("writes five clubs at most, and says this month's board has no wins this month", async () => {
    serve(
      [],
      [1, 2, 3, 4, 5, 6].map((n) => ({ clubId: n, clubName: `Club ${n}`, rank: null, wins: 0 }))
    );
    renderPage('category=club-wins&period=monthly');

    expect(await screen.findByText('Club 1: no wins this month')).toBeInTheDocument();
    expect(screen.getByText('Club 5: no wins this month')).toBeInTheDocument();
    expect(screen.queryByText(/^Club 6:/)).not.toBeInTheDocument();
  });

  it('says it is loading while the board loads', async () => {
    server.use(
      http.get(clubWinsPath, async () => {
        await delay('infinite');
        return HttpResponse.json(board([]));
      })
    );
    renderPage();

    expect(await screen.findByText('Loading the leaderboard…')).toBeInTheDocument();
    expect(screen.queryByText('No club has a win yet')).not.toBeInTheDocument();
  });

  it('says no club has a win only after a successful empty reply', async () => {
    serve([]);
    renderPage();

    expect(await screen.findByText('No club has a win yet')).toBeInTheDocument();
    expect(
      screen.getByText('A club joins this board when one of its members wins a show.')
    ).toBeInTheDocument();
  });

  it('says no club has a win this month on the monthly board', async () => {
    serve([]);
    renderPage('category=club-wins&period=monthly');

    expect(await screen.findByText('No club has a win this month')).toBeInTheDocument();
  });

  it('shows an error with a retry that reads again, never the empty state', async () => {
    let calls = 0;
    server.use(
      http.get(clubWinsPath, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'board boom' }, { status: 500 })
          : HttpResponse.json(board([nightRiders]));
      })
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No club has a win yet')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Night Riders')).toBeInTheDocument();
  });

  it('reads the board again on coming back, so a club just joined is there', async () => {
    let calls = 0;
    server.use(
      http.get(clubWinsPath, () => {
        calls += 1;
        return HttpResponse.json(
          board([], calls === 1 ? [] : [{ clubId: 7, clubName: 'Night Riders', rank: 3, wins: 4 }])
        );
      })
    );
    const first = renderPage();
    expect(await screen.findByText('No club has a win yet')).toBeInTheDocument();
    first.unmount();

    render(first.page);
    expect(await screen.findByText('Night Riders: 3rd, 4 wins')).toBeInTheDocument();
  });
});

describe('My Club: the list by members', () => {
  it('is named for what it ranks and links to the board ranked by wins', async () => {
    server.use(
      http.get(`${base}/api/v1/clubs/mine`, () => HttpResponse.json({ memberships: [] })),
      http.get(`${base}/api/v1/clubs`, () => HttpResponse.json({ clubs: [] }))
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
          <MemoryRouter initialEntries={['/clubs']}>
            <MyClubTab />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

    expect(screen.getByRole('heading', { name: 'Clubs by members' })).toBeInTheDocument();
    expect(screen.queryByText(/club leaderboard/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See clubs ranked by wins' })).toHaveAttribute(
      'href',
      '/leaderboards?category=club-wins'
    );
    expect(
      await screen.findByText('This list fills in as clubs are founded and members join.')
    ).toBeInTheDocument();
  });
});
