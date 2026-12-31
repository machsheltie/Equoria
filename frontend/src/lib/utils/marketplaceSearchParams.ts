/**
 * Marketplace search ↔ page link (Equoria-j37s6, owner ruling Q-DESK-843 A).
 *
 * The search the player has set up lives in the page link's search params, so a
 * refresh or a shared link keeps it. Defaults (for sale + at stud, newest,
 * page 1) are left out of the link to keep it short.
 */
import type { MarketplaceSearchFilters } from '@/lib/api-client';

export const defaultMarketplaceFilters: MarketplaceSearchFilters = {
  forSale: true,
  atStud: true,
  sort: 'newest',
  page: 1,
};

const sorts = ['priceAsc', 'priceDesc', 'newest', 'youngest'] as const;
const studModes = ['public', 'private'] as const;
const numberKeys = [
  'horseId',
  'breedId',
  'minAge',
  'maxAge',
  'minPrice',
  'maxPrice',
  'minStudFee',
  'maxStudFee',
] as const;
const textKeys = ['find', 'name', 'sex', 'color'] as const;
const ownedKeys = [
  'forSale',
  'atStud',
  'sort',
  'page',
  'studMode',
  ...numberKeys,
  ...textKeys,
  // Read here and never written by a search, so every new search closes the shortlist.
  'shortlist',
] as const;

function wholeNumber(raw: string | null): number | undefined {
  return raw !== null && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw))
    ? Number(raw)
    : undefined;
}

export function filtersFromParams(params: URLSearchParams): MarketplaceSearchFilters {
  const filters: MarketplaceSearchFilters = {
    ...defaultMarketplaceFilters,
    forSale: params.get('forSale') !== '0',
    atStud: params.get('atStud') !== '0',
  };
  const sort = params.get('sort');
  if (sort && (sorts as readonly string[]).includes(sort)) {
    filters.sort = sort as MarketplaceSearchFilters['sort'];
  }
  const page = wholeNumber(params.get('page'));
  if (page && page >= 1) filters.page = page;
  const studMode = params.get('studMode');
  if (studMode && (studModes as readonly string[]).includes(studMode)) {
    filters.studMode = studMode as MarketplaceSearchFilters['studMode'];
  }
  for (const key of numberKeys) {
    const value = wholeNumber(params.get(key));
    if (value !== undefined) filters[key] = value;
  }
  for (const key of textKeys) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return filters;
}

/** The page of the shortlist that is open over the search; undefined when it is shut. */
export function shortlistPageFrom(params: URLSearchParams): number | undefined {
  return wholeNumber(params.get('shortlist')) || undefined;
}

/** Returns a copy of `base` with the search filters replaced; other params are kept. */
export function paramsFromFilters(
  filters: MarketplaceSearchFilters,
  base: URLSearchParams = new URLSearchParams()
): URLSearchParams {
  const next = new URLSearchParams(base);
  for (const key of ownedKeys) next.delete(key);
  if (!filters.forSale) next.set('forSale', '0');
  if (!filters.atStud) next.set('atStud', '0');
  if (filters.sort && filters.sort !== defaultMarketplaceFilters.sort) {
    next.set('sort', filters.sort);
  }
  if (filters.page && filters.page > 1) next.set('page', String(filters.page));
  if (filters.studMode) next.set('studMode', filters.studMode);
  for (const key of numberKeys) {
    const value = filters[key];
    if (value !== undefined) next.set(key, String(value));
  }
  for (const key of textKeys) {
    const value = filters[key];
    if (value) next.set(key, value);
  }
  return next;
}
