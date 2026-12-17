/**
 * One place on the studbook's pedigree chart, and the honor seals
 * (Equoria-kvaii, owner ruling BF-05-06; studbook.jpg).
 *
 * A recorded ancestor is a link to that horse's own page (horse pages are
 * public). An unrecorded one reads "Not recorded"; behind it the register's
 * lines stay blank. Coat is the colour name only, never the genotype. Seals
 * appear only for real honors: a conformation title or the Hall of Fame.
 */

import React from 'react';
import { Link } from 'react-router';
import { getHorseImage } from '@/lib/breed-images';
import { colorWithShade } from '@/lib/coatColor';
import type { HorsePedigreeEntry } from '@/lib/api/horses';
import type { StudbookPlace } from './studbookLayout';

const placeholderPortrait = '/images/horse-placeholder.png';

/** A five-point star, the mark pressed into a seal. */
const SealStar: React.FC = () => (
  <svg viewBox="0 0 20 20" className="studbook-seal__star" aria-hidden="true" focusable="false">
    <path d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7z" />
  </svg>
);

/** A wax seal (Hall of Fame) or a gilt medallion (a conformation title). */
export const StudbookSeal: React.FC<{ kind: 'hall' | 'title' }> = ({ kind }) => (
  <span className={`studbook-seal studbook-seal--${kind}`} aria-hidden="true">
    <SealStar />
  </span>
);

/** The seals one ancestor has earned, in words as well as wax. */
const PlaceHonors: React.FC<{ entry: HorsePedigreeEntry; quiet: boolean }> = ({ entry, quiet }) => {
  if (!entry.title && !entry.hallOfFame) {
    return null;
  }
  const labelClass = quiet ? 'studbook-sr' : 'studbook-place__honor-label';
  return (
    <p className="studbook-place__honors">
      {entry.hallOfFame && (
        <span className="studbook-place__honor" title="Hall of Fame">
          <StudbookSeal kind="hall" />
          <span className={labelClass}>Hall of Fame</span>
        </span>
      )}
      {entry.title && (
        <span className="studbook-place__honor" title={entry.title}>
          <StudbookSeal kind="title" />
          <span className={labelClass}>{entry.title}</span>
        </span>
      )}
    </p>
  );
};

/** A horse's portrait in a round gilt medallion (decorative: the name is beside it). */
export const StudbookMedallion: React.FC<{ entry: HorsePedigreeEntry; className?: string }> = ({
  entry,
  className = '',
}) => (
  <span className={`studbook-medallion ${className}`.trim()}>
    <img
      src={getHorseImage(entry.imageUrl, entry.breed)}
      alt=""
      loading="lazy"
      onError={(event) => {
        const img = event.currentTarget;
        if (!img.src.endsWith(placeholderPortrait)) {
          img.src = placeholderPortrait;
        }
      }}
    />
  </span>
);

/** The year a horse was foaled, or null. */
function foaledYear(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) {
    return null;
  }
  const year = new Date(dateOfBirth).getUTCFullYear();
  return Number.isFinite(year) ? year : null;
}

const StudbookEntry: React.FC<{ place: StudbookPlace }> = ({ place }) => {
  const { entry, generation, side, relation } = place;
  const position: React.CSSProperties = {
    gridColumn: place.column,
    gridRow: `${place.rowStart} / span ${place.rowSpan}`,
  };
  const state = entry ? 'recorded' : place.offspringRecorded ? 'unrecorded' : 'blank';
  const className = [
    'studbook-place',
    `studbook-place--gen${generation}`,
    `studbook-place--${side}`,
    `studbook-place--${state}`,
    place.repeated ? 'studbook-place--repeated' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const testId = generation === 1 ? `pedigree-${side}` : undefined;
  const role =
    generation === 1 ? (
      <p className="studbook-place__role" aria-hidden="true">
        {side === 'sire' ? 'Sire' : 'Dam'}
      </p>
    ) : null;

  if (!entry) {
    if (!place.offspringRecorded) {
      return (
        <div className={className} style={position} data-generation={generation} aria-hidden="true">
          <span className="studbook-place__rule" />
        </div>
      );
    }
    return (
      <div className={className} style={position} data-generation={generation} data-testid={testId}>
        {role}
        <p className="studbook-place__unrecorded">
          <span className="studbook-sr">{relation}:</span> <span>Not recorded</span>
        </p>
      </div>
    );
  }

  const year = generation <= 3 ? foaledYear(entry.dateOfBirth) : null;
  return (
    <div className={className} style={position} data-generation={generation} data-testid={testId}>
      {role}
      <Link to={`/horses/${entry.id}`} className="studbook-place__link">
        {generation <= 3 && <StudbookMedallion entry={entry} />}
        <span className="studbook-place__name">
          <span className="studbook-sr">{relation}:</span> {entry.name}
        </span>
      </Link>
      {generation <= 4 && (
        <p className="studbook-place__coat">{colorWithShade(entry.colorName, entry.shade)}</p>
      )}
      {year !== null && <p className="studbook-place__foaled">Foaled {year}</p>}
      <PlaceHonors entry={entry} quiet={generation >= 3} />
      {place.repeated && (
        <p className="studbook-place__repeat" title="Appears more than once in this pedigree">
          <span className="studbook-place__repeat-mark" aria-hidden="true" />
          <span className="studbook-sr">Appears more than once in this pedigree</span>
        </p>
      )}
    </div>
  );
};

export default StudbookEntry;
