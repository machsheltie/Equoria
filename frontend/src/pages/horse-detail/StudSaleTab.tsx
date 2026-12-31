/**
 * StudSaleTab — the horse's Stud / Sale area. Story 12-4 / 15-5 / Equoria-q072.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Equoria-q4uem.9 (owner rulings q89-q95, q104-q110): a stallion's stud
 * standing is one three-way choice with the fee beside it; "Breed to <name>"
 * breeds one of her mares to her own stallion, free and at once; a
 * "Breeding requests" button lists the requests for this horse. There is no
 * Breeding Hall and no Marketplace link here (q105).
 */

import React from 'react';
import type { Horse } from './HorseDetailPageTypes';
import StudStanding from './stud/StudStanding';
import BreedToStallion from './stud/BreedToStallion';
import BreedingRequests from './stud/BreedingRequests';
import { maxBreedingAge, minBreedingAge } from '@/lib/horseAgePolicy';
import VisitorStudSale from './stud/VisitorStudSale';
import { InlineError } from '@/components/ui/state';
import { useTold } from '@/hooks/api/useLeftPurchase';
import { useHorseVisitData } from './horseVisitContext';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';

interface StudSaleTabProps {
  horse: Horse;
  onListForSale: () => void;
  onDelist: () => void;
  isDelisting: boolean;
  /** Authored copy for a refused delist, shown under the listing control (q161). */
  delistError?: string;
  /** Why the Buy button of another player's horse is gone, said where it stood. */
  saleGone?: string;
  /** The press of Buy that those words answer. */
  saleGonePress?: number;
}

const StudSaleTab: React.FC<StudSaleTabProps> = ({
  horse,
  onListForSale,
  onDelist,
  isDelisting,
  delistError,
  saleGone,
  saleGonePress,
}) => {
  useTold(saleGone ? saleGonePress : undefined);
  // Visitor mode (q205): the same tab, read-only; the visitor's own actions
  // (breed to a stallion at stud, answer a request, buy a listed horse)
  // replace the owner's stud and sale controls.
  const visit = useHorseVisitData();
  const isMale =
    horse.gender?.toLowerCase() === 'stallion' || horse.gender?.toLowerCase() === 'male';
  const isFemale =
    horse.gender?.toLowerCase() === 'mare' || horse.gender?.toLowerCase() === 'female';

  const ageYears = typeof horse.ageYears === 'number' ? horse.ageYears : null;
  const canBreed = ageYears === null || (ageYears >= minBreedingAge && ageYears <= maxBreedingAge);

  return (
    <div className="tack-room" data-testid="stud-sale-tab">
      <div>
        <h3 className="horse-page-title stud-sale-heading">Stud &amp; Sale</h3>
        <p className="horse-page-quiet">
          {horse.name}&apos;s place {isMale && 'at stud and '}on the sale list.
        </p>
      </div>

      {/* Current Listing Status */}
      <dl className="horse-page-ledger">
        <div className="horse-page-ledger__row">
          <dt className="horse-page-ledger__label">Current Status</dt>
          <dd className="horse-page-ledger__value tack-room__status">
            {horse.forSale
              ? typeof horse.salePrice === 'number'
                ? `Listed for ${horse.salePrice.toLocaleString()} EQ`
                : 'Listed for sale'
              : 'Not Listed'}
          </dd>
        </div>
      </dl>

      {/* Equoria-8xfo (31F-FE-2) — Conformation Titles block. Hidden when
          horse has never been entered in a conformation show
          (titlePoints === 0 && currentTitle == null). */}
      {((horse.titlePoints ?? 0) > 0 || horse.currentTitle) && (
        <div data-testid="conformation-titles-block">
          <p className="horse-page-subtitle">Conformation Titles</p>
          <dl className="horse-page-ledger">
            <div className="horse-page-ledger__row">
              <dt className="horse-page-ledger__label">Current Title</dt>
              <dd
                className="horse-page-ledger__value horse-page-tone--gold"
                data-testid="conformation-current-title"
              >
                {horse.currentTitle ?? '—'}
              </dd>
            </div>
            <div className="horse-page-ledger__row">
              <dt className="horse-page-ledger__label">Title Points</dt>
              <dd className="horse-page-ledger__value" data-testid="conformation-title-points">
                {(horse.titlePoints ?? 0).toLocaleString()}
              </dd>
            </div>
            {horse.breedingValueBoost && horse.breedingValueBoost > 0 ? (
              <div className="horse-page-ledger__row">
                <dt className="horse-page-ledger__label">Breeding Value Boost</dt>
                <dd
                  className="horse-page-ledger__value horse-page-tone--good"
                  data-testid="conformation-breeding-boost"
                >
                  +{(horse.breedingValueBoost * 100).toFixed(0)}%
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      )}

      {visit && <VisitorStudSale horse={visit} />}
      {saleGone && (
        <div className="tack-room__refusal">
          <InlineError message={saleGone} />
        </div>
      )}

      {!visit && isMale && (
        <div data-testid="stud-area">
          <StudStanding
            horseId={horse.id}
            horseName={horse.name}
            ageYears={ageYears}
            studStatus={horse.studStatus}
            studFee={horse.studFee}
          />
          {canBreed ? (
            <BreedToStallion
              stallion={{ id: horse.id, name: horse.name, breed: horse.breed || null }}
              kind="own"
              fee={0}
            />
          ) : (
            <p className="horse-page-quiet tack-room__age-note">
              {horse.name} can breed from age {minBreedingAge} to {maxBreedingAge}.
            </p>
          )}
          <BreedingRequests side="stallion" horseId={horse.id} horseName={horse.name} />
        </div>
      )}

      {!visit && isFemale && (
        <BreedingRequests side="mare" horseId={horse.id} horseName={horse.name} />
      )}

      {/* Listing Type Buttons */}
      {!visit && (
        <div>
          {!isFemale && !isMale && (
            <p className="horse-page-quiet tack-room__words">
              Stud listing is only available for stallions.
            </p>
          )}

          <button
            type="button"
            onClick={horse.forSale ? onDelist : onListForSale}
            disabled={isDelisting}
            aria-busy={isDelisting || undefined}
            className="horse-page-button horse-page-button--wide tack-room__listing"
            title={horse.forSale ? 'Remove marketplace listing' : 'List horse for sale'}
            data-testid="sale-listing-btn"
          >
            <span className="tack-room__listing-words">
              <span className="tack-room__listing-name">
                {horse.forSale ? 'Remove Sale Listing' : 'List for Sale'}
              </span>
              <span className="tack-room__listing-note">
                {horse.forSale
                  ? 'Take this horse off the Marketplace'
                  : `Place ${horse.name} on the Marketplace for other players to purchase`}
              </span>
            </span>
            <span className="tack-room__listing-action">
              {isDelisting ? 'Saving...' : horse.forSale ? 'Delist' : 'Set Price'}
            </span>
          </button>
          {delistError && (
            <div className="tack-room__refusal">
              <InlineError message={delistError} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default StudSaleTab;
