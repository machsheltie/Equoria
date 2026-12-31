/**
 * The Sale Catalog's search strip, with the chips under it (Equoria-aqxv4.5,
 * Q-DESK-1251 A): one box for a name or a number, breed, sex, the most the player
 * will pay, and More filters. Every change goes back to page 1.
 */
import { useCallback, useRef, useState } from 'react';
import { useBreeds } from '@/hooks/api/useBreeds';
import type { CatalogBoxes } from '@/hooks/useCatalogSearch';
import { catalogModeOf, textOf, wholeOf, type CatalogMode } from '@/lib/utils/saleCatalogFilters';
import type { CatalogPartProps } from './CatalogModes';
import { CatalogSelect, withChosen } from './CatalogSelect';
import { FilterChips } from './FilterChips';
import { digitsOf, longestPrice, MoreFilters } from './MoreFilters';
import './saleCatalog.css';

/** The longest text the server reads in this box. */
const longestFind = 100;

/** The server matches the young horses with the grown ones. */
const sexOptions = [
  { value: '', label: 'Any sex' },
  { value: 'Mare', label: 'Mares & Fillies' },
  { value: 'Stallion', label: 'Stallions & Colts' },
];

/** All horses has no price box: a horse that is not listed has no price. */
const capWords: Partial<Record<CatalogMode, string>> = {
  allOffers: 'Max offer',
  forSale: 'Max price',
  atStud: 'Max fee',
};

interface CatalogSearchProps extends CatalogPartProps {
  boxes: CatalogBoxes;
}

export function CatalogSearch({ filters, onChange, boxes }: CatalogSearchProps) {
  const { find, cap } = boxes;
  const [isRefining, setRefining] = useState(false);
  /** Which failure of the breeds the player has put away: when it was. */
  const [closedNotice, setClosedNotice] = useState<number>();
  /** While the player's own "Read the breeds again" runs, the notice and its button stay. */
  const [isReadingAgain, setReadingAgain] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const moreFilters = useRef<HTMLButtonElement>(null);
  const breeds = useBreeds();
  const breedId = textOf(filters.breedId);
  const breedOptions = [
    { value: '', label: 'Any breed' },
    ...(breeds.data ?? []).map(({ id, name }) => ({ value: String(id), label: name })),
  ];

  const capWord = capWords[catalogModeOf(filters)];
  const focusBreed = useCallback(() => strip.current?.querySelector('select')?.focus(), []);
  const readBreedsAgain = async () => {
    setReadingAgain(true);
    await breeds.refetch();
    setReadingAgain(false);
  };
  const hasNotice = isReadingAgain || (breeds.isError && closedNotice !== breeds.errorUpdatedAt);
  // The breeds can also be read by themselves, when the player comes back to the window. The
  // notice goes with the keyboard in it then: this runs just before it leaves the page, as an
  // effect would not. A player who has moved on is left where they are.
  const notice = useCallback(
    (shown: HTMLDivElement) => () => {
      if (shown.contains(document.activeElement)) focusBreed();
    },
    [focusBreed]
  );

  return (
    <div className="catalog-search">
      <div className="catalog-search__room">
        <div
          ref={strip}
          className="catalog-strip"
          role="search"
          aria-label="Horses"
          data-price={capWord !== undefined}
        >
          <input
            type="text"
            className="catalog-strip__box"
            aria-label="Horse name or number"
            placeholder="Horse name or #"
            maxLength={longestFind}
            autoComplete="off"
            value={find.value}
            onChange={(event) => find.onType(event.target.value)}
            onBlur={find.onBlur}
            onKeyDown={find.onKeyDown}
          />
          <CatalogSelect
            aria-label="Breed"
            value={breedId}
            options={withChosen(breedOptions, breedId, 'The breed you chose')}
            onChange={(value) =>
              onChange((before) => ({ ...before, breedId: wholeOf(value), page: 1 }))
            }
          />
          <CatalogSelect
            aria-label="Sex"
            value={filters.sex ?? ''}
            options={withChosen(sexOptions, filters.sex ?? '', filters.sex ?? '')}
            onChange={(value) =>
              onChange((before) => ({ ...before, sex: value || undefined, page: 1 }))
            }
          />
          {capWord && (
            <input
              type="text"
              inputMode="numeric"
              className="catalog-strip__box"
              aria-label={`${capWord} in EQ`}
              placeholder={`${capWord} · EQ`}
              autoComplete="off"
              value={cap.value}
              onChange={(event) => cap.onType(digitsOf(event.target.value, longestPrice))}
              onBlur={cap.onBlur}
              onKeyDown={cap.onKeyDown}
            />
          )}
          <button
            type="button"
            ref={moreFilters}
            className="catalog-strip__more"
            aria-haspopup="dialog"
            onClick={() => setRefining(true)}
          >
            More filters
          </button>
        </div>
      </div>
      {/* Over what follows, not above it: it can come late, and Buy must not move under a
          finger. So it can be put away. */}
      {hasNotice && (
        <div ref={notice} className="catalog-search__under">
          <p className="catalog-trouble" role="alert">
            <span key={breeds.errorUpdatedAt}>The breeds could not be read.</span>{' '}
            <button
              type="button"
              className="catalog-trouble__again"
              // Not disabled: the keyboard stays on it.
              aria-disabled={isReadingAgain || undefined}
              aria-busy={isReadingAgain || undefined}
              onClick={() => !isReadingAgain && void readBreedsAgain()}
            >
              Read the breeds again
            </button>{' '}
            <button
              type="button"
              className="catalog-trouble__again"
              aria-label="Close this notice"
              onClick={() => {
                setClosedNotice(breeds.errorUpdatedAt);
                setReadingAgain(false);
                focusBreed();
              }}
            >
              Close
            </button>
          </p>
        </div>
      )}
      <FilterChips
        filters={filters}
        onChange={onChange}
        onLastRemoved={() => moreFilters.current?.focus()}
      />
      <MoreFilters
        open={isRefining}
        onClose={() => setRefining(false)}
        filters={filters}
        onChange={onChange}
      />
    </div>
  );
}
