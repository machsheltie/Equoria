/**
 * HallWall: the eight inductees before the newest, hanging from the Hall of
 * Fame's gilt picture rail (Equoria-r7nhc.3; Q-DESK-1035 A).
 *
 * Each horse is its own component so it holds its own `useHorseStallPicture`
 * state. Frames vary in size and hang height visually, while DOM and Tab order
 * stay newest to oldest. There is no box around picture and words: the frame
 * holds the portrait or gilt star alone, and `picture.note` stands in quiet text
 * under the horse's name (design review point 5).
 */

import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import '@/styles/horsePage.css';
import { HallPortrait } from './HallPortrait';
import './hallRecord.css';
import { horseLine, joinedLine } from './hallWords';

interface HallWallProps {
  /** The wall inductees in server order (at most eight). */
  horses: readonly HallOfFameInductee[];
  /** The owner's small crest. The page returns it only when both reads match. */
  crestFor?: (horse: HallOfFameInductee) => ReactNode;
}

interface HallWallHorseProps {
  horse: HallOfFameInductee;
  crest?: ReactNode;
}

function HallWallHorse({ horse, crest }: HallWallHorseProps) {
  const picture = useHorseStallPicture(horse.imageUrl, horse.breedName);
  const details = horseLine(horse.breedName, horse.ownerName);

  return (
    <li className="hall-wall__item" data-testid={`hof-inductee-${horse.horseId}`}>
      <div className="hall-wall__hanging" aria-hidden="true">
        <div className="hall-wall__cords" />
        <div
          className={picture.src ? 'hall-wall__frame' : 'hall-wall__frame hall-wall__frame--star'}
        >
          <HallPortrait picture={picture} lazy />
        </div>
      </div>
      <div className="hall-wall__caption">
        <h3 className="hall-wall__name">
          <Link
            className="horse-page-link horse-page-link--standalone"
            to={`/horses/${horse.horseId}`}
          >
            {horse.horseName}
          </Link>
        </h3>
        {(crest || details) && (
          <p className="hall-wall__line">
            {crest}
            {details}
          </p>
        )}
        <p className="hall-wall__line">{joinedLine(horse.inductedAt)}</p>
        {picture.note && <p className="horse-page-quiet hall-wall__note">{picture.note}</p>}
      </div>
    </li>
  );
}

export function HallWall({ horses, crestFor }: HallWallProps) {
  if (horses.length === 0) return null;

  return (
    <section className="hall-wall" aria-labelledby="hof-wall">
      <h2 id="hof-wall" className="horse-page-title">
        Along the Wall
      </h2>
      <div className="hall-wall__rail" aria-hidden="true" />
      <ol className="hall-wall__list">
        {horses.map((horse) => (
          <HallWallHorse key={horse.horseId} horse={horse} crest={crestFor?.(horse)} />
        ))}
      </ol>
    </section>
  );
}
