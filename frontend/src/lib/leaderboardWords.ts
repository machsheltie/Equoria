/**
 * The words of the champions' board and the own-horses list (Equoria-yaagy.4; Stacey's
 * approved pictures, Q-DESK-1249): the board's title, its column names and why a board is
 * empty. The empty words are those of the page before the redesign, kept word for word.
 */
import type { LeaderboardCategory, LeaderboardScope, TimePeriod } from '@/types/leaderboard';

export type RankedKind = 'player' | 'horse' | 'club';

/** What a board ranks. */
export function rankedKind(category: LeaderboardCategory): RankedKind {
  if (category === 'club-wins') return 'club';
  return category === 'discipline' || category.startsWith('horse-') ? 'horse' : 'player';
}

const titles: Record<Exclude<LeaderboardCategory, 'discipline'>, string> = {
  'player-xp': 'Most player XP',
  'player-earnings': 'Most prize money',
  'player-wins': 'Most show wins',
  'player-win-rate': 'Best win rate',
  'horse-points': 'Most Horse Points',
  'horse-earnings': 'Most prize money',
  'horse-wins': 'Most show wins',
  'horse-win-rate': 'Best win rate',
  'club-wins': 'Most club wins',
};

/** `discipline` is the discipline's name, for the discipline board. */
export function boardTitle(category: LeaderboardCategory, discipline?: string): string {
  if (category !== 'discipline') return titles[category];
  return discipline ? `Most wins in ${discipline}` : 'Most wins';
}

const rankedNames: Record<RankedKind, string> = {
  player: 'Players',
  horse: 'Horses',
  club: 'Clubs',
};

export function boardAbout(
  category: LeaderboardCategory,
  period: TimePeriod,
  scope: LeaderboardScope
): string {
  const kind = rankedKind(category);
  const when = period === 'monthly' ? 'this month' : 'over the whole game';
  const whose =
    scope === 'friends' && kind !== 'club'
      ? kind === 'horse'
        ? 'Your horses and your friends’ horses'
        : 'You and your friends'
      : rankedNames[kind];
  return `${whose}, ${when}`;
}

/** The name of the column of figures. */
export const figureNames: Record<LeaderboardCategory, string> = {
  'player-xp': 'XP',
  'player-earnings': 'Earnings',
  'player-wins': 'Wins',
  'player-win-rate': 'Win %',
  'horse-points': 'Points',
  'horse-earnings': 'Earnings',
  'horse-wins': 'Wins',
  'horse-win-rate': 'Win %',
  discipline: 'Wins',
  'club-wins': 'Wins',
};

const winRateJoin = (who: 'player' | 'horse') =>
  `A ${who} joins the win-percentage board once ${who === 'horse' ? 'she has' : 'they have'} entered 100 shows in the period.`;

const wholeGameEmpty: Partial<Record<LeaderboardCategory, { title: string; description: string }>> =
  {
    'player-win-rate': {
      title: 'No player has entered 100 shows yet',
      description: winRateJoin('player'),
    },
    'horse-win-rate': {
      title: 'No horse has entered 100 shows yet',
      description: winRateJoin('horse'),
    },
    'player-wins': {
      title: 'No player has won a show yet',
      description: 'Every player whose horse wins a show joins this board.',
    },
    'horse-wins': {
      title: 'No horse has won a show yet',
      description: 'Every horse that wins a show joins this board.',
    },
    discipline: {
      title: 'No horse has won in this discipline yet',
      description: 'Every horse that wins a show in the discipline joins this board.',
    },
  };

/** Why a board has nobody on it. A Friends board speaks for the group alone. */
export function emptyBoardWords(
  category: LeaderboardCategory,
  period: TimePeriod,
  scope: LeaderboardScope
): { title: string; description?: string } {
  if (category === 'club-wins') {
    return {
      title: period === 'monthly' ? 'No club has a win this month' : 'No club has a win yet',
      description: 'A club joins this board when one of its members wins a show.',
    };
  }
  if (scope === 'friends') {
    if (category === 'player-win-rate') return { title: 'None of you has entered 100 shows yet.' };
    if (category === 'horse-win-rate') {
      return { title: 'None of your horses has entered 100 shows yet.' };
    }
    return { title: 'None of you is on this board yet.' };
  }
  return (
    wholeGameEmpty[category] ?? {
      title: 'No entries found',
      description: 'There are no entries for this leaderboard yet.',
    }
  );
}

/** How a horse gets onto a horse board. */
export function howHorsesJoin(category: LeaderboardCategory): string | undefined {
  if (category === 'horse-points') return 'Earn Horse Points in a show to join.';
  if (category === 'horse-earnings') return 'Win prize money to join.';
  return wholeGameEmpty[category]?.description;
}
