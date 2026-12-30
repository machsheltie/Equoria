/**
 * The champions' board (Equoria-yaagy.4; Stacey's approved pictures, Q-DESK-1249): the wooden
 * board with its horseshoe, the board's title, Overall or Monthly, Everyone or Friends, and
 * the places below the winners' stand, eleven at a time.
 *
 * It draws what it is given. `data` is the reply for a turn (`from`, `take`); while there is
 * none the places are not known, and the board says it is loading. The choices stay usable
 * in every state (Q-DESK-1111).
 *
 * The keyboard stays on the board through a turn. While one loads, the controls under the
 * places stay, switched off. A control that then goes away (Back on arriving at place 4, the
 * way down at the last turn, any of them when the turn fails) hands the keyboard to Retry,
 * else to the other way, else to the board's title.
 */
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { LoadingRegion } from '@/components/ui/state';
import type { LeaderboardResponse } from '@/lib/api/leaderboards';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import { counted } from '@/lib/leaderboardFigures';
import { firstTurnFrom, nextTurnFrom } from '@/lib/leaderboardTurns';
import {
  boardAbout,
  boardTitle,
  emptyBoardWords,
  figureNames,
  rankedKind,
  type RankedKind,
} from '@/lib/leaderboardWords';
import type {
  BoardMark,
  LeaderboardCategory,
  LeaderboardEntryData,
  LeaderboardScope,
  TimePeriod,
} from '@/types/leaderboard';
import { BoardCorners, BoardHorseshoe } from './BoardOrnaments';
import BoardRow from './BoardRow';
import FriendsInvitation from './FriendsInvitation';
import './standings.css';
import './championsBoard.css';

export interface ChampionsBoardProps {
  category: LeaderboardCategory;
  period: TimePeriod;
  scope: LeaderboardScope;
  /** The discipline's name, for the discipline board's title. */
  discipline?: string;
  /** The turn's reply, or undefined while it is not known. */
  data?: LeaderboardResponse;
  isError?: boolean;
  onRetry: () => void;
  onPeriodChange: (_period: TimePeriod) => void;
  onScopeChange: (_scope: LeaderboardScope) => void;
  /** Turns the board to the eleven places from `from`. */
  onTurn: (_from: number) => void;
  /** Opens a horse. Players and clubs cannot be pressed. */
  onHorseClick?: (_entry: LeaderboardEntryData) => void;
  /** Small crests by player id, as usePlayerCrests gives them. */
  crests?: Record<string, StoredCrest | null>;
  crestCatalog?: CrestCatalogReady | null;
  /** The horse whose row is marked and focused: a new object for every press. */
  mark?: BoardMark | null;
}

const periods: { value: TimePeriod; label: string }[] = [
  { value: 'overall', label: 'Overall' },
  { value: 'monthly', label: 'Monthly' },
];

const scopes: { value: LeaderboardScope; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'friends', label: 'Friends' },
];

const columnNames: Record<RankedKind, string> = { player: 'Player', horse: 'Horse', club: 'Club' };

const grouped = (value: number) => value.toLocaleString('en-US');

