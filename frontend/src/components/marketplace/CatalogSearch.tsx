/**
 * The Sale Catalog's search strip, with the chips under it (Equoria-aqxv4.5,
 * Q-DESK-1251 A): one box for a name or a number, breed, sex, the most the player
 * will pay, and More filters. Every change goes back to page 1.
 */
import { useRef, useState } from 'react';
import { useBreeds } from '@/hooks/api/useBreeds';
import { useTypedFilter } from '@/hooks/useTypedFilter';
import {
  catalogModeOf,
  findTextOf,
  priceCapOf,
  withFindText,
  withPriceCap,
  type CatalogMode,
} from '@/lib/utils/saleCatalogFilters';
import type { CatalogPartProps } from './CatalogModes';
import { CatalogSelect, withChosen } from './CatalogSelect';
import { FilterChips } from './FilterChips';
import { digitsOf, longestPrice, MoreFilters, textOf, wholeOf } from './MoreFilters';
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

export function CatalogSearch({ filters, onChange }: CatalogPartProps) {
  const [isRefining, setRefining] = useState(false);
  const moreFilters = useRef<HTMLButtonElement>(null);
  const breeds = useBreeds();
  const breedId = textOf(filters.breedId);
  const breedOptions = [
    { value: '', label: 'Any breed' },
    ...(breeds.data ?? []).map(({ id, name }) => ({ value: String(id), label: name })),
  ];

  const find = useTypedFilter(findTextOf(filters), (text) =>
    onChange((before) => withFindText(before, text))
  );
  const capWord = capWords[catalogModeOf(filters)];
  const cap = useTypedFilter(textOf(priceCapOf(filters)), (text) =>
    onChange((before) => withPriceCap(before, wholeOf(text)))
  );

  return (
    <div className="catalog-search">
      <div className="catalog-search__room">
        <div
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
            onChange={(event) => find.setText(event.target.value)}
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
              onChange={(event) => cap.setText(digitsOf(event.target.value, longestPrice))}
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
      {breeds.isError && (
        <p className="catalog-trouble" role="alert">
          The breeds could not be read.{' '}
          <button
            type="button"
            className="catalog-trouble__again"
            onClick={() => void breeds.refetch()}
          >
            Read the breeds again
          </button>
        </p>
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
