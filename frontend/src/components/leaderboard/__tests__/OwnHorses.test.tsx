/**
 * "My horses in the running" (Equoria-yaagy.4; from pictures 9 and 10, the list alone).
 * Used by no page yet.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import OwnHorses, { type OwnHorsesProps } from '../OwnHorses';
import type { OwnHorseStanding } from '@/types/leaderboard';

const standing = (
  rank: number,
  horseName: string,
  primaryStat: number,
  ahead: OwnHorseStanding['ahead']
): OwnHorseStanding => ({
  horseId: rank,
  horseName,
  rank,
  primaryStat,
  secondaryStats: {},
  ahead,
});

const behind = (horseName: string, difference: number | 'less than 0.1') => ({
  horseId: 900,
  horseName,
  difference,
});

const three = [
  standing(1, 'Eclipse Heart', 99_998, null),
  standing(247, 'Elegant Beauty', 84_994, behind('Blue Fox', 37)),
  standing(1254, 'Foxglove', 4_120, behind('Evening Moon', 0)),
];

function draw(props: Partial<OwnHorsesProps> = {}) {
  const calls = { onHorsePress: vi.fn(), onRetry: vi.fn() };
  render(
    <OwnHorses
      category="horse-earnings"
      data={{ horses: three, total: 3, notRanked: 0 }}
      {...calls}
      {...props}
    />
  );
  return calls;
}

const rows = () =>
  within(screen.getByRole('list', { name: 'My horses in the running' })).getAllByRole('listitem');

describe('OwnHorses', () => {
  it('shows each horse’s place, name, figure and how far the next is', () => {
    draw();
    const [first, second, third] = rows();

    expect(first).toHaveTextContent(/#1\b.*Eclipse Heart.*In the lead.*99,998 EQ/);
    expect(second).toHaveTextContent(/#247.*Elegant Beauty.*37 EQ behind Blue Fox.*84,994 EQ/);
    expect(third).toHaveTextContent(/#1,254.*Foxglove.*Level with Evening Moon.*4,120 EQ/);
  });

  it.each([
    ['horse-points', 1, '1 point behind Blue Fox'],
    ['horse-wins', 2, '2 wins behind Blue Fox'],
    ['discipline', 1, '1 win behind Blue Fox'],
    ['horse-win-rate', 1.3, '1.3% behind Blue Fox'],
    ['horse-win-rate', 'less than 0.1', 'Less than 0.1% behind Blue Fox'],
    ['horse-win-rate', 0, 'Level with Blue Fox'],
  ] as const)('words the gap on %s: %s', (category, difference, words) => {
    const horses = [standing(9, 'Moonflower', 12, behind('Blue Fox', difference))];
    draw({ category, data: { horses, total: 1, notRanked: 0 } });

    expect(rows()[0]).toHaveTextContent(words);
  });

  it('hands over the horse that is pressed, and marks the one on show', async () => {
    const user = userEvent.setup();
    const { onHorsePress } = draw({ selectedHorseId: 247 });
    const press = screen.getByRole('button', { name: /Elegant Beauty/ });

    expect(press).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /Foxglove/ })).not.toHaveAttribute('aria-current');
    await user.click(press);

    expect(onHorsePress).toHaveBeenCalledWith(three[1]);
  });

  it('says it is loading while the list is not known', () => {
    draw({ data: undefined });

    expect(screen.getByRole('status', { name: 'Loading your horses' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('says it could not load, and reads again on Retry', async () => {
    const user = userEvent.setup();
    const { onRetry } = draw({ data: undefined, isError: true });

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load your horses.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it.each([
    ['horse-points', 'Earn Horse Points in a show to join.'],
    ['horse-earnings', 'Win prize money to join.'],
    ['horse-wins', 'Every horse that wins a show joins this board.'],
    ['discipline', 'Every horse that wins a show in the discipline joins this board.'],
    [
      'horse-win-rate',
      'A horse joins the win-percentage board once she has entered 100 shows in the period.',
    ],
  ] as const)('says how to join %s when none of the horses is on it', (category, how) => {
    draw({ category, data: { horses: [], total: 0, notRanked: 3 } });

    expect(screen.getByText('None of your horses is on this board yet.')).toBeInTheDocument();
    expect(screen.getByText(how)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('says so when the player has no horse at all', () => {
    draw({ data: { horses: [], total: 0, notRanked: 0 } });

    expect(screen.getByText('You have no horses yet.')).toBeInTheDocument();
    expect(screen.queryByText(/to join/)).not.toBeInTheDocument();
  });
});
