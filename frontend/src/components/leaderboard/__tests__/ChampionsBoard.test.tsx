/**
 * The champions' board (Equoria-yaagy.4; Stacey's approved pictures, Q-DESK-1249): the
 * places below the stand, its choices and its states. Used by no page yet.
 */
import { MemoryRouter } from 'react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ChampionsBoard, { type ChampionsBoardProps } from '../ChampionsBoard';
import type { LeaderboardResponse } from '@/lib/api/leaderboards';
import type { LeaderboardEntryData } from '@/types/leaderboard';

const horse = (rank: number, more: Partial<LeaderboardEntryData> = {}): LeaderboardEntryData => ({
  rank,
  horseId: 100 + rank,
  horseName: `Horse ${rank}`,
  ownerId: `owner-${rank}`,
  ownerName: `Owner ${rank}`,
  primaryStat: 10_000 - rank,
  secondaryStats: {},
  isCurrentUser: false,
  imageUrl: '/images/breeds/morgan/goldenpalomino.webp',
  breedName: 'Morgan',
  ...more,
});

const player = (rank: number, more: Partial<LeaderboardEntryData> = {}): LeaderboardEntryData => ({
  rank,
  ownerId: `owner-${rank}`,
  ownerName: `Player ${rank}`,
  primaryStat: 1000 - rank,
  secondaryStats: {},
  isCurrentUser: false,
  ...more,
});

/** Places `from` to `to` of a board, as a turn's reply holds them. */
const turn = (
  from: number,
  to: number,
  total: number,
  row: (_rank: number) => LeaderboardEntryData = horse
): LeaderboardResponse => ({
  from,
  totalEntries: total,
  entries: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => row(from + i)),
});

function draw(props: Partial<ChampionsBoardProps> = {}) {
  const calls = {
    onPeriodChange: vi.fn(),
    onScopeChange: vi.fn(),
    onTurn: vi.fn(),
    onRetry: vi.fn(),
    onHorseClick: vi.fn(),
  };
  const full: ChampionsBoardProps = {
    category: 'horse-earnings',
    period: 'overall',
    scope: 'everyone',
    data: turn(4, 14, 1254),
    ...calls,
    ...props,
  };
  const view = render(<ChampionsBoard {...full} />, { wrapper: MemoryRouter });
  const redraw = (next: Partial<ChampionsBoardProps>) =>
    view.rerender(<ChampionsBoard {...full} {...next} />);
  return { ...view, ...calls, redraw };
}

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const columns = () =>
  screen.getAllByRole('columnheader').map((header) => header.textContent?.trim());

