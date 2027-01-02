/**
 * HallPortrait: a horse as the Hall of Fame shows it, or an engraved gilt star
 * when it has no picture (Equoria-r7nhc.2; Q-DESK-984 C).
 *
 * It fills the box its parent gives it and holds no words, because the box may
 * be a painting: the parent calls useHorseStallPicture and puts `picture.note`
 * where it belongs. The horse's name always stands beside it, so it is silent.
 */

import type { HorseStallPicture } from '@/hooks/useHorseStallPicture';
import './hallArchway.css';

interface HallPortraitProps {
  picture: HorseStallPicture;
  /** Load it only when it comes near the window: for the wall and the ballot. */
  lazy?: boolean;
}

export function HallPortrait({ picture, lazy = false }: HallPortraitProps) {
  if (!picture.src) {
    return (
      <div className="hall-portrait hall-portrait--star">
        <GiltStar />
      </div>
    );
  }
  return (
    <div className="hall-portrait">
      <img
        key={picture.src}
        src={picture.src}
        alt=""
        loading={lazy ? 'lazy' : undefined}
        decoding="async"
        draggable={false}
        onError={picture.onError}
      />
    </div>
  );
}

/** Eight points, each cut with a lit side and a shaded one. */
export function GiltStar() {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      {[45, 135, 225, 315].map((turn) => (
        <StarPoint key={turn} turn={turn} length={31} />
      ))}
      {[0, 90, 180, 270].map((turn) => (
        <StarPoint key={turn} turn={turn} length={48} />
      ))}
    </svg>
  );
}

function StarPoint({ turn, length }: { turn: number; length: number }) {
  return (
    <g transform={`rotate(${turn})`}>
      <path className="hall-portrait__star-lit" d={`M0 0L-10 -10L0 ${-length}Z`} />
      <path className="hall-portrait__star-shaded" d={`M0 0L10 -10L0 ${-length}Z`} />
    </g>
  );
}
