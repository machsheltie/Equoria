/**
 * "Your rosettes" (Equoria-yaagy.3; Stacey's approved pictures, Q-DESK-1249): the
 * player's place on the four player boards. Pressing one opens its board. A board
 * without a place shows its empty hook and how to join.
 */
import { useId } from 'react';
import { LoadingRegion } from '@/components/ui/state';
import { boardNames } from '@/lib/api/leaderboards';
import { formatBoardFigure } from '@/lib/leaderboardFigures';
import type { LeaderboardCategory } from './LeaderboardCategorySelector';
import Rosette, { type RosetteMetal } from './Rosette';
import type { CategoryRanking } from './UserRankDashboard';
import './standings.css';
import './rosetteRail.css';

export interface RosetteRailProps {
  /** The rank summary's rankings: only the boards the player has a place on. */
  rankings: CategoryRanking[];
  isLoading?: boolean;
  isError?: boolean;
  /** User-safe words, never a raw server message. */
  errorMessage?: string;
  onRetry?: () => void;
  onOpenBoard: (_category: LeaderboardCategory) => void;
}

const playerBoards: { category: LeaderboardCategory; label: string; join: string }[] = [
  { category: 'player-xp', label: 'Player XP', join: 'Earn XP to join.' },
  { category: 'player-earnings', label: 'Player Earnings', join: 'Win prize money to join.' },
  { category: 'player-wins', label: 'Player Wins', join: 'Win a show to join.' },
  { category: 'player-win-rate', label: 'Player Win %', join: 'Enter 100 shows to join.' },
];

const honorOf = (rank: number): { metal: RosetteMetal; words: string } => {
  if (rank <= 10) return { metal: 'gold', words: ' · Top 10' };
  if (rank <= 100) return { metal: 'silver', words: ' · Top 100' };
  return { metal: 'navy', words: '' };
};

const Hook = () => (
  <svg className="rosette-rail__hook" viewBox="0 0 40 52" aria-hidden="true">
    <path d="M20 14 V30 C20 41 33 41 31 30" />
    <circle cx="20" cy="9" r="6" />
  </svg>
);

export default function RosetteRail({
  rankings,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  onOpenBoard,
}: RosetteRailProps) {
  const headingId = useId();

  const renderPlaces = () => {
    if (isLoading) {
      return (
        <LoadingRegion label="Loading your rosettes" className="rosette-rail__places">
          {playerBoards.map(({ category }) => (
            <span key={category} className="rosette-rail__place">
              <Hook />
            </span>
          ))}
        </LoadingRegion>
      );
    }
    if (isError) {
      return (
        <div className="rosette-rail__error">
          <p role="alert">Couldn&apos;t load your rosettes. {errorMessage}</p>
          {onRetry && (
            <button type="button" className="brass-plate" onClick={onRetry}>
              Try Again
            </button>
          )}
        </div>
      );
    }
    return (
      <ul className="rosette-rail__places">
        {playerBoards.map(({ category, label, join }) => {
          const ranking = rankings.find((r) => r.category === boardNames[category]);
          const honor = ranking && honorOf(ranking.rank);
          return (
            <li key={category}>
              <button
                type="button"
                className="rosette-rail__place"
                onClick={() => onOpenBoard(category)}
              >
                {honor ? <Rosette metal={honor.metal} star /> : <Hook />}
                <span className="rosette-rail__words">
                  <b>
                    {label}
                    {honor?.words}
                  </b>{' '}
                  {ranking ? (
                    <>
                      <span className="rosette-rail__rank">
                        #{ranking.rank.toLocaleString('en-US')} of{' '}
                        {ranking.totalEntries.toLocaleString('en-US')}
                      </span>{' '}
                      <span className="rosette-rail__figure">
                        {formatBoardFigure(category, ranking.primaryStat)}
                      </span>
                    </>
                  ) : (
                    <span className="rosette-rail__join">No place yet. {join}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <section className="rosette-rail" aria-labelledby={headingId}>
      <div className="rosette-rail__board">
        <h2 id={headingId}>Your rosettes</h2>
        {renderPlaces()}
      </div>
    </section>
  );
}
