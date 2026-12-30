/**
 * The Leaderboards without a connection (Equoria-yaagy.5; korit.3 review, small point 1). A first
 * read ends in an error with a retry, never in "No place yet" or an endless "Loading…". What is
 * already on the page stays when only a later read fails.
 *
 * Real page, hooks and apiClient. onlineManager is the real signal the browser's offline event
 * drives; without a connection every request fails at the network boundary (MSW).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import LeaderboardsPage from '../LeaderboardsPage';
import { askedFrom, turnReply } from './leaderboardTurn';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-abc';
const invitation = 'Add a friend and you will be ranked here together.';

const rows = Array.from({ length: 6 }, (_, i) => ({
  rank: i + 1,
  horseId: 501 + i,
  horseName: `Horse ${i + 1}`,
  clubId: 1 + i,
  clubName: `Club ${i + 1}`,
  clubCategory: 'Dressage',
  memberCount: 3,
  ownerId: `user-${i + 1}`,
  ownerName: `Rider${i + 1}`,
  primaryStat: 1000 - i,
  secondaryStats: {},
  isCurrentUser: false,
}));

let failedReads = 0;
let friendCount = 5;

/** The server as it is. Without a connection nothing reaches it. */
function serve() {
  failedReads = 0;
  friendCount = 5;
  const whenOnline = (reply: () => Parameters<typeof HttpResponse.json>[0]) => {
    if (onlineManager.isOnline()) return HttpResponse.json(reply());
    failedReads += 1;
    return HttpResponse.error();
  };
  server.use(
    http.get(`${base}/api/v1/leaderboards/user-summary/${userId}`, () =>
      whenOnline(() => ({
        success: true,
        data: {
          userId,
          userName: 'Tester',
          rankings: [
            {
              category: 'playerXp',
              categoryLabel: 'Player XP',
              rank: 8,
              totalEntries: 1254,
              primaryStat: 15,
              statLabel: 'XP',
            },
          ],
          bestRankings: [],
        },
      }))
    ),
    http.get(`${base}/api/v1/leaderboards/boards/:board`, ({ request }) =>
      whenOnline(() => {
        const amongFriends = new URL(request.url).searchParams.get('scope') === 'friends';
        return turnReply(amongFriends && friendCount === 0 ? [] : rows, {
          from: askedFrom(request),
          yourClubs: [{ clubId: 4, clubName: 'Club 4', rank: 4, wins: 997 }],
          ...(amongFriends && { friendCount }),
        });
      })
    ),
    http.get(`${base}/api/v1/leaderboards/boards/:board/myHorses`, () =>
      whenOnline(() => ({
        success: true,
        data: {
          horses: [
            {
              horseId: 77,
              horseName: 'Own Mare',
              rank: 9,
              primaryStat: 40,
              secondaryStats: {},
              ahead: null,
            },
          ],
          total: 1,
          notRanked: 0,
        },
      }))
    ),
    http.get(`${base}/api/v1/leaderboards/horse/:horseId`, () => whenOnline(() => ({})))
  );
}

const goOffline = () => act(() => onlineManager.setOnline(false));
const goOnline = () => act(() => onlineManager.setOnline(true));

function renderPage(query: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
        <MemoryRouter initialEntries={[`/leaderboards${query}`]}>
          <LeaderboardsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

const region = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const boardRetry = () => screen.findByRole('heading', { name: 'Failed to load leaderboard data' });
const falseWords = /No place yet|no horses yet|on this board yet|Loading/;

afterEach(() => {
  onlineManager.setOnline(true);
});

describe('LeaderboardsPage: the first read without a connection', () => {
  it.each([
    ['Players', '', 'Your rosettes', 'Try Again'],
    ['Horses', '?category=horse-earnings', 'My horses in the running', 'Retry'],
    ['Disciplines', '?category=discipline', 'My horses in the running', 'Retry'],
    ['Friends on Players', '?view=friends', 'Your rosettes', 'Try Again'],
    [
      'Friends on Horses',
      '?category=horse-earnings&view=friends',
      'My horses in the running',
      'Retry',
    ],
  ])('%s: the board and the player’s own both offer a retry', async (_, query, own, retry) => {
    serve();
    goOffline();
    renderPage(query);

    await boardRetry();
    expect(region(/^Most /).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(await region(own).findByRole('alert')).toBeInTheDocument();
    expect(region(own).getByRole('button', { name: retry })).toBeInTheDocument();
    expect(screen.getByTestId('leaderboards-page')).not.toHaveTextContent(falseWords);
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
  });

  it('Clubs: the board offers a retry', async () => {
    serve();
    goOffline();
    renderPage('?category=club-wins');

    await boardRetry();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByTestId('leaderboards-page')).not.toHaveTextContent(falseWords);
  });

  it('a horse’s window offers a retry', async () => {
    serve();
    renderPage('?category=horse-earnings');
    const horse = await screen.findByRole('button', { name: 'Horse 4' });
    goOffline();
    await userEvent.setup().click(horse);

    const window = within(await screen.findByTestId('horse-detail-modal'));
    expect(await window.findByRole('alert')).toBeInTheDocument();
    expect(window.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    expect(window.queryByTestId('empty-horse-state')).not.toBeInTheDocument();
  });

  it('everything is read by itself once the connection is back', async () => {
    serve();
    goOffline();
    renderPage('');
    await boardRetry();
    await region('Your rosettes').findByRole('alert');

    goOnline();

    expect(await screen.findByText('Rider4')).toBeInTheDocument();
    expect(await screen.findByText('#8 of 1,254')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('LeaderboardsPage: a later read without a connection', () => {
  it.each([
    ['Players', '', ['Rider4', '#8 of 1,254'], 2],
    ['Horses', '?category=horse-earnings', ['Horse 4', 'Own Mare'], 2],
    ['Friends', '?category=horse-earnings&view=friends', ['Horse 4', 'Own Mare'], 2],
    ['Clubs', '?category=club-wins', ['Club 4', 'Club 4: 4th, 997 wins'], 1],
  ])('%s: what is shown stays', async (_, query, shown, reads) => {
    serve();
    const client = renderPage(query);
    for (const words of shown) expect(await screen.findByText(words)).toBeInTheDocument();

    goOffline();
    act(() => void client.invalidateQueries());
    await waitFor(() => expect(failedReads).toBeGreaterThanOrEqual(reads));
    await waitFor(() => expect(client.isFetching()).toBe(0));

    for (const words of shown) expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('an old "no friends yet" is not repeated: the board offers a retry', async () => {
    serve();
    friendCount = 0;
    const client = renderPage('?view=friends');
    await screen.findByText(invitation);

    goOffline();
    act(() => void client.invalidateQueries());

    await boardRetry();
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
  });
});
