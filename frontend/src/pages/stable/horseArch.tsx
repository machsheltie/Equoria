/**
 * HorseArch — a horse's head and neck in a gold arch against the night, or its
 * initial when there is no picture of it (Equoria-7ho8q.6.5; Q-DESK-1108 A).
 * It is as large as the class it is given says; it says nothing aloud.
 *
 * No decoding="async" on the picture: Chrome then leaves some arches empty until
 * something near them moves, as it did in the list (RosterLedger).
 */
import type { CSSProperties } from 'react';
import type { HorseListItemDto } from '@/lib/api-client';
import { crestInitial, useStallPicture } from '@/pages/stable-roster/stallPicture';
import { archCrop } from './archCrop';
import './stableScene.css';
import './stableCard.css';

interface HorseArchProps {
  horse: Pick<HorseListItemDto, 'name' | 'imageUrl' | 'breed'>;
  className?: string;
}

export function HorseArch({ horse, className = '' }: HorseArchProps) {
  const { src, isCutOut, handleError } = useStallPicture(horse);
  const crop = src && isCutOut ? archCrop(src) : null;
  return (
    <span className={`stable-arch ${className}`} aria-hidden="true">
      <span className="stable-arch__night">
        {src && crop ? (
          <img
            key={src}
            className="stable-arch__horse"
            data-faces={crop.faces}
            style={{ '--arch-neck': crop.neck } as CSSProperties}
            src={src}
            alt=""
            loading="lazy"
            draggable={false}
            onError={handleError}
          />
        ) : (
          <span className="stable-arch__crest">{crestInitial(horse.name)}</span>
        )}
      </span>
    </span>
  );
}