describe('ChampionsBoard', () => {
  it('names the board and shows its places in a table with named columns', () => {
    draw();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Leaderboards');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Most prize money');
    expect(screen.getByText('Horses, over the whole game')).toBeInTheDocument();
    expect(columns()).toEqual(['Place', 'Horse', 'Earnings']);
    expect(rows()).toHaveLength(11);
    expect(rows()[0]).toHaveTextContent(/4.*Horse 4.*Owner 4.*9,996 EQ/);
  });

  it.each([
    ['player-xp', 'overall', 'Most player XP', 'Players, over the whole game', 'XP'],
    ['horse-win-rate', 'monthly', 'Best win rate', 'Horses, this month', 'Win %'],
    ['discipline', 'monthly', 'Most wins in Dressage', 'Horses, this month', 'Wins'],
    ['club-wins', 'overall', 'Most club wins', 'Clubs, over the whole game', 'Wins'],
  ] as const)('heads the %s board, %s', (category, period, title, about, figure) => {
    draw({ category, period, discipline: 'Dressage', data: turn(4, 4, 4, player) });

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(title);
    expect(screen.getByText(about)).toBeInTheDocument();
    expect(columns()[2]).toBe(figure);
  });

  it('shows a horse with her picture, or her halter while she has no painting', () => {
    draw({
      data: {
        from: 4,
        totalEntries: 5,
        entries: [horse(4), horse(5, { imageUrl: null, breedName: 'Knabstrupper' })],
      },
    });
    const [painted, unpainted] = rows();

    expect(painted.querySelector('img')).toHaveAttribute(
      'src',
      '/images/breeds/morgan/goldenpalomino.webp'
    );
    expect(unpainted.querySelector('img')).toHaveAttribute(
      'src',
      '/images/leaderboard/halter.webp'
    );
  });

  it('stops asking for a picture when the painting and the halter both fail', () => {
    draw({ data: turn(4, 4, 4) });
    const source = () => rows()[0].querySelector('img')?.getAttribute('src');
    const asked = [source()];

    for (let failure = 0; failure < 5; failure += 1) {
      fireEvent.error(rows()[0].querySelector('img') as HTMLImageElement);
      if (source() !== asked.at(-1)) asked.push(source());
    }

    expect(asked).toEqual([
      '/images/breeds/morgan/goldenpalomino.webp',
      '/images/leaderboard/halter.webp',
    ]);
  });

  it('opens the horse of the row that is pressed, by mouse and by keyboard', async () => {
    const user = userEvent.setup();
    const { onHorseClick } = draw();

    await user.click(screen.getByRole('button', { name: 'Horse 5' }));
    screen.getByRole('button', { name: 'Horse 6' }).focus();
    await user.keyboard('{Enter}');

    expect(onHorseClick.mock.calls.map(([entry]) => entry.horseId)).toEqual([105, 106]);
  });

  it('has no press on a board of players, and a rosette by each name', () => {
    draw({ category: 'player-xp', data: turn(4, 5, 5, player) });

    expect(screen.queryByRole('button', { name: 'Player 4' })).not.toBeInTheDocument();
    expect(rows()[0].querySelector('.standings-rosette')).not.toBeNull();
    expect(columns()).toEqual(['Place', 'Player', 'XP']);
  });

  it('marks the player’s own row with the You ribbon', () => {
    draw({
      data: { from: 4, totalEntries: 5, entries: [horse(4), horse(5, { isCurrentUser: true })] },
    });

    expect(rows()[0]).not.toHaveTextContent('You');
    expect(within(rows()[1]).getByText('You')).toBeInTheDocument();
    expect(rows()[1]).toHaveClass('board-row--you');
  });

  it('focuses and marks the horse asked for, again on each new press', () => {
    const { redraw } = draw({ mark: { horseId: 106 } });
    const press = screen.getByRole('button', { name: 'Horse 6' });

    expect(press).toHaveFocus();
    expect(rows()[2]).toHaveClass('board-row--marked');

    press.blur();
    redraw({ mark: { horseId: 106 } });
    expect(press).toHaveFocus();
  });

  it('uses a mark once: the board turned away and back leaves the keyboard alone', () => {
    const mark = { horseId: 106 };
    const { redraw } = draw({ mark });
    expect(screen.getByRole('button', { name: 'Horse 6' })).toHaveFocus();

    redraw({ mark, data: turn(15, 25, 1254) });
    redraw({ mark, data: turn(4, 14, 1254) });

    expect(screen.getByRole('button', { name: 'Horse 6' })).not.toHaveFocus();
    expect(rows()[2]).toHaveClass('board-row--marked');
  });

  it('writes what a club is for, its size, and which is yours, with your clubs above', () => {
    const club = (rank: number): LeaderboardEntryData => ({
      ...player(rank),
      ownerId: null,
      ownerName: null,
      clubId: rank,
      clubName: `Club ${rank}`,
      clubCategory: 'Dressage',
      memberCount: 1,
      isCurrentUser: rank === 4,
    });
    draw({
      category: 'club-wins',
      data: {
        ...turn(4, 4, 4, club),
        yourClubs: [{ clubId: 4, clubName: 'Club 4', rank: 4, wins: 996 }],
      },
    });

    expect(screen.getByRole('list', { name: 'Your clubs' })).toHaveTextContent('Club 4: 4th');
    expect(rows()[0]).toHaveTextContent(/Club 4.*Dressage · 1 member.*996 wins/);
    expect(within(rows()[0]).getByText('Your club')).toBeInTheDocument();
  });

  it('prints no shows for the monthly discipline board, which sends none', () => {
    draw({
      category: 'discipline',
      period: 'monthly',
      discipline: 'Dressage',
      data: {
        from: 4,
        totalEntries: 4,
        entries: [horse(4, { primaryStat: 3, secondaryStats: { wins: 0, totalCompetitions: 0 } })],
      },
    });

    expect(rows()[0]).toHaveTextContent('3 wins');
    expect(rows()[0]).not.toHaveTextContent(/0 (shows|wins)/);
  });

  describe('the choices', () => {
    it('presses the period and the ribbon on show, and hands over the other', async () => {
      const user = userEvent.setup();
      const { onPeriodChange, onScopeChange } = draw();
      const button = (name: string) => screen.getByRole('button', { name });

      expect(button('Overall')).toHaveAttribute('aria-pressed', 'true');
      expect(button('Everyone')).toHaveAttribute('aria-pressed', 'true');
      await user.click(button('Monthly'));
      await user.click(button('Friends'));

      expect(onPeriodChange).toHaveBeenCalledWith('monthly');
      expect(onScopeChange).toHaveBeenCalledWith('friends');
    });

    it('has no ribbons on the club board', () => {
      draw({ category: 'club-wins', data: turn(4, 4, 4, player) });

      expect(screen.queryByRole('button', { name: 'Friends' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Everyone' })).not.toBeInTheDocument();
    });

    it('stays usable while the board loads and after it fails', () => {
      for (const state of [{ data: undefined }, { data: undefined, isError: true }]) {
        const { unmount } = draw(state);

        expect(screen.getByRole('button', { name: 'Monthly' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Friends' })).toBeEnabled();
        unmount();
      }
    });
  });

  describe('turning the board', () => {
    const foot = () => screen.getByTestId('board-foot');

    it('counts the places and goes further down from the first turn', async () => {
      const user = userEvent.setup();
      const { onTurn } = draw();

      expect(foot()).toHaveTextContent('Places 4 to 14 of 1,254');
      expect(screen.queryByRole('button', { name: 'Back to the champions' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Further down the board' }));

      expect(onTurn).toHaveBeenCalledWith(15);
    });

    it('goes back to the champions from further down', async () => {
      const user = userEvent.setup();
      const { onTurn } = draw({ data: turn(15, 25, 1254) });

      expect(foot()).toHaveTextContent('15 to 25 of 1,254');
      await user.click(screen.getByRole('button', { name: 'Back to the champions' }));

      expect(onTurn).toHaveBeenCalledWith(4);
    });

    it('stops at the end of the board', () => {
      draw({ data: turn(15, 20, 20) });

      expect(screen.queryByRole('button', { name: 'Further down the board' })).toBeNull();
    });

    it('offers the way back when the board no longer reaches the turn', () => {
      draw({ data: { from: 26, totalEntries: 20, entries: [] } });

      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Back to the champions' })).toBeInTheDocument();
    });

    it('draws no table when the stand holds the whole board', () => {
      draw({ data: turn(4, 3, 3) });

      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(foot()).toHaveTextContent('3 horses on this board');
    });
  });

  describe('the keyboard across turns', () => {
    const further = 'Further down the board';
    const back = 'Back to the champions';
    const press = async (name: string) => {
      const user = userEvent.setup();
      screen.getByRole('button', { name }).focus();
      await user.keyboard('{Enter}');
      return user;
    };

    it('keeps the pressed control while a turn loads, and a second press does nothing', async () => {
      const { onTurn, redraw } = draw();
      const pressed = screen.getByRole('button', { name: further });
      const user = await press(further);

      redraw({ data: undefined });
      expect(pressed).toHaveFocus();
      expect(pressed).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('status', { name: 'Loading the leaderboard' })).toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(onTurn).toHaveBeenCalledOnce();

      redraw({ data: turn(15, 25, 1254) });
      expect(pressed).toHaveFocus();
      expect(pressed).not.toHaveAttribute('aria-disabled');
    });

    it.each(['loading', 'cached'])(
      'hands the keyboard to the way down on arriving back at place 4 (%s turn)',
      async (kind) => {
        const { redraw } = draw({ data: turn(15, 25, 1254) });
        await press(back);

        if (kind === 'loading') redraw({ data: undefined });
        redraw({ data: turn(4, 14, 1254) });

        expect(screen.getByRole('button', { name: further })).toHaveFocus();
      }
    );

    it.each(['loading', 'cached'])(
      'hands the keyboard to the way back on arriving at the last turn (%s turn)',
      async (kind) => {
        const { redraw } = draw({ data: turn(15, 25, 30) });
        await press(further);

        if (kind === 'loading') redraw({ data: undefined });
        redraw({ data: turn(26, 30, 30) });

        expect(screen.getByRole('button', { name: back })).toHaveFocus();
      }
    );

    it('gives the keyboard to Retry when a turn fails, and keeps it on the way on', async () => {
      const { onRetry, redraw } = draw();
      const user = await press(further);
      redraw({ data: undefined });

      redraw({ data: undefined, isError: true });
      expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onRetry).toHaveBeenCalledOnce();

      redraw({ data: undefined });
      expect(screen.getByRole('button', { name: further })).toHaveFocus();
      redraw({ data: turn(15, 25, 1254) });
      expect(screen.getByRole('button', { name: further })).toHaveFocus();
    });

    it('puts the keyboard on the board’s title when no control is left', async () => {
      const { redraw } = draw();
      await press(further);

      redraw({ data: turn(15, 14, 3) });

      expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    });

    it('takes no keyboard from a player who has moved on while the turn loads', async () => {
      const { redraw } = draw({ data: turn(15, 25, 1254) });
      await press(back);
      redraw({ data: undefined });

      screen.getByRole('button', { name: 'Monthly' }).focus();
      redraw({ data: turn(4, 14, 1254) });

      expect(screen.getByRole('button', { name: 'Monthly' })).toHaveFocus();
    });

    it('shows no turn of another board while that board loads', () => {
      const { redraw } = draw();

      redraw({ period: 'monthly', data: undefined });

      expect(screen.queryByRole('button', { name: further })).not.toBeInTheDocument();
    });
  });

  describe('among friends', () => {
    it('says whose places these are and how many there are', () => {
      draw({ scope: 'friends', data: { ...turn(4, 6, 6), friendCount: 2 } });

      expect(
        screen.getByText('Your horses and your friends’ horses, over the whole game')
      ).toBeInTheDocument();
      expect(screen.getByTestId('board-foot')).toHaveTextContent('6 horses among friends');
    });

    it('invites a player with no friends, and draws no board', () => {
      draw({ scope: 'friends', data: { from: 4, totalEntries: 0, entries: [], friendCount: 0 } });

      expect(
        screen.getByText('Add a friend and you will be ranked here together.')
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Find a player' })).toHaveAttribute(
        'href',
        '/players'
      );
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it.each([
      ['horse-earnings', 'None of you is on this board yet.'],
      ['horse-win-rate', 'None of your horses has entered 100 shows yet.'],
      ['player-win-rate', 'None of you has entered 100 shows yet.'],
    ] as const)('has the group’s own empty words on %s', (category, words) => {
      draw({
        category,
        scope: 'friends',
        data: { from: 4, totalEntries: 0, entries: [], friendCount: 2 },
      });

      expect(screen.getByText(words)).toBeInTheDocument();
    });
  });

  describe('states', () => {
    const empty = { from: 4, totalEntries: 0, entries: [] };

    it.each([
      ['horse-wins', 'overall', 'No horse has won a show yet'],
      ['player-win-rate', 'overall', 'No player has entered 100 shows yet'],
      ['club-wins', 'monthly', 'No club has a win this month'],
      ['horse-points', 'overall', 'No entries found'],
    ] as const)('says why the %s board is empty', (category, period, words) => {
      draw({ category, period, data: empty });

      expect(screen.getByText(words)).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('says it is loading while the board is not known', () => {
      draw({ data: undefined });

      expect(screen.getByRole('status', { name: 'Loading the leaderboard' })).toBeInTheDocument();
      expect(screen.queryByText('No entries found')).not.toBeInTheDocument();
    });

    it('says it could not load, and reads again on Retry', async () => {
      const user = userEvent.setup();
      const { onRetry } = draw({ data: undefined, isError: true });

      expect(screen.getByRole('alert')).toHaveTextContent('Failed to load leaderboard data');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Retry' }));

      expect(onRetry).toHaveBeenCalledOnce();
    });
  });
});
