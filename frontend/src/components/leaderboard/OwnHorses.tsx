/**
 * "My horses in the running" (Equoria-yaagy.4; from pictures 9 and 10 of Q-DESK-1249, the
 * list alone): the player's own horses with their places on a horse board, best first, and
 * how far the horse one place higher is ahead. Pressing one turns the board to it.
 */
import { useId } from 'react';
import { LoadingRegion } from '@/components/ui/state';
import { formatBoardFigure } from '@/lib/leaderboardFigures';
import { howHorsesJoin } from '@/lib/leaderboardWords';
import type { LeaderboardCategory, OwnHorseStanding, OwnHorseStandings } from '@/types/leaderboard';
import './standings.css';
import './championsBoard.css';
import './ownHorses.css';

/** How many are shown at a time, best first. */
export const ownHorsesPerTurn = 3;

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
  /** How many of the player's horses stand before the first one shown. */
  skip?: number;
  /** Shows the horses after the first `skip`. Without it there are no signs. */
  onTurn?: (_skip: number) => void;
}

/** "37 EQ behind Blue Fox", "Level with Blue Fox", or "In the lead". */
function gapWords(category: LeaderboardCategory, ahead: OwnHorseStanding['ahead']): string {
  if (!ahead) return 'In the lead';
  const { difference, horseName } = ahead;
  if (difference === 0) return `Level with ${horseName}`;
  if (typeof difference === 'string') return `Less than 0.1% behind ${horseName}`;
  return `${formatBoardFigure(category, difference)} behind ${horseName}`;
}

export default function OwnHorses({
  category,
  data,
  isError = false,
  onRetry,
  onHorsePress,
  selectedHorseId,
  skip = 0,
  onTurn,
}: OwnHorsesProps) {
  const headingId = useId();

  /** "3 of 12" and the board's own signs, only for a player with more than fit. */
  const renderFoot = ({ horses, total }: OwnHorseStandings) => {
    if (!onTurn || total <= ownHorsesPerTurn) return null;
    const last = skip + horses.length;
    return (
      <div className="own-horses__foot">
        {skip > 0 && (
          <button type="button" className="fingerpost fingerpost--back" onClick={() => onTurn(0)}>
            Back to my best
          </button>
        )}
        <p className="own-horses__count">
          {skip > 0 ? `${skip + 1} to ${last}` : last} of {total.toLocaleString('en-US')}
        </p>
        {last < total && (
          <button type="button" className="fingerpost fingerpost--on" onClick={() => onTurn(last)}>
            More of my horses
          </button>
        )}
      </div>
    );
  };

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
    if (data.total === 0) {
      if (data.notRanked === 0) {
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
      <>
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
        {renderFoot(data)}
      </>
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
