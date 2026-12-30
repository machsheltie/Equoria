/**
 * HorseSearch — the Marketplace horse search (Equoria-q4uem.9.1).
 *
 * Owner ruling 2026-10-27 (q104): the search covers all horses. The player ticks
 * "For sale", "At stud", or both. Filters are age, breed, gender, color, sale
 * price, stud price and Public or Private stud; sort is by price either way.
 * Results are a ledger of rows, not a wall of cards. Clicking a horse opens its
 * one horse page; a horse for sale also offers Buy.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, ShoppingCart } from 'lucide-react';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { Input, Select, FormField, Checkbox, type SelectProps } from '@/components/ui/form';
import { Skeleton, ErrorState } from '@/components/ui/state';
import { EmptyState } from '@/components/ui/EmptyState';
import { userMessageFor } from '@/lib/http/userMessage';
import { ListingDetailDialog } from '@/components/marketplace/ListingDetailDialog';
import { HorseSearchRow, toListing } from '@/components/marketplace/HorseSearchRow';
import {
  useCoatColors,
  useMarketplaceSearch,
  useReadListingAgain,
} from '@/hooks/api/useMarketplace';
import { useBreeds } from '@/hooks/api/useBreeds';
import { useMarketplaceSearchParams } from '@/hooks/useMarketplaceSearchParams';
import type { MarketplaceSearchFilters, MarketplaceSearchHorse } from '@/lib/api-client';

// Debounce window for the name input (Equoria-gb2uq): one request per pause, not per key.
const textDebounceMs = 300;
// Matches PostgreSQL int4 upper bound validated by horseSearchQuery.mjs.
const maxHorseId = 2147483647;

const sortOptions = [
  { value: 'newest', label: 'Newest First' },
  { value: 'priceAsc', label: 'Price: Low → High' },
  { value: 'priceDesc', label: 'Price: High → Low' },
  { value: 'youngest', label: 'Youngest First' },
];

// Sex values are sex GROUPS: the server matches Mare→{Mare,Filly} and Stallion→{Stallion,Colt}.
const sexOptions = [
  { value: '', label: 'Any Sex' },
  { value: 'Mare', label: 'Mares & Fillies' },
  { value: 'Stallion', label: 'Stallions & Colts' },
];

const studModeOptions = [
  { value: '', label: 'Public or Private' },
  { value: 'public', label: 'Public Stud' },
  { value: 'private', label: 'Private Stud' },
];

const numberFilters = [
  { key: 'minAge', label: 'Min Age' },
  { key: 'maxAge', label: 'Max Age' },
  { key: 'minPrice', label: 'Min Sale Price (EQ)' },
  { key: 'maxPrice', label: 'Max Sale Price (EQ)' },
  { key: 'minStudFee', label: 'Min Stud Fee (EQ)' },
  { key: 'maxStudFee', label: 'Max Stud Fee (EQ)' },
] as const;

/**
 * A list whose chosen name is read in full (Equoria-g1i3m). A closed list is one
 * line and cuts a long name off, so the name is written over it, wrapping, and
 * the box grows to fit. The list underneath stays the control for the mouse,
 * the keyboard and screen readers, which is why the written name is hidden from them.
 */
const WholeNameSelect: React.FC<SelectProps> = ({ options = [], value, ...props }) => (
  <div className="market-pick">
    <Select {...props} value={value} options={options} />
    <span aria-hidden="true" className="market-pick__name text-sm">
      {/* A value the list does not hold shows its first choice, as the list does. */}
      {(options.find((option) => option.value === value) ?? options[0])?.label}
    </span>
  </div>
);

export function emptyTitle(f: Pick<MarketplaceSearchFilters, 'forSale' | 'atStud'>): string {
  if (!f.forSale && !f.atStud) return 'No matching horses found';
  if (f.forSale && f.atStud) return 'No horses for sale or at stud right now';
  if (f.atStud) return 'No stallions at stud right now';
  return 'No horses listed for sale right now';
}

const RowSkeleton: React.FC = () => (
  <li className="flex gap-4 py-4" data-testid="listing-skeleton">
    <Skeleton.Rect className="w-16 h-16 flex-shrink-0" />
    <div className="flex-1 space-y-2">
      <Skeleton.Line className="w-1/3" />
      <Skeleton.Line className="w-2/3" />
    </div>
  </li>
);

interface HorseSearchProps {
  userBalance: number;
  onPurchased: (_horseName: string) => void;
}

