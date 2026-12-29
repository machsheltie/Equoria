/**
 * One place on the champions' board (Equoria-yaagy.4; Stacey's approved pictures,
 * Q-DESK-1249): the place on a brass plate, the horse in her own color (or her halter), the
 * names and the figure. On a board of players the crest stands where the rosette would.
 */
import { useEffect, useRef, useState } from 'react';
import { CrestBadge } from '@/components/crest/CrestBadge';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import { getHorseStallImage } from '@/lib/horseStallImage';
import { counted, formatBoardBacking, formatBoardFigure } from '@/lib/leaderboardFigures';
import { rankedKind } from '@/lib/leaderboardWords';
import type { BoardMark, LeaderboardCategory, LeaderboardEntryData } from '@/types/leaderboard';
import Rosette from './Rosette';

export interface BoardRowProps {
  entry: LeaderboardEntryData;
  category: LeaderboardCategory;
  /** Opens a horse. Players and clubs cannot be pressed. */
  onHorseClick?: (_entry: LeaderboardEntryData) => void;
  crest?: StoredCrest | null;
  crestCatalog?: CrestCatalogReady | null;
  /** The horse whose row is marked and focused. */
  mark?: BoardMark | null;
}

const halter = '/images/leaderboard/halter.webp';

/** Marks already answered: a row drawn again on a later turn takes no keyboard for them. */
const usedMarks = new WeakSet<BoardMark>();

/** The horse in her own color, or her halter while she has no painting. */
function HorsePicture({ entry }: { entry: LeaderboardEntryData }) {
  // The painting that failed, not the last address: a halter that fails too ends it there.
  const [failedPainting, setFailedPainting] = useState<string | null>(null);
  const painting = getHorseStallImage(entry.imageUrl, entry.breedName).src;
  const picture = painting && painting !== failedPainting ? painting : halter;
  return (
    <img
      src={picture}
      alt=""
      loading="lazy"
      onError={() => {
        if (picture === painting) setFailedPainting(painting);
      }}
    />
  );
}

export default function BoardRow({
  entry,
  category,
  onHorseClick,
  crest,
  crestCatalog = null,
  mark,
}: BoardRowProps) {
  const kind = rankedKind(category);
  const name =
    kind === 'club' ? entry.clubName : kind === 'horse' ? entry.horseName : entry.ownerName;
  const backing = formatBoardBacking(category, entry.secondaryStats);
  const marked = mark != null && entry.horseId === mark.horseId;
  const press = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!marked || !mark || !press.current || usedMarks.has(mark)) return;
    usedMarks.add(mark);
    press.current.focus();
  }, [marked, mark]);

  const you = entry.isCurrentUser && (
    <span className="standings-you">{kind === 'club' ? 'Your club' : 'You'}</span>
  );
  const ownerCrest = <CrestBadge catalog={crestCatalog} crest={crest} />;
  const classes = [
    'board-row',
    entry.isCurrentUser && 'board-row--you',
    marked && 'board-row--marked',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    // The rows are laid out as a grid, which takes a table's meaning away in some browsers,
    // so every role is written out.
    <tr role="row" className={classes}>
      <td role="cell" className="board-row__place">
        <span className="board-row__stall">{entry.rank.toLocaleString('en-US')}</span>
        <span className="board-row__picture">
          {kind === 'horse' ? (
            <HorsePicture entry={entry} />
          ) : crest && crestCatalog ? (
            ownerCrest
          ) : (
            <Rosette metal={entry.isCurrentUser ? 'plum' : 'navy'} star />
          )}
        </span>
      </td>
      <th role="rowheader" scope="row" className="board-row__who">
        {kind === 'horse' && onHorseClick ? (
          <button
            ref={press}
            type="button"
            className="board-row__name board-row__press"
            onClick={() => onHorseClick(entry)}
          >
            {name}
          </button>
        ) : (
          <span className="board-row__name">{name}</span>
        )}{' '}
        {kind === 'horse' && (
          <span className="board-row__under">
            {you} {ownerCrest}
            {entry.ownerName}
          </span>
        )}
        {kind === 'player' && you && <span className="board-row__under">{you}</span>}
        {kind === 'club' && (
          <span className="board-row__under">
            {[
              entry.clubCategory,
              entry.memberCount === undefined ? null : counted(entry.memberCount, 'member'),
            ]
              .filter(Boolean)
              .join(' · ')}{' '}
            {you}
          </span>
        )}
      </th>
      <td role="cell" className="board-row__value">
        <b>{formatBoardFigure(category, entry.primaryStat)}</b>{' '}
        {backing && <small>{backing}</small>}
      </td>
    </tr>
  );
}
