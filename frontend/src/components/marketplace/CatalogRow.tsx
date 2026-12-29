/**
 * One horse in the Sale Catalog's book (Equoria-aqxv4.5, Q-DESK-1251 A). The line is
 * one button that brings the horse into the ring; the star beside it is its own.
 */
import { useState } from 'react';
import { getHorseStallImage } from '@/lib/horseStallImage';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { inEq, type CatalogMode } from '@/lib/utils/saleCatalogFilters';

/** The horse against the rails of the sale ring, or its number when it has no painting. */
export function CatalogPicture({
  horse: { id, imageUrl, breed },
}: {
  horse: Pick<MarketplaceSearchHorse, 'id' | 'imageUrl' | 'breed'>;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const { src } = getHorseStallImage(imageUrl, breed);
  return src && src !== failedSrc ? (
    <span className="catalog-picture" aria-hidden="true">
      <img src={src} alt="" loading="lazy" draggable={false} onError={() => setFailedSrc(src)} />
    </span>
  ) : (
    <span className="catalog-picture catalog-picture--number" aria-hidden="true">
      № {id}
    </span>
  );
}

function Terms({ horse, mode }: { horse: MarketplaceSearchHorse; mode: CatalogMode }) {
  if (horse.isOwnHorse) return <span className="catalog-row__own">Your horse</span>;
  const sale = mode === 'atStud' ? null : horse.sale;
  const stud = mode === 'forSale' ? null : horse.stud;
  if (!sale && !stud) return <span className="catalog-row__own">Unlisted</span>;
  return (
    <>
      {sale && <span className="catalog-row__price">{inEq(sale.price)}</span>}
      {stud && (
        <span className="catalog-row__small">
          {stud.mode === 'public' ? 'Public stud' : 'Private stud'} ·{' '}
          <span className="catalog-row__fee">{inEq(stud.fee)}</span>
        </span>
      )}
    </>
  );
}

export interface CatalogRowProps {
  horse: MarketplaceSearchHorse;
  mode: CatalogMode;
  isChosen: boolean;
  onChoose: (horse: MarketplaceSearchHorse) => void;
  isStarred: boolean;
  onStar: (horse: MarketplaceSearchHorse, isStarred: boolean) => void;
}

export function CatalogRow({
  horse,
  mode,
  isChosen,
  onChoose,
  isStarred,
  onStar,
}: CatalogRowProps) {
  return (
    <li className="catalog-row" data-chosen={isChosen || undefined}>
      <button
        type="button"
        className="catalog-row__horse"
        aria-current={isChosen || undefined}
        onClick={() => onChoose(horse)}
      >
        <CatalogPicture horse={horse} />
        <span className="catalog-row__words">
          <span className="catalog-row__name">{horse.name}</span>{' '}
          <span className="catalog-row__small">
            {horse.breed} · {horse.age === null ? 'Age unknown' : `${horse.age} yr`} · {horse.sex}
          </span>
        </span>{' '}
        <span className="catalog-row__coat">
          {horse.color ?? 'Color unknown'}{' '}
          <span className="catalog-row__small">{horse.owner.username}</span>
        </span>{' '}
        <span className="catalog-row__terms">
          <Terms horse={horse} mode={mode} />
        </span>
      </button>
      {!horse.isOwnHorse && (
        <button
          type="button"
          className="catalog-row__star"
          aria-label={`Shortlist ${horse.name}`}
          aria-pressed={isStarred}
          onClick={() => onStar(horse, !isStarred)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2.8l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7-5.9-3.6-5.9 3.6 1.6-6.7-5.2-4.5 6.8-.6z" />
          </svg>
        </button>
      )}
    </li>
  );
}
