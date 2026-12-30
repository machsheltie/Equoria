/**
 * LeaderboardsPage: the Friends view (Equoria-korit.3, owner ruling Q-DESK-883).
 *
 * Everyone or Friends on nine boards, kept in the address as view=friends. With no friends yet
 * the page invites, and never shows a board of one. The club board has no Friends view.
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { describe, it, expect } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { friendsServer, today } from '@/components/community/__tests__/friendsServer';
import { useFriendAction } from '@/hooks/api/useFriends';
import LeaderboardsPage from '../LeaderboardsPage';
import { turnReply, winners } from './leaderboardTurn';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-abc';
const invitation = 'Add a friend and you will be ranked here together.';
const nobodyOnIt = 'None of you is on this board yet.';

const row = (rank: number, ownerId: string, ownerName: string) => ({
  rank,
  ownerId,
  ownerName,
  primaryStat: 1000 - rank,
  secondaryStats: {},
  isCurrentUser: ownerId === userId,
});
const stranger = row(1, 'user-far', 'Faraway');
const bea = row(1, 'user-bea', 'Beatrix');
const me = row(2, userId, 'Tester');

const board = (entries: { rank: number }[], more: Record<string, unknown> = {}) =>
  turnReply(entries, more);

type Answer = (_asked: URL) => Response | Promise<Response>;

/** Everyone's board holds a stranger; the Friends board is `friends`. Returns every board asked. */
function serve(friends: Answer) {
  const asked: URL[] = [];
  server.use(
    http.get(`${base}/api/v1/leaderboards/user-summary/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: { userId, userName: 'Tester', rankings: [], bestRankings: [] },
      })
    ),
    http.get(`${base}/api/v1/leaderboards/boards/:board`, ({ request }) => {
      const url = new URL(request.url);
      asked.push(url);
      return url.searchParams.get('scope') === 'friends'
        ? friends(url)
        : HttpResponse.json(board([stranger]));
    })
  );
  return asked;
}

const group = () => HttpResponse.json(board([bea, me], { friendCount: 1 }));
const none = () => HttpResponse.json(board([], { friendCount: 0 }));

let address = '';
function Address() {
  const { pathname, search } = useLocation();
  address = pathname + search;
  return null;
}

function renderPage(query = '', beside: React.ReactNode = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
        <MemoryRouter initialEntries={[`/leaderboards${query}`]}>
          <LeaderboardsPage />
          <Address />
          {beside}
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

const choice = (name: string) => screen.getByRole('button', { name });

describe('LeaderboardsPage: Friends', () => {
  it('opens on Everyone, and asks for it exactly as before', async () => {
    const asked = serve(group);
    renderPage();

    expect(await screen.findByText('Faraway')).toBeInTheDocument();
    expect(choice('Everyone')).toHaveAttribute('aria-pressed', 'true');
    expect(choice('Friends')).toHaveAttribute('aria-pressed', 'false');
    expect(asked.map((url) => url.search)).toEqual(['?period=overall&from=4&take=11']);
  });

  it('ranks the group when Friends is chosen, from the top, and goes back to Everyone', async () => {
    const asked = serve(group);
    const user = userEvent.setup();
    renderPage('?category=player-xp&from=1');
    await screen.findByText('Faraway');

    await user.click(choice('Friends'));

    expect(await screen.findByText('Beatrix')).toBeInTheDocument();
    expect((await winners())[2]).toHaveTextContent('3rd place: nobody yet');
    expect(screen.queryByText('Faraway')).not.toBeInTheDocument();
    expect(choice('Friends')).toHaveAttribute('aria-pressed', 'true');
    expect(address).toBe('/leaderboards?category=player-xp&view=friends');
    expect(asked[asked.length - 1].search).toBe('?period=overall&from=4&take=11&scope=friends');

    await user.click(choice('Everyone'));
    expect(await screen.findByText('Faraway')).toBeInTheDocument();
    expect(address).not.toContain('view=');
  });

  it('reads the view from the address, and keeps it from board to board', async () => {
    const asked = serve(group);
    const user = userEvent.setup();
    renderPage('?view=friends&period=monthly');

    expect(await screen.findByText('Beatrix')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Horses' }));
    await waitFor(() => expect(asked[asked.length - 1].pathname).toMatch(/horsePoints$/));
    expect(asked.map((url) => url.searchParams.get('scope'))).toEqual(['friends', 'friends']);
  });

  it('has no Friends view of the club board, whatever the address says', async () => {
    const asked = serve(group);
    renderPage('?category=club-wins&view=friends');

    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].searchParams.has('scope')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Friends' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Everyone' })).not.toBeInTheDocument();
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
  });

  it('with no friends yet it invites, and draws no board', async () => {
    serve(none);
    renderPage('?view=friends');

    expect(await screen.findByText(invitation)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find a player' })).toHaveAttribute('href', '/players');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(choice('Everyone')).toBeInTheDocument();
  });

  it.each(['horse-earnings', 'discipline'])(
    'with no friends yet the rosettes hang under the %s stand, as there is no board to find a horse on',
    async (category) => {
      serve(none);
      renderPage(`?category=${category}&view=friends`);

      expect(await screen.findByText(invitation)).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Your rosettes' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'My horses in the running' })).toBeNull();
    }
  );

  it('does not invite before it knows', async () => {
    serve(async () => {
      await delay('infinite');
      return none();
    });
    renderPage('?view=friends');

    expect(await screen.findByText('Loading the leaderboard…')).toBeInTheDocument();
    expect(choice('Friends')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
  });

  it.each([
    ['player-xp', nobodyOnIt],
    ['horse-wins', nobodyOnIt],
    ['player-win-rate', 'None of you has entered 100 shows yet.'],
    ['horse-win-rate', 'None of your horses has entered 100 shows yet.'],
  ])('%s with friends and nobody on it speaks for the group only', async (category, words) => {
    serve(() => HttpResponse.json(board([], { friendCount: 2 })));
    renderPage(`?category=${category}&view=friends`);

    expect(await screen.findByRole('heading', { name: words })).toBeInTheDocument();
    const table = screen.getByTestId('leaderboards-page');
    expect(table).not.toHaveTextContent('There are no entries for this leaderboard yet.');
    expect(table).not.toHaveTextContent(/No (player|horse) has/);
    expect(screen.queryByTestId('board-foot')).not.toBeInTheDocument();
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
  });

  it('a failed read keeps Retry and is never "no friends"', async () => {
    let calls = 0;
    serve(() => {
      calls += 1;
      return calls === 1
        ? HttpResponse.json({ success: false, message: 'board boom' }, { status: 500 })
        : group();
    });
    const user = userEvent.setup();
    renderPage('?view=friends');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(invitation)).not.toBeInTheDocument();
    expect(screen.queryByText(nobodyOnIt)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Beatrix')).toBeInTheDocument();
  });

  it('reads the board again when a friend is removed', async () => {
    const friends = friendsServer({ friends: [{ username: 'Beatrix', since: today }] });
    serve(() => (friends.asked.length > 0 ? none() : group()));
    server.use(...friends.handlers);
    const RemoveBeatrix = () => {
      const { mutate } = useFriendAction('Beatrix', () => {});
      return <button onClick={() => mutate('remove')}>Part</button>;
    };
    const user = userEvent.setup();
    renderPage('?view=friends', <RemoveBeatrix />);
    await screen.findByText('Beatrix');

    await user.click(choice('Part'));

    expect(await screen.findByText(invitation)).toBeInTheDocument();
    expect(screen.queryByText('Beatrix')).not.toBeInTheDocument();
  });

  it('does not repeat an old invitation while it reads again', async () => {
    let answer: Answer = none;
    serve((url) => answer(url));
    const client = renderPage('?view=friends');
    await screen.findByText(invitation);

    let send = () => {};
    const sent = new Promise<void>((resolve) => (send = resolve));
    answer = async () => {
      await sent;
      return group();
    };
    act(() => void client.invalidateQueries({ queryKey: ['friends'] }));

    await waitFor(() => expect(screen.queryByText(invitation)).not.toBeInTheDocument());
    send();
    expect(await screen.findByText('Beatrix')).toBeInTheDocument();
  });

  it('keeps the invitation, and the keyboard on it, through a read that no friend change asked for', async () => {
    let answer: Answer = none;
    const asked = serve((url) => answer(url));
    const user = userEvent.setup();
    const client = renderPage('?view=friends');
    await screen.findByText(invitation);
    await user.click(choice('Everyone'));
    await screen.findByText('Faraway');

    let send = () => {};
    const sent = new Promise<void>((resolve) => (send = resolve));
    answer = async () => {
      await sent;
      return none();
    };
    const before = asked.length;
    await user.click(choice('Friends'));
    await waitFor(() => expect(asked).toHaveLength(before + 1));
    const link = screen.getByRole('link', { name: 'Find a player' });
    link.focus();
    expect(screen.queryByText('Loading the leaderboard…')).not.toBeInTheDocument();
    send();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(link).toHaveFocus();
  });

  it('goes to the last turn when the group no longer reaches the place asked for', async () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => row(i + 1, `user-${i}`, `Friend${i + 1}`));
    serve((url) =>
      HttpResponse.json(
        board(fifteen, { friendCount: 14, from: Number(url.searchParams.get('from')) })
      )
    );
    renderPage('?view=friends&from=26');

    expect(await screen.findByText('Friend15')).toBeInTheDocument();
    expect(screen.queryByText(nobodyOnIt)).not.toBeInTheDocument();
    expect(address).toContain('from=5');
  });

  it('stays on the turn asked for when the group has grown since it was too short', async () => {
    const friends = (count: number) =>
      Array.from({ length: count }, (_, i) => row(i + 1, `user-${i}`, `Friend${i + 1}`));
    let members = friends(20);
    serve((url) =>
      HttpResponse.json(
        board(members, { friendCount: 19, from: Number(url.searchParams.get('from')) })
      )
    );
    const user = userEvent.setup();
    renderPage('?view=friends&from=26');
    expect(await screen.findByText('Friend20')).toBeInTheDocument();
    expect(address).toContain('from=10');

    members = friends(60);
    await user.click(choice('Back to the champions'));
    await user.click(await screen.findByRole('button', { name: 'Further down the board' }));
    expect(await screen.findByText('Friend25')).toBeInTheDocument();
    await user.click(choice('Further down the board'));

    expect(await screen.findByText('Friend36')).toBeInTheDocument();
    expect(address).toContain('from=26');
  });
});

describe('LeaderboardsPage: the win-percentage words', () => {
  it.each([
    [
      'horse',
      'A horse joins the win-percentage board once she has entered 100 shows in the period.',
    ],
    [
      'player',
      'A player joins the win-percentage board once they have entered 100 shows in the period.',
    ],
  ])('for a %s', async (who, words) => {
    server.use(
      http.get(`${base}/api/v1/leaderboards/boards/:board`, () => HttpResponse.json(board([])))
    );
    renderPage(`?category=${who}-win-rate`);
    expect(await screen.findByText(words)).toBeInTheDocument();
  });
});
