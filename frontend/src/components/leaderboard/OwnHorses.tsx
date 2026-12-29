/**
 * "My horses in the running" (Equoria-yaagy.4; from pictures 9 and 10 of Q-DESK-1249, the
 * list alone): the player's own horses with their places on a horse board, best first, and
 * how far the horse one place higher is ahead. Pressing one turns the board to it.
 */
import { useId } from 'react';
import { LoadingRegion } from '@/components/ui/state';
import { counted, formatBoardFigure } from '@/lib/leaderboardFigures';
import { howHorsesJoin } from '@/lib/leaderboardWords';
import type { LeaderboardCategory, OwnHorseStanding, OwnHorseStandings } from '@/types/leaderboard';
import './standings.css';
import './championsBoard.css';

export interface OwnHorsesProps {
  /** A horse board: the only kind with such a list. */
  category: LeaderboardCategory;
  /** The server's answer, or undefined while it is not known. */
  data?: OwnHorseStandings;
  isError?: boolean;
  onRetry: () => void;
  onHorsePress: (_horse: OwnHorseStanding) => void;
  /** The horse the board is showing. */
  selectedHorseId?: number | null;
}

/** "37 EQ behind Blue Fox", "Level with Blue Fox", or "In the lead". */
function gapWords(category: LeaderboardCategory, ahead: OwnHorseStanding['ahead']): string {
  if (!ahead) return 'In the lead';
  const { difference, horseName } = ahead;
  if (difference === 0) return `Level with ${horseName}`;
  if (typeof difference === 'string') return `Less than 0.1% behind ${horseName}`;
  const gap =
    category === 'horse-earnings'
      ? counted(difference, 'EQ', 'EQ')
      : formatBoardFigure(category, difference);
  return `${gap} behind ${horseName}`;
}

export default function OwnHorses({
  category,
  data,
  isError = false,
  onRetry,
  onHorsePress,
  selectedHorseId,
}: OwnHorsesProps) {
  const headingId = useId();

  const renderHorses = () => {
    if (isError) {
      return (
        <div className="own-horses__words">
          <p role="alert">Couldn’t load your horses.</p>
          <button type="button" className="brass-plate" onClick={onRetry}>
            Retry
          </button>
        </div>
      );
    }
    if (!data) {
      return (
        <LoadingRegion label="Loading your horses" announceText={false}>
          <p className="own-horses__words">Loading your horses…</p>
        </LoadingRegion>
      );
    }
    if (data.horses.length === 0) {
      if (data.total === 0 && data.notRanked === 0) {
        return <p className="own-horses__words">You have no horses yet.</p>;
      }
      const how = howHorsesJoin(category);
      return (
        <div className="own-horses__words">
          <p>None of your horses is on this board yet.</p>
          {how && <p>{how}</p>}
        </div>
      );
    }
    return (
      <ol className="own-horses__list" role="list" aria-labelledby={headingId}>
        {data.horses.map((horse) => (
          <li key={horse.horseId}>
            <button
              type="button"
              className="own-horses__horse"
              aria-current={horse.horseId === selectedHorseId ? 'true' : undefined}
              onClick={() => onHorsePress(horse)}
            >
              <span className="own-horses__place">#{horse.rank.toLocaleString('en-US')}</span>{' '}
              <span className="own-horses__who">
                <span className="own-horses__name">{horse.horseName}</span>{' '}
                <span className="own-horses__gap">{gapWords(category, horse.ahead)}</span>
              </span>{' '}
              <span className="own-horses__figure">
                {formatBoardFigure(category, horse.primaryStat)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  };

  return (
    <section className="own-horses" aria-labelledby={headingId}>
      <div className="own-horses__board">
        <h2 id={headingId}>My horses in the running</h2>
        {renderHorses()}
      </div>
    </section>
  );
}
