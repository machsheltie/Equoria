/**
 * The leaderboards' shared types (Equoria-yaagy.4). They live here so the api, the hooks and
 * the page parts do not depend on any one component.
 */

/**
 * The boards of the leaderboard redesign (Equoria-y3nia, owner rulings q10, q11,
 * q40): four player boards, four horse boards and one board per discipline. The
 * club board ranks clubs by their members' wins (Q-DESK-883 B, Equoria-1dhvv).
 */
export type LeaderboardCategory =
  | 'player-xp'
  | 'player-earnings'
  | 'player-wins'
  | 'player-win-rate'
  | 'horse-points'
  | 'horse-earnings'
  | 'horse-wins'
  | 'horse-win-rate'
  | 'discipline'
  | 'club-wins';

/**
 * The two periods every board has: counted over the whole game, or over the
 * current game month (Eastern time).
 */
export type TimePeriod = 'overall' | 'monthly';

/** Who is ranked: every player, or the viewer and their friends (Q-DESK-883, Equoria-korit.3). */
export type LeaderboardScope = 'everyone' | 'friends';

/** One row of a board, as the backend sends it. */
export interface LeaderboardEntryData {
  rank: number;
  horseId?: number;
  horseName?: string;
  /** Horse rows only: her picture and breed, each null when she has none. */
  imageUrl?: string | null;
  breedName?: string | null;
  /** null on a club row, which names no player. */
  ownerId: string | null;
  ownerName: string | null;
  /** Club rows only. */
  clubId?: number;
  clubName?: string;
  clubCategory?: string;
  memberCount?: number;
  primaryStat: number;
  secondaryStats: {
    level?: number;
    totalCompetitions?: number;
    wins?: number;
    winRate?: number;
    totalPrizeMoney?: number;
  };
  isCurrentUser: boolean;
  rankChange?: number;
}

/** The player's place on one of the boards of the rank summary. */
export interface CategoryRanking {
  category: string;
  categoryLabel: string;
  rank: number;
  totalEntries: number;
  primaryStat: number;
  statLabel: string;
}

/** A player's best ranking achievement in a category. */
export interface BestRanking {
  category: string;
  categoryLabel: string;
  rank: number;
  achievement: string;
}

/** One of the player's own horses on a horse board (GET /boards/:board/myHorses). */
export interface OwnHorseStanding {
  horseId: number;
  horseName: string;
  rank: number;
  primaryStat: number;
  secondaryStats: LeaderboardEntryData['secondaryStats'];
  /**
   * The horse one place higher, null for first place. The difference is in the board's own
   * unit, 0 when level; a win % gap too small for one decimal is told in words.
   */
  ahead: { horseId: number; horseName: string; difference: number | 'less than 0.1' } | null;
}

export interface OwnHorseStandings {
  /** Best place first. */
  horses: OwnHorseStanding[];
  /** How many of the player's horses are on the board, and how many are not. */
  total: number;
  notRanked: number;
}

/**
 * The horse to mark and focus, on the board or on the stand. A new object for every press,
 * so pressing the same horse again moves the focus again.
 */
export interface BoardMark {
  horseId: number;
}
