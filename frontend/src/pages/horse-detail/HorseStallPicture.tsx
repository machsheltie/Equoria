/**
 * HorseStallPicture: the horse standing on the straw of Stacey's stall painting,
 * above its stats (Equoria-jta8l; Q-DESK-1250 A), as wide as the card (Q-DESK-1298).
 *
 * The horse picture has no background and gets none here. The painting, the
 * shadows, the straw over the hooves and the lettered plate are all scenery: a
 * screen reader hears only the horse, or that the stall is empty.
 */

import React from 'react';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import { resolveBreedCategory } from '@/lib/breed-images';
import { horseAgeDays, youngHorseDays } from '@/lib/horseAgeWords';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { fitPlateName } from './plateLettering';
import type { Horse } from './HorseDetailPageTypes';
import './HorseStallPicture.css';

const art = '/images/backgrounds/horse-stall-';

interface HorseStallPictureProps {
  horse: Pick<Horse, 'name' | 'breed' | 'imageUrl' | 'dateOfBirth'>;
}

/** There is no foal art yet, so a foal is the grown picture drawn small. */
function sizeOf({ breed, dateOfBirth }: HorseStallPictureProps['horse']) {
  if ((horseAgeDays(dateOfBirth) ?? Infinity) < youngHorseDays) return 'foal';
  return resolveBreedCategory(breed) === 'pony' ? 'pony' : 'horse';
}

/** The name is drawn by the stylesheet, so the page's text says it only once. */
function NameOnPlate({ name }: { name: string }) {
  const { lines, size } = fitPlateName(name);
  return (
    <span
      className="stall-picture__plate"
      style={{ '--plate-letters': `${size.toFixed(3)}cqw` } as React.CSSProperties}
      data-name={lines.join('\n')}
      data-testid="horse-stall-plate"
      aria-hidden="true"
    />
  );
}

export function HorseStallPicture({ horse }: HorseStallPictureProps) {
  const picture = useHorseStallPicture(horse.imageUrl, horse.breed);
  const unnamed = isUnnamed(horse.name);
  return (
    <figure className="stall-picture" data-testid="horse-stall-picture">
      <div className="stall-picture__frame">
        <div
          className="stall-picture__scene"
          data-size={sizeOf(horse)}
          data-testid="horse-stall-scene"
        >
          <img
            className="stall-picture__painting"
            src={`${art}1760.webp`}
            srcSet={`${art}900.webp 900w, ${art}1760.webp 1760w`}
            sizes="(max-width: 767px) 134vw, (max-width: 1215px) calc(100vw - 66px), 1150px"
            alt={picture.src ? '' : 'An empty horse stall at night'}
            draggable={false}
          />
          {picture.src && (
            <>
              <span className="stall-picture__ground" aria-hidden="true" />
              <img className="stall-picture__shadow" src={picture.src} alt="" draggable={false} />
              <img
                key={picture.src}
                className="stall-picture__horse"
                src={picture.src}
                alt={unnamed ? 'A horse who has not been named yet' : horse.name}
                draggable={false}
                onError={picture.onError}
              />
              <img
                className="stall-picture__straw"
                src={`${art}straw.webp`}
                alt=""
                draggable={false}
              />
            </>
          )}
          {!unnamed && <NameOnPlate name={horse.name} />}
        </div>
      </div>
      {picture.note && (
        <figcaption className="stall-picture__note" data-testid="horse-stall-note">
          {picture.note}
        </figcaption>
      )}
    </figure>
  );
}
