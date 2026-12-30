/**
 * "My horses in the running" (Equoria-yaagy.4; from pictures 9 and 10 of Q-DESK-1249, the
 * list alone): the player's own horses with their places on a horse board, best first, and
 * how far the horse one place higher is ahead. Pressing one turns the board to it.
 *
 * While the next horses load, and when they fail, the last ones stay with their signs, so the
 * winners above do not move. The keyboard is handed on as on the champions' board.
 */
import { useId, useState } from 'react';
import { LoadingRegion } from '@/components/ui/state';
import { useKeptFocus } from '@/hooks/useKeptFocus';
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
  /** Names the board with all its choices: horses of another board are not kept. */
  board?: string;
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
  board = category,
  data,
  isError = false,
  onRetry,
  onHorsePress,
  selectedHorseId,
  skip = 0,
  onTurn,
}: OwnHorsesProps) {
  const headingId = useId();
  const { area, rest, watch } = useKeptFocus();

  // The last horses seen of this board, and how many stand before them.
  const [last, setLast] = useState<{ board: string; skip: number; list: OwnHorseStandings }>();
  if (data && (last?.list !== data || last.board !== board || last.skip !== skip)) {
    setLast({ board, skip, list: data });
  }
  const kept = last?.board === board ? last : undefined;
  const list = data ?? kept?.list;
  const before = data ? skip : (kept?.skip ?? skip);
  const failed = isError && !data;
  const waiting = !data && !failed;
  const turns = !!onTurn && !!list && list.total > ownHorsesPerTurn;

  /** "3 of 12" and the board's own signs, only for a player with more than fit. */
  const renderFoot = ({ horses, total }: OwnHorseStandings) => {
    if (!onTurn || !turns) return null;
    const end = before + horses.length;
    // Switched off by name only: a disabled button would drop the keyboard. The sign that was
    // pressed is the first to get it back.
    const turn = (to: number) => ({
      'data-turn': waiting && to === skip ? 'first' : 'other',
      'aria-disabled': waiting || undefined,
      onClick: () => {
        if (!waiting) onTurn(to);
      },
    });
    return (
      <div className="own-horses__foot">
        {before > 0 && !(failed && skip === 0) && (
          <button type="button" className="fingerpost fingerpost--back" {...turn(0)}>
            Back to my best
          </button>
        )}
        {failed ? (
          <p key="failed" className="own-horses__count" role="alert">
            Couldn’t load your horses.
          </p>
        ) : (
          <p key="count" className="own-horses__count">
            {before > 0 ? `${before + 1} to ${end}` : end} of {total.toLocaleString('en-US')}
          </p>
        )}
        {failed ? (
          <button
            key="retry"
            type="button"
            className="brass-plate own-horses__retry"
            data-turn="first"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : (
          end < total && (
            <button key="on" type="button" className="fingerpost fingerpost--on" {...turn(end)}>
              More of my horses
            </button>
          )
        )}
      </div>
    );
  };

  const renderHorses = () => {
    if (failed && !turns) {
      return (
        <div className="own-horses__words">
          <p role="alert">Couldn’t load your horses.</p>
          <button type="button" className="brass-plate" data-turn="first" onClick={onRetry}>
            Retry
          </button>
        </div>
      );
    }
    if (!list) {
      return (
        <LoadingRegion label="Loading your horses" announceText={false}>
          <p className="own-horses__words">Loading your horses…</p>
        </LoadingRegion>
      );
    }
    if (list.total === 0) {
      if (list.notRanked === 0) {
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
        <ol
          className={turns ? 'own-horses__list own-horses__list--turns' : 'own-horses__list'}
          role="list"
          aria-labelledby={headingId}
        >
          {list.horses.map((horse) => (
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
        {renderFoot(list)}
      </>
    );
  };

  return (
    <section className="own-horses" aria-labelledby={headingId}>
      <div ref={area} className="own-horses__board" {...watch}>
        <h2 id={headingId} ref={rest} tabIndex={-1}>
          My horses in the running
        </h2>
        {renderHorses()}
      </div>
      {waiting && list && <LoadingRegion label="Loading your horses" />}
    </section>
  );
}