export const HorseSearch: React.FC<HorseSearchProps> = ({ userBalance, onPurchased }) => {
  // The search lives in the page link, so a refresh keeps it (Equoria-j37s6).
  const [filters, setFilters] = useMarketplaceSearchParams();
  const [nameInput, setNameInput] = useState(filters.name ?? '');
  const [horseIdInput, setHorseIdInput] = useState(
    filters.horseId !== undefined ? String(filters.horseId) : ''
  );
  const [showFilters, setShowFilters] = useState(false);
  const [buying, setBuying] = useState<MarketplaceSearchHorse | null>(null);

  const horseIdOutOfRange = horseIdInput.length > 0 && Number(horseIdInput) > maxHorseId;

  const { data, isLoading, isError, error, refetch } = useMarketplaceSearch(
    filters,
    !horseIdOutOfRange
  );
  const horses = data?.horses ?? [];
  const pagination = data?.pagination;
  const allHorsesMode = !filters.forSale && !filters.atStud;

  const { data: breedsData } = useBreeds();
  const breedOptions = [
    { value: '', label: 'All Breeds' },
    ...(breedsData ?? []).map((b) => ({ value: String(b.id), label: b.name })),
  ];

  // Owner ruling 2026-10-28 (q190, Equoria-merxy): color is a dropdown of every coat color.
  const { data: coatColors } = useCoatColors();
  const colorOptions = [
    { value: '', label: 'Any Color' },
    ...(coatColors ?? []).map((color) => ({ value: color, label: color })),
  ];

  const update = useCallback(
    <K extends keyof MarketplaceSearchFilters>(key: K, value: MarketplaceSearchFilters[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
    },
    [setFilters]
  );

  // The name and horse ID reach the query key only after the player pauses typing.
  useEffect(() => {
    const name = nameInput.trim() || undefined;
    const rawId = horseIdInput.trim();
    if (rawId && Number(rawId) > maxHorseId) {
      return undefined;
    }
    const parsedId =
      /^\d+$/.test(rawId) && Number(rawId) >= 1 && Number(rawId) <= maxHorseId
        ? Number(rawId)
        : undefined;
    const handle = window.setTimeout(() => {
      setFilters((prev) =>
        prev.name === name && prev.horseId === parsedId
          ? prev
          : { ...prev, name, horseId: parsedId, page: 1 }
      );
    }, textDebounceMs);
    return () => window.clearTimeout(handle);
  }, [nameInput, horseIdInput, setFilters]);

  // The horse on offer looks different now (Equoria-li9s4.5): show it as it is, if it is still open.
  const readListingAgain = useReadListingAgain((now) =>
    setBuying((open) => (open?.id === now.id ? now : open))
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mb-4">
        <fieldset className="market-choices flex flex-wrap items-center gap-5 border-0 p-0 m-0">
          <legend className="sr-only">Show me</legend>
          <label className="flex items-center gap-2 min-h-11 cursor-pointer text-[var(--text-primary)]">
            <Checkbox
              checked={allHorsesMode}
              onCheckedChange={(checked) => {
                if (checked === true) {
                  setFilters((prev) => ({
                    ...prev,
                    forSale: false,
                    atStud: false,
                    minPrice: undefined,
                    maxPrice: undefined,
                    minStudFee: undefined,
                    maxStudFee: undefined,
                    studMode: undefined,
                    page: 1,
                  }));
                } else {
                  setFilters((prev) => ({ ...prev, forSale: true, atStud: true, page: 1 }));
                }
              }}
              aria-label="All horses"
              data-testid="filter-all-horses"
            />
            <span>All horses</span>
          </label>
          <label className="flex items-center gap-2 min-h-11 cursor-pointer text-[var(--text-primary)]">
            <Checkbox
              checked={filters.forSale}
              onCheckedChange={(v) => {
                const next = v === true;
                setFilters((prev) => ({
                  ...prev,
                  forSale: next,
                  ...(next ? {} : { minPrice: undefined, maxPrice: undefined }),
                  page: 1,
                }));
              }}
              aria-label="Horses for sale"
            />
            <span>For sale</span>
          </label>
          <label className="flex items-center gap-2 min-h-11 cursor-pointer text-[var(--text-primary)]">
            <Checkbox
              checked={filters.atStud}
              onCheckedChange={(v) => {
                const next = v === true;
                setFilters((prev) => ({
                  ...prev,
                  atStud: next,
                  ...(next
                    ? {}
                    : { minStudFee: undefined, maxStudFee: undefined, studMode: undefined }),
                  page: 1,
                }));
              }}
              aria-label="Stallions at stud"
            />
            <span>At stud</span>
          </label>
        </fieldset>
        <div className="market-search__name flex-1 relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="text"
            placeholder="Search by name…"
            aria-label="Search horses by name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="market-search__id w-28">
          <Input
            type="text"
            inputMode="numeric"
            maxLength={10}
            placeholder="Horse #ID"
            aria-label="Search by horse ID"
            aria-invalid={horseIdOutOfRange || undefined}
            data-testid="filter-horse-id"
            value={horseIdInput}
            onChange={(e) =>
              setHorseIdInput(e.target.value.replace(/[^0-9]/g, '').replace(/^0+/, ''))
            }
          />
        </div>
        <Select
          value={filters.sort ?? 'newest'}
          aria-label="Sort listings"
          onChange={(e) => update('sort', e.target.value as MarketplaceSearchFilters['sort'])}
          options={sortOptions}
          className="market-search__sort w-auto"
        />
        <Button
          type="button"
          variant={showFilters ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Advanced filters"
          aria-pressed={showFilters}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {showFilters && (
        <Surface
          variant="panel"
          className="market-filters mb-4 grid grid-cols-2 md:grid-cols-4 gap-3"
        >
          <FormField label="Breed" htmlFor="filter-breedId">
            {(fieldProps) => (
              <WholeNameSelect
                {...fieldProps}
                value={filters.breedId !== undefined ? String(filters.breedId) : ''}
                onChange={(e) =>
                  update('breedId', e.target.value ? Number(e.target.value) : undefined)
                }
                options={breedOptions}
              />
            )}
          </FormField>
          <FormField label="Sex" htmlFor="filter-sex">
            {(fieldProps) => (
              <Select
                {...fieldProps}
                value={filters.sex ?? ''}
                onChange={(e) => update('sex', e.target.value || undefined)}
                options={sexOptions}
              />
            )}
          </FormField>
          <FormField label="Color" htmlFor="filter-color">
            {(fieldProps) => (
              <WholeNameSelect
                {...fieldProps}
                value={filters.color ?? ''}
                onChange={(e) => update('color', e.target.value || undefined)}
                options={colorOptions}
              />
            )}
          </FormField>
          <FormField label="Stud" htmlFor="filter-studMode">
            {(fieldProps) => (
              <Select
                {...fieldProps}
                disabled={!filters.atStud}
                value={filters.studMode ?? ''}
                onChange={(e) =>
                  update(
                    'studMode',
                    (e.target.value || undefined) as MarketplaceSearchFilters['studMode']
                  )
                }
                options={studModeOptions}
              />
            )}
          </FormField>
          {numberFilters.map(({ key, label }) => {
            const isDisabled =
              ((key === 'minPrice' || key === 'maxPrice') && !filters.forSale) ||
              ((key === 'minStudFee' || key === 'maxStudFee') && !filters.atStud);
            return (
              <FormField key={key} label={label} htmlFor={`filter-${key}`}>
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    type="number"
                    min={0}
                    disabled={isDisabled}
                    value={filters[key] ?? ''}
                    onChange={(e) =>
                      update(key, e.target.value ? Number(e.target.value) : undefined)
                    }
                  />
                )}
              </FormField>
            );
          })}
        </Surface>
      )}

      {horseIdOutOfRange ? (
        <Surface variant="panel" role="alert" data-testid="horse-id-range-error">
          <p className="text-sm text-[var(--status-danger)]">
            Horse ID must be 2,147,483,647 or less.
          </p>
        </Surface>
      ) : isLoading ? (
        <ul
          className="divide-y divide-[var(--glass-border)]"
          role="status"
          aria-label="Loading listings"
        >
          {[...Array(4)].map((_, i) => (
            <RowSkeleton key={i} />
          ))}
        </ul>
      ) : isError ? (
        // ERROR before EMPTY (doctrine §1): a failed search must never read as "nothing here".
        <SearchError error={error} onRetry={() => refetch()} />
      ) : horses.length === 0 ? (
        <EmptyState
          variant="no-results"
          icon={<ShoppingCart className="h-8 w-8" aria-hidden="true" />}
          title={emptyTitle(filters)}
          description="Check back soon!"
        />
      ) : (
        <ul className="divide-y divide-[var(--glass-border)]">
          {horses.map((h) => (
            <HorseSearchRow key={h.id} horse={h} onBuy={setBuying} />
          ))}
        </ul>
      )}

      {!horseIdOutOfRange && pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-6" data-testid="pagination">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={(filters.page ?? 1) <= 1}
            onClick={() => setFilters((prev) => ({ ...prev, page: (prev.page ?? 1) - 1 }))}
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </Button>
          <span className="text-sm text-[var(--text-muted)]">
            Page {filters.page ?? 1} of {pagination.totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={(filters.page ?? 1) >= pagination.totalPages}
            onClick={() => setFilters((prev) => ({ ...prev, page: (prev.page ?? 1) + 1 }))}
            aria-label="Next page"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {buying && buying.sale && (
        <ListingDetailDialog
          listing={toListing(buying)}
          userBalance={userBalance}
          onClose={() => setBuying(null)}
          onPurchased={(name) => {
            setBuying(null);
            onPurchased(name);
          }}
          onColorChanged={() => readListingAgain.mutate(buying.id)}
        />
      )}
    </div>
  );
};

const SearchError: React.FC<{ error: unknown; onRetry: () => void }> = ({ error, onRetry }) => {
  const { title, message, retryable } = userMessageFor(error);
  return (
    <ErrorState
      title={title}
      message={message}
      retry={retryable ? { label: 'Try Again', onClick: onRetry } : undefined}
    />
  );
};
