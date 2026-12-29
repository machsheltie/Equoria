/**
 * The Sale Catalog's search rules (Equoria-aqxv4.5, Q-DESK-1251 A).
 *
 * The four choices are the two market sides of the search: both, one, or neither
 * (every horse in Equoria). Every filter in force is shown once: in the strip when
 * the strip has a box for it, otherwise as a chip. That also holds for an address
 * saved before the strip was drawn.
 */
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { paramsFromFilters } from './marketplaceSearchParams';

export type CatalogMode = 'allOffers' | 'forSale' | 'atStud' | 'allHorses';

export const catalogModes: { mode: CatalogMode; label: string }[] = [
  { mode: 'allOffers', label: 'All offers' },
  { mode: 'forSale', label: 'For sale' },
  { mode: 'atStud', label: 'At stud' },
  { mode: 'allHorses', label: 'All horses' },
];

const sidesOf: Record<CatalogMode, Pick<MarketplaceSearchFilters, 'forSale' | 'atStud'>> = {
  allOffers: { forSale: true, atStud: true },
  forSale: { forSale: true, atStud: false },
  atStud: { forSale: false, atStud: true },
  allHorses: { forSale: false, atStud: false },
};

export function catalogModeOf({ forSale, atStud }: MarketplaceSearchFilters): CatalogMode {
  if (forSale) return atStud ? 'allOffers' : 'forSale';
  return atStud ? 'atStud' : 'allHorses';
}

/** A number as a box shows it, and back. An empty box is no filter. */
export const textOf = (value: number | undefined) => (value === undefined ? '' : String(value));
export const wholeOf = (text: string) => (text === '' ? undefined : Number(text));

/** The limit in the strip's price box. None when All offers has two different limits. */
export function priceCapOf(filters: MarketplaceSearchFilters): number | undefined {
  const { forSale, atStud, maxPrice, maxStudFee } = filters;
  if (forSale && atStud) return maxPrice === maxStudFee ? maxPrice : undefined;
  if (forSale) return maxPrice;
  return atStud ? maxStudFee : undefined;
}

export function withPriceCap(
  filters: MarketplaceSearchFilters,
  cap: number | undefined
): MarketplaceSearchFilters {
  return {
    ...filters,
    maxPrice: filters.forSale ? cap : undefined,
    maxStudFee: filters.atStud ? cap : undefined,
    page: 1,
  };
}

/** A side that is added takes the limit in the box; a side that is left takes its filters along. */
export function withCatalogMode(
  filters: MarketplaceSearchFilters,
  mode: CatalogMode
): MarketplaceSearchFilters {
  const { forSale, atStud } = sidesOf[mode];
  const cap = priceCapOf(filters);
  return {
    ...filters,
    forSale,
    atStud,
    minPrice: forSale ? filters.minPrice : undefined,
    maxPrice: forSale ? (filters.forSale ? filters.maxPrice : cap) : undefined,
    minStudFee: atStud ? filters.minStudFee : undefined,
    maxStudFee: atStud ? (filters.atStud ? filters.maxStudFee : cap) : undefined,
    studMode: atStud ? filters.studMode : undefined,
    page: 1,
  };
}

/** An address saved before this box has a name or a horse number instead. */
export function findTextOf({ find, name, horseId }: MarketplaceSearchFilters): string {
  return find ?? name ?? (horseId === undefined ? '' : `#${horseId}`);
}

export function withFindText(
  filters: MarketplaceSearchFilters,
  text: string
): MarketplaceSearchFilters {
  return { ...filters, find: text || undefined, name: undefined, horseId: undefined, page: 1 };
}

/** The search without its page: two pages of one search read the same. */
export const searchOf = (filters: MarketplaceSearchFilters) =>
  paramsFromFilters({ ...filters, page: 1 }).toString();

/**
 * Turns to a page of the search the player sees. A page number means nothing in another
 * search, so one that has changed since it was drawn keeps the page it starts at.
 */
export function withPage(
  filters: MarketplaceSearchFilters,
  drawn: MarketplaceSearchFilters,
  page: number
): MarketplaceSearchFilters {
  return searchOf(filters) === searchOf(drawn) ? { ...filters, page } : filters;
}

/** 6850 as "6,850 EQ". */
export const inEq = (amount: number) => `${amount.toLocaleString('en-US')} EQ`;

export interface CatalogChip {
  key: keyof MarketplaceSearchFilters;
  label: string;
}

export function catalogChips(filters: MarketplaceSearchFilters): CatalogChip[] {
  const { forSale, atStud, find, name, horseId, studMode } = filters;
  const hasOneCap = priceCapOf(filters) !== undefined;
  const amount = (words: string, value: number | undefined) =>
    value === undefined ? undefined : `${words} ${value.toLocaleString('en-US')}`;
  const boxHasOther = find !== undefined || name !== undefined;
  const labels: [CatalogChip['key'], string | undefined][] = [
    ['name', find !== undefined && name !== undefined ? `Name · ${name}` : undefined],
    ['horseId', horseId !== undefined && boxHasOther ? `Horse #${horseId}` : undefined],
    ['minAge', amount('Age from', filters.minAge)],
    ['maxAge', amount('Age to', filters.maxAge)],
    ['color', filters.color],
    ['minPrice', forSale ? amount('Price from', filters.minPrice) : undefined],
    ['maxPrice', forSale && !hasOneCap ? amount('Price to', filters.maxPrice) : undefined],
    ['minStudFee', atStud ? amount('Stud from', filters.minStudFee) : undefined],
    ['maxStudFee', atStud && !hasOneCap ? amount('Stud to', filters.maxStudFee) : undefined],
    [
      'studMode',
      atStud && studMode ? `Stud · ${studMode === 'public' ? 'Public' : 'Private'}` : undefined,
    ],
  ];
  return labels.flatMap(([key, label]) => (label === undefined ? [] : [{ key, label }]));
}

export function withoutChip(
  filters: MarketplaceSearchFilters,
  key: CatalogChip['key']
): MarketplaceSearchFilters {
  return { ...filters, [key]: undefined, page: 1 };
}
