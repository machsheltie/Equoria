import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RosetteRail from '../RosetteRail';
import type { CategoryRanking } from '../UserRankDashboard';

const ranking = (category: string, rank: number, primaryStat: number): CategoryRanking => ({
  category,
  categoryLabel: category,
  rank,
  totalEntries: 1254,
  primaryStat,
  statLabel: '',
});

const rankings = [
  ranking('playerXp', 23, 12450),
  ranking('playerEarnings', 141, 31450),
  ranking('playerWins', 8, 46),
];

const rail = () => within(screen.getByRole('region', { name: 'Your rosettes' }));

describe('RosetteRail', () => {
  it('shows your place, how many are ranked and your figure on each player board', () => {
    render(<RosetteRail rankings={rankings} onOpenBoard={vi.fn()} />);
    const [xp, earnings, wins, winRate, ...rest] = rail().getAllByRole('button');
    expect(rest).toHaveLength(0);
    expect(xp).toHaveTextContent(/Player XP · Top 100.*#23 of 1,254.*12,450 XP/);
    expect(earnings).toHaveTextContent(/Player Earnings.*#141 of 1,254.*31,450 EQ/);
    expect(earnings).not.toHaveTextContent('Top');
    expect(wins).toHaveTextContent(/Player Wins · Top 10.*#8 of 1,254.*46 wins/);
    expect(winRate).toHaveTextContent(/Player Win %.*No place yet\. Enter 100 shows to join\./);
  });

  it.each([
    [10, 'Player XP · Top 10'],
    [11, 'Player XP · Top 100'],
    [100, 'Player XP · Top 100'],
    [101, 'Player XP'],
  ])('place %i is headed %s', (rank, words) => {
    render(<RosetteRail rankings={[ranking('playerXp', rank, 1)]} onOpenBoard={vi.fn()} />);
    const heading = within(rail().getAllByRole('button')[0]).getByText(/^Player XP/);
    expect(heading.textContent).toBe(words);
  });

  it('opens the board that is pressed, also one without a place', async () => {
    const user = userEvent.setup();
    const onOpenBoard = vi.fn();
    render(<RosetteRail rankings={rankings} onOpenBoard={onOpenBoard} />);
    for (const button of rail().getAllByRole('button')) {
      await user.click(button);
    }
    expect(onOpenBoard.mock.calls).toEqual([
      ['player-xp'],
      ['player-earnings'],
      ['player-wins'],
      ['player-win-rate'],
    ]);
  });

  it('shows four hooks and how to join when you have no place at all', () => {
    render(<RosetteRail rankings={[]} onOpenBoard={vi.fn()} />);
    expect(
      rail()
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual([
      'Player XP No place yet. Earn XP to join.',
      'Player Earnings No place yet. Win prize money to join.',
      'Player Wins No place yet. Win a show to join.',
      'Player Win % No place yet. Enter 100 shows to join.',
    ]);
  });

  it('says it is loading, and never says "no place" before it knows', () => {
    render(<RosetteRail rankings={[]} isLoading onOpenBoard={vi.fn()} />);
    expect(screen.getByRole('status', { name: 'Loading your rosettes' })).toBeInTheDocument();
    expect(screen.queryByText(/No place yet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says in words on the board that it is loading, and hangs no "no place" hooks', () => {
    const { container } = render(<RosetteRail rankings={[]} isLoading onOpenBoard={vi.fn()} />);
    const inSight = screen
      .getAllByText(/Loading your rosettes/)
      .filter((words) => !words.classList.contains('sr-only'));
    expect(inSight).toHaveLength(1);
    expect(container.querySelector('.rosette-rail__hook')).toBeNull();
  });

  it('says it could not load and tries again, and never says "no place"', async () => {
    const onRetry = vi.fn();
    render(
      <RosetteRail
        rankings={[]}
        isError
        errorMessage="The server is resting."
        onRetry={onRetry}
        onOpenBoard={vi.fn()}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load your rosettes. The server is resting."
    );
    expect(screen.queryByText(/No place yet/)).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
