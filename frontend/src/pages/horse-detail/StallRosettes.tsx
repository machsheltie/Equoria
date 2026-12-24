/**
 * StallRosettes: what the horse has won, hanging on the stall wall
 * (Equoria-mz0at.12; Q-DESK-922). A large gold rosette for its conformation
 * title, then blue for wins, red for second places and yellow for third, the
 * colors of the ribbons the game awards. Each hangs on its own peg; with
 * nothing won, or nothing known yet, the peg is bare.
 *
 * Silent to a screen reader: the show record line and the title tag say the
 * same things in words.
 */

import { useHorseCompetitionHistory } from '@/hooks/api/useHorseCompetitionHistory';
import type { ShowRecordValues } from './ShowRecordLine';
import './HorseStall.css';
import { stallArt, type RosetteColor, type StallArtPicture } from './stallArt';

type StallRecord = Pick<ShowRecordValues, 'wins' | 'secondPlaces' | 'thirdPlaces'>;

const pleats = 18;

/** The pleated ribbon round the middle: a circle with a scalloped edge. */
const pleatedEdge = Array.from({ length: pleats * 2 }, (_, i) => {
  const angle = (Math.PI * i) / pleats;
  const radius = i % 2 === 0 ? 26 : 23;
  return `${(30 + radius * Math.sin(angle)).toFixed(2)},${(28 - radius * Math.cos(angle)).toFixed(2)}`;
}).join(' ');

const pleatFolds = Array.from({ length: pleats }, (_, i) => {
  const angle = (Math.PI * (2 * i + 1)) / pleats;
  const [x, y] = [Math.sin(angle), -Math.cos(angle)];
  return `M${(30 + 15 * x).toFixed(2)} ${(28 + 15 * y).toFixed(2)}L${(30 + 23 * x).toFixed(2)} ${(28 + 23 * y).toFixed(2)}`;
}).join('');

interface RosetteProps {
  color: RosetteColor;
  count?: number;
  /** The painted ribbon; drawn here until there is one. */
  art?: StallArtPicture;
}

export function Rosette({ color, count, art = stallArt.rosettes?.[color] }: RosetteProps) {
  if (art) {
    return (
      <div className="stall-rosette stall-rosette--painted" data-testid={`stall-rosette-${color}`}>
        <img src={art.src} width={art.width} height={art.height} alt="" draggable={false} />
        {count !== undefined && (
          <svg viewBox="0 0 60 100">
            <RosetteCount count={count} />
          </svg>
        )}
      </div>
    );
  }
  return (
    <svg
      className={`stall-rosette stall-rosette--${color}`}
      viewBox="0 0 60 100"
      data-testid={`stall-rosette-${color}`}
    >
      <path className="stall-rosette__tail" d="M19 44 13 96l8-6 7 7 3-49z" />
      <path className="stall-rosette__tail" d="M41 44l6 52-8-6-7 7-3-49z" />
      <path className="stall-rosette__tail-edge" d="M22 48 18 88M38 48l4 40" />
      <polygon className="stall-rosette__pleats" points={pleatedEdge} />
      <path className="stall-rosette__folds" d={pleatFolds} />
      <circle className="stall-rosette__rim" cx="30" cy="28" r="16" />
      <circle className="stall-rosette__middle" cx="30" cy="28" r="13.5" />
      {count === undefined ? (
        <path
          className="stall-rosette__star"
          d="M30 17.5l3 7 7.5.6-5.7 4.9 1.8 7.4-6.6-4-6.6 4 1.8-7.4-5.7-4.9 7.5-.6z"
        />
      ) : (
        <RosetteCount count={count} />
      )}
    </svg>
  );
}

function RosetteCount({ count }: { count: number }) {
  return (
    <text
      className={
        count > 99 ? 'stall-rosette__count stall-rosette__count--wide' : 'stall-rosette__count'
      }
      x="30"
      y="28"
      dy="0.36em"
    >
      {count > 99 ? '99+' : count}
    </text>
  );
}

function Peg({ color, count }: { color: RosetteColor; count: number | null | undefined }) {
  // Unknown, unreadable and zero all leave the peg bare.
  const won = typeof count === 'number' && Number.isFinite(count) && count > 0;
  return (
    <div className="stall-rosettes__peg" data-testid={`stall-peg-${color}`}>
      {won && <Rosette color={color} count={count} />}
    </div>
  );
}

/**
 * @param hasTitle - the horse holds a conformation title, by the same rule as
 *   its title tag: a title and more than 0 title points
 */
export function StallRosettes({ record, hasTitle }: { record: StallRecord; hasTitle: boolean }) {
  return (
    <div className="stall-rosettes" aria-hidden="true" data-testid="stall-rosettes">
      <div className="stall-rosettes__peg stall-rosettes__peg--large" data-testid="stall-peg-gold">
        {hasTitle && <Rosette color="gold" />}
      </div>
      <Peg color="blue" count={record.wins} />
      <Peg color="red" count={record.secondPlaces} />
      <Peg color="yellow" count={record.thirdPlaces} />
    </div>
  );
}

/** The owner's own horse: the same read as the show record line, so no extra request. */
export function OwnStallRosettes({ horseId, hasTitle }: { horseId: number; hasTitle: boolean }) {
  const { data } = useHorseCompetitionHistory(horseId);
  return <StallRosettes record={data?.statistics ?? {}} hasTitle={hasTitle} />;
}
