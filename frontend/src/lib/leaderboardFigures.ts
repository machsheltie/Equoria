/**
 * The words for a figure on a leaderboard (Equoria-yaagy.3): the same on the winners'
 * stand, on the player's rosettes and on the board's rows.
 */
import type { LeaderboardCategory } from '@/types/leaderboard';

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** "1 win", "1,254 wins". */
export const counted = (value: number, one: string, many = `${one}s`) =>
  `${grouped.format(value)} ${value === 1 ? one : many}`;

const wordsFor: Record<LeaderboardCategory, (_value: number) => string> = {
  'player-xp': (value) => counted(value, 'XP', 'XP'),
  'player-earnings': (value) => counted(value, 'EQ', 'EQ'),
  'player-wins': (value) => counted(value, 'win'),
  'player-win-rate': (value) => `${grouped.format(value)}%`,
  'horse-points': (value) => counted(value, 'point'),
  'horse-earnings': (value) => counted(value, 'EQ', 'EQ'),
  'horse-wins': (value) => counted(value, 'win'),
  'horse-win-rate': (value) => `${grouped.format(value)}%`,
  discipline: (value) => counted(value, 'win'),
  'club-wins': (value) => counted(value, 'win'),
};

/** The board's figure with its unit: "98,400 EQ", "1 win", "72.5%". */
export const formatBoardFigure = (category: LeaderboardCategory, value: number) =>
  wordsFor[category](value);

/** What stands behind the figure, "from 58 shows", or null when the board has nothing. */
export function formatBoardBacking(
  category: LeaderboardCategory,
  { wins, totalCompetitions }: { wins?: number; totalCompetitions?: number }
): string | null {
  // No board ranks a record from no shows: the monthly discipline board sends 0 of 0 for
  // "not counted", beside a real number of wins.
  if (!totalCompetitions) return null;
  const shows = `from ${counted(totalCompetitions, 'show')}`;
  switch (category) {
    case 'player-wins':
    case 'horse-wins':
    case 'discipline':
      return shows;
    case 'player-win-rate':
    case 'horse-win-rate':
      return wins === undefined ? null : `${counted(wins, 'win')} ${shows}`;
    default:
      return null;
  }
}
