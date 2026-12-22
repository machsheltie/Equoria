/**
 * One stall opening in the yard and the sill under it (Equoria-7ho8q.5): one of
 * last night's standouts in its rank frame, or a resident with no frame.
 *
 * With a horse, the opening and sill are one link to it. Without one the stall
 * is lamplit while loading and dark otherwise, and there is nothing to press.
 */
import React from 'react';
import { Link } from 'react-router';
import type { StableHomeOpening } from '@/lib/api/stableHome';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { getHorseStallImage, getStallStandIn } from '@/lib/horseStallImage';

export interface HonorsOpeningProps {
  /** Where it stands in the yard: first is the nearest and largest. */
  place: 1 | 2 | 3;
  opening: StableHomeOpening | null;
  /** Lamplit while its horse is on the way. */
  lit: boolean;
  /** Say "In the stable tonight" over the name. */
  tonightLabel?: boolean;
  failed?: { onRetry: () => void };
}

const places = { 1: 'first', 2: 'second', 3: 'third' } as const;
const ranks: Record<number, { short: string; spoken: 'first' | 'second' | 'third' } | undefined> = {
  1: { short: '1st', spoken: 'first' },
  2: { short: '2nd', spoken: 'second' },
  3: { short: '3rd', spoken: 'third' },
};

/** A longer name is set smaller, and on a phone takes the breed's room. */
const longName = 22;

/** The first letter or number of the name, for the crest. */
function crestInitial(name: string): string {
  return (
    name
      .normalize('NFC')
      .match(/[\p{L}\p{N}]/u)?.[0]
      .toLocaleUpperCase() ?? ''
  );
}

function pointsWords(points: number): string {
  return `${points.toLocaleString('en-US')} ${points === 1 ? 'point' : 'points'}`;
}

/** The whole horse, then its body shape, then a crest: never a broken picture. */
function StallPicture({ opening }: { opening: StableHomeOpening }) {
  const [failed, setFailed] = React.useState<string[]>([]);
  const chosen = getHorseStallImage(opening.imageUrl, opening.breed);
  const shown = chosen.src && failed.includes(chosen.src) ? getStallStandIn(opening.breed) : chosen;
  const src = shown.src && !failed.includes(shown.src) ? shown.src : null;

  return (
    <>
      {src && (
        <img
          key={src}
          className={
            shown.kind === 'cutOut'
              ? 'yard-honors__horse'
              : 'yard-honors__horse yard-honors__horse--stand-in'
          }
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          onError={() => setFailed((earlier) => [...earlier, src])}
        />
      )}
      {!(src && shown.kind === 'cutOut') && (
        <span className="yard-honors__crest" aria-hidden="true">
          {crestInitial(opening.name)}
        </span>
      )}
    </>
  );
}

function HorseInStall({
  opening,
  tonightLabel,
}: {
  opening: StableHomeOpening;
  tonightLabel: boolean;
}) {
  const { id, name, sex, age, breed, points } = opening;
  const rank = opening.rank === null ? undefined : ranks[opening.rank];

  const spoken = rank
    ? [name, `${rank.spoken} last night`, points === null ? null : pointsWords(points)]
    : [name, sex, `${age} ${age === 1 ? 'year' : 'years'} old`, breed];
  const nameClass = [
    'yard-honors__name',
    isUnnamed(name) && 'yard-honors__name--unnamed',
    name.length > longName && 'yard-honors__name--long',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Link
      to={`/horses/${id}`}
      className={
        rank ? `yard-honors__stall yard-honors__stall--${rank.spoken}` : 'yard-honors__stall'
      }
      aria-label={spoken.filter(Boolean).join(', ')}
    >
      <span className="yard-honors__opening yard-honors__opening--lit">
        <StallPicture key={id} opening={opening} />
        {rank && <span className="yard-honors__frame" aria-hidden="true" />}
      </span>
      <span className="yard-honors__sill">
        {tonightLabel && (
          <span className="yard-honors__tonight" aria-hidden="true">
            In the stable tonight
          </span>
        )}
        <span className={nameClass}>{name}</span>
        {rank ? (
          <span className="yard-honors__facts">
            {rank.short}
            {points !== null && <> ·&nbsp;{pointsWords(points)}</>}
          </span>
        ) : (
          <span className="yard-honors__facts">
            {[sex, `${age}\u00a0${age === 1 ? 'yr' : 'yrs'}`].filter(Boolean).join(' · ')}
            {breed && <span className="yard-honors__breed"> · {breed}</span>}
          </span>
        )}
      </span>
    </Link>
  );
}

export function HonorsOpening({
  place,
  opening,
  lit,
  tonightLabel = false,
  failed,
}: HonorsOpeningProps) {
  const boxRef = React.useRef<HTMLDivElement>(null);

  const handleRetry = () => {
    // Try Again goes away while loading; keep the player's place in the page.
    boxRef.current?.focus({ preventScroll: true });
    failed?.onRetry();
  };

  return (
    <div
      ref={boxRef}
      className={`yard-honors yard-place--${places[place]}`}
      data-testid={`yard-opening-${place}`}
      tabIndex={-1}
    >
      {opening ? (
        <HorseInStall opening={opening} tonightLabel={tonightLabel} />
      ) : (
        <div className="yard-honors__stall">
          <div
            className={
              lit ? 'yard-honors__opening yard-honors__opening--lit' : 'yard-honors__opening'
            }
          />
          <div className="yard-honors__sill">
            {failed && (
              <>
                <p className="yard-honors__message" role="alert">
                  The standouts did not load.
                </p>
                <button
                  type="button"
                  className="horse-page-link horse-page-link--standalone"
                  onClick={handleRetry}
                >
                  Try Again
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
