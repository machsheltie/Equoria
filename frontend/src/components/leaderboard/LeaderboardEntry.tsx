/**
 * LeaderboardEntry Component
 *
 * Displays a single leaderboard entry row with rank badge, horse/owner name,
 * primary stat, secondary stats, rank change indicator, and current user
 * highlighting.
 *
 * Features:
 * - RankBadge integration for visual rank display
 * - Current user highlighting (dark blue tinted background, blue border)
 * - Rank change indicators (green up, red down, gray unchanged)
 * - Category-specific secondary stat display
 * - Clickable rows with hover effect
 * - Accessible row role and keyboard interaction
 *
 * Story 5-5: Leaderboards - Task 2
 */

import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { CrestBadge } from '@/components/crest/CrestBadge';
import Currency from '@/components/ui/Currency';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import RankBadge from './RankBadge';
import type { LeaderboardCategory } from './LeaderboardCategorySelector';
import './ClubStandings.css';

/**
 * Data shape for a single leaderboard entry, matching the backend API response.
 */
export interface LeaderboardEntryData {
  rank: number;
  horseId?: number;
  horseName?: string;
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

/**
 * Props for the LeaderboardEntry component.
 */
export interface LeaderboardEntryProps {
  entry: LeaderboardEntryData;
  category: LeaderboardCategory;
  onClick?: () => void;
  isClickable?: boolean;
  /** The owner's small crest, when the crests are open and she has one. */
  crest?: StoredCrest | null;
  crestCatalog?: CrestCatalogReady | null;
}

/**
 * Renders the rank change indicator showing position movement.
 */
const RankChangeIndicator = ({ rankChange }: { rankChange?: number }) => {
  if (rankChange === undefined || rankChange === null) {
    return null;
  }

  if (rankChange > 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-sm"
        style={{ color: 'var(--status-success)' }}
        data-testid="rank-change"
      >
        <TrendingUp size={14} aria-hidden="true" />
        <span>+{rankChange}</span>
      </span>
    );
  }

  if (rankChange < 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-sm"
        style={{ color: 'var(--status-error)' }}
        data-testid="rank-change"
      >
        <TrendingDown size={14} aria-hidden="true" />
        <span>{rankChange}</span>
      </span>
    );
  }

  // rankChange === 0
  return (
    <span
      className="inline-flex items-center gap-0.5 text-sm"
      style={{ color: 'var(--text-muted)' }}
      data-testid="rank-change"
    >
      <Minus size={14} aria-hidden="true" />
      <span>{'\u2014'}</span>
    </span>
  );
};

/**
 * Formats the primary stat value based on the leaderboard category.
 * Earnings render as EQ via the canonical Currency component
 * (DECISIONS.md §9 — game currency is never USD-formatted).
 */
const formatPrimaryStat = (value: number, category: LeaderboardCategory): React.ReactNode => {
  if (category === 'player-win-rate' || category === 'horse-win-rate') {
    return `${value}%`;
  }
  if (category === 'player-earnings' || category === 'horse-earnings') {
    return <Currency amount={value} />;
  }
  return String(value);
};

/**
 * Renders category-specific secondary stats: the wins and shows behind a
 * record board. The XP, points and earnings boards have none.
 */
const SecondaryStats = ({
  stats,
  category,
}: {
  stats: LeaderboardEntryData['secondaryStats'];
  category: LeaderboardCategory;
}) => {
  const showsLabel = 'Shows';
  switch (category) {
    case 'player-win-rate':
    case 'horse-win-rate':
      return (
        <div className="flex gap-4 text-sm text-slate-400">
          {stats.wins !== undefined && (
            <span data-testid="secondary-stat-wins">Wins: {stats.wins}</span>
          )}
          {stats.totalCompetitions !== undefined && (
            <span data-testid="secondary-stat-competitions">
              {showsLabel}: {stats.totalCompetitions}
            </span>
          )}
        </div>
      );
    case 'player-wins':
    case 'horse-wins':
    case 'discipline':
      return (
        <div className="flex gap-4 text-sm text-slate-400">
          {stats.totalCompetitions !== undefined && (
            <span data-testid="secondary-stat-competitions">
              {showsLabel}: {stats.totalCompetitions}
            </span>
          )}
        </div>
      );
    default:
      return null;
  }
};

/** A club's name, what it is for, its size, and whether the viewer belongs to it. */
const ClubName = ({ entry }: { entry: LeaderboardEntryData }) => (
  <div className="club-standing">
    <div className="club-standing__name">{entry.clubName}</div>
    <div className="club-standing__about">
      {entry.clubCategory} · {entry.memberCount} {entry.memberCount === 1 ? 'member' : 'members'}
    </div>
    {entry.isCurrentUser && <div className="club-standing__yours">Your club</div>}
  </div>
);

/**
 * LeaderboardEntry displays a single row in the leaderboard table.
 * It includes a rank badge, horse/owner information, stats, rank change
 * indicator, and supports click handling and current user highlighting.
 */
const LeaderboardEntryComponent = ({
  entry,
  category,
  onClick,
  isClickable = false,
  crest,
  crestCatalog = null,
}: LeaderboardEntryProps) => {
  const isClubRow = category === 'club-wins';
  const highlightColor = 'rgba(37,99,235,0.6)';
  const rowStyle: React.CSSProperties = entry.isCurrentUser
    ? {
        backgroundColor: 'rgba(37,99,235,0.15)',
        // An inset highlight keeps the club row columns aligned with the header.
        ...(isClubRow
          ? { boxShadow: `inset 0 0 0 2px ${highlightColor}` }
          : { border: `2px solid ${highlightColor}` }),
      }
    : {};

  const handleClick = () => {
    if (isClickable && onClick) {
      onClick();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isClickable && onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <div
      className={`${isClubRow ? 'club-standing-row' : 'flex items-center gap-4 px-4 py-3'} rounded-lg ${
        isClickable ? 'cursor-pointer hover:bg-[rgba(37,99,235,0.08)]' : ''
      } ${entry.isCurrentUser ? 'font-semibold' : ''}`}
      style={rowStyle}
      data-testid="leaderboard-entry"
      role="row"
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={isClickable ? 0 : undefined}
    >
      {/* Rank Badge */}
      <div className={isClubRow ? 'leaderboard-rank' : 'flex-shrink-0'}>
        <RankBadge rank={entry.rank} size="medium" />
      </div>

      {/* Rank Change */}
      {!isClubRow && (
        <div className="flex-shrink-0 w-12">
          <RankChangeIndicator rankChange={entry.rankChange} />
        </div>
      )}

      {isClubRow ? (
        <ClubName entry={entry} />
      ) : (
        /* Horse/Owner Name */
        <div className="flex-1 min-w-0">
          {entry.horseName && (
            <div className="truncate font-medium text-[rgb(220,235,255)]">{entry.horseName}</div>
          )}
          <div className="truncate text-sm text-slate-400">
            <CrestBadge catalog={crestCatalog} crest={crest} />
            {entry.ownerName}
          </div>
        </div>
      )}

      {/* Primary Stat */}
      <div className="flex-shrink-0 text-right" data-testid="primary-stat">
        <span className="text-lg font-bold text-[rgb(220,235,255)]">
          {formatPrimaryStat(entry.primaryStat, category)}
        </span>
      </div>

      {/* Secondary Stats */}
      {!isClubRow && (
        <div className="hidden md:block flex-shrink-0 w-40 text-right">
          <SecondaryStats stats={entry.secondaryStats} category={category} />
        </div>
      )}
    </div>
  );
};

export default LeaderboardEntryComponent;