function Choice<T extends string>({
  label,
  className,
  options,
  selected,
  onChange,
}: {
  label: string;
  className: string;
  options: { value: T; label: string }[];
  selected: T;
  onChange: (_value: T) => void;
}) {
  return (
    <div className="champions-board__pair" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={className}
          aria-pressed={option.value === selected}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function ChampionsBoard({
  category,
  period,
  scope,
  discipline,
  data,
  isError = false,
  onRetry,
  onPeriodChange,
  onScopeChange,
  onTurn,
  onHorseClick,
  crests,
  crestCatalog = null,
  mark,
}: ChampionsBoardProps) {
  const titleId = useId();
  const kind = rankedKind(category);
  // The club board has no Friends view, whatever was chosen on the board before.
  const shown: LeaderboardScope = kind === 'club' ? 'everyone' : scope;

  // The last turn seen of this board: its controls stay while the next turn loads.
  const board = [category, period, shown, discipline].join('|');
  const [lastTurn, setLastTurn] = useState<{ board: string; reply: LeaderboardResponse }>();
  if (data && (lastTurn?.reply !== data || lastTurn.board !== board)) {
    setLastTurn({ board, reply: data });
  }

  const inner = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** What holds the keyboard on this board, so that it is handed on if the board takes it away. */
  const held = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!held.current || held.current.isConnected) return;
    held.current = null;
    const way = inner.current?.querySelector<HTMLElement>('[data-turn]');
    (way ?? title.current)?.focus();
  });

  const renderFoot = () => {
    const reply = data ?? (lastTurn?.board === board ? lastTurn.reply : undefined);
    if (isError || !reply || (shown === 'friends' && reply.friendCount === 0)) return null;
    const { entries, totalEntries: total = 0, from = firstTurnFrom } = reply;
    const rowCount = entries.length;
    const next = nextTurnFrom(from, total);
    const back = from > firstTurnFrom;
    const waiting = !data;
    if (total === 0 || (waiting && !back && next === null)) return null;
    // Switched off by name only: a disabled button would drop the keyboard.
    const turn = (to: number) => ({
      'data-turn': true,
      'aria-disabled': waiting || undefined,
      onClick: () => {
        if (!waiting) onTurn(to);
      },
    });
    // The places on the way are not counted yet.
    let count: string | null = null;
    if (!waiting && !back && (rowCount === 0 || (shown === 'friends' && next === null))) {
      const group = shown === 'friends' ? 'among friends' : 'on this board';
      count = `${counted(total, kind)} ${group}`;
    } else if (!waiting && rowCount > 0) {
      const range = `${grouped(from)} to ${grouped(from + rowCount - 1)} of ${grouped(total)}`;
      count = back ? range : `Places ${range}`;
    }
    return (
      <div className="champions-board__foot" data-testid="board-foot">
        {back && (
          <button type="button" className="fingerpost fingerpost--back" {...turn(firstTurnFrom)}>
            Back to the champions
          </button>
        )}
        {count && <p className="champions-board__count">{count}</p>}
        {next !== null && (
          <button type="button" className="fingerpost fingerpost--on" {...turn(next)}>
            Further down the board
          </button>
        )}
      </div>
    );
  };

  const renderPlaces = () => {
    if (isError) {
      return (
        <div className="champions-board__words">
          <div role="alert">
            <h3>Failed to load leaderboard data</h3>
            <p>Something went wrong while fetching the leaderboard. Please try again.</p>
          </div>
          <button type="button" className="brass-plate" data-turn onClick={onRetry}>
            Retry
          </button>
        </div>
      );
    }
    if (!data) {
      // As many as the turn before, so the controls under them stay where they were.
      const waiting = (lastTurn?.board === board && lastTurn.reply.entries.length) || 5;
      return (
        <LoadingRegion label="Loading the leaderboard" announceText={false}>
          <p className="champions-board__loading">Loading the leaderboard…</p>
          {Array.from({ length: waiting }, (_, row) => (
            <span key={row} className="champions-board__waiting" aria-hidden="true" />
          ))}
        </LoadingRegion>
      );
    }
    if (shown === 'friends' && data.friendCount === 0) {
      return <FriendsInvitation />;
    }

    const { entries, totalEntries: total = 0 } = data;
    const longestPlace = Math.max(...entries.map(({ rank }) => grouped(rank).length));
    const empty = emptyBoardWords(category, period, shown);
    return (
      <>
        {total === 0 ? (
          <div className="champions-board__words">
            <h3>{empty.title}</h3>
            {empty.description && <p>{empty.description}</p>}
          </div>
        ) : (
          entries.length > 0 && (
            <table
              role="table"
              className={shown === 'friends' ? 'board-rows friends-standings' : 'board-rows'}
              aria-labelledby={titleId}
              style={{ '--place-length': longestPlace } as CSSProperties}
            >
              <thead role="rowgroup" className="board-hidden">
                <tr role="row">
                  <th role="columnheader" scope="col">
                    Place
                  </th>
                  <th role="columnheader" scope="col">
                    {columnNames[kind]}
                  </th>
                  <th role="columnheader" scope="col">
                    {figureNames[category]}
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {entries.map((entry) => (
                  <BoardRow
                    key={entry.clubId ?? entry.horseId ?? entry.ownerId ?? entry.rank}
                    entry={entry}
                    category={category}
                    onHorseClick={onHorseClick}
                    crest={entry.ownerId ? crests?.[entry.ownerId] : undefined}
                    crestCatalog={crestCatalog}
                    mark={mark}
                  />
                ))}
              </tbody>
            </table>
          )
        )}
      </>
    );
  };

  return (
    <section className="champions-board" aria-labelledby={titleId}>
      <BoardHorseshoe />
      <BoardCorners />
      <div
        ref={inner}
        className="champions-board__inner"
        onFocus={(event) => {
          held.current = event.target;
        }}
        // Leaving the window keeps the control active; only a real move lets go.
        onBlur={(event) => {
          if (document.activeElement !== event.target) held.current = null;
        }}
      >
        <header className="champions-board__head">
          <h1>Leaderboards</h1>
          <h2 id={titleId} ref={title} tabIndex={-1}>
            {boardTitle(category, discipline)}
          </h2>
          <p>{boardAbout(category, period, shown)}</p>
        </header>
        <div className="champions-board__choices">
          <Choice
            label="Time period filter"
            className="brass-plate"
            options={periods}
            selected={period}
            onChange={onPeriodChange}
          />
          {kind !== 'club' && (
            <Choice
              label="Who is ranked"
              className="board-ribbon"
              options={scopes}
              selected={shown}
              onChange={onScopeChange}
            />
          )}
        </div>
        {renderPlaces()}
        {/* Always in this spot, so that a pressed control is the same one after the turn. */}
        {renderFoot()}
      </div>
    </section>
  );
}
