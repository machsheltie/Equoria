/**
 * The Sale Catalog's search rules (Equoria-aqxv4.5, Q-DESK-1251 A): the four choices,
 * the one price box, the box for a name or number, and the chips.
 */
import { describe, expect, it } from 'vitest';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { filtersFromParams, paramsFromFilters } from '../marketplaceSearchParams';
import {
  catalogChips,
  catalogModeOf,
  findTextOf,
  priceCapOf,
  withCatalogMode,
  withFindText,
  withPage,
  withoutChip,
  withPriceCap,
} from '../saleCatalogFilters';

const search = (address: string) => filtersFromParams(new URLSearchParams(address));
const chipWords = (filters: MarketplaceSearchFilters) =>
  catalogChips(filters).map(({ label }) => label);

describe('the four choices', () => {
  it.each([
    ['', 'allOffers'],
    ['atStud=0', 'forSale'],
    ['forSale=0', 'atStud'],
    ['forSale=0&atStud=0', 'allHorses'],
  ])('reads the address "%s" as %s', (address, mode) => {
    expect(catalogModeOf(search(address))).toBe(mode);
  });

  it('keeps the shared filters and goes back to page 1', () => {
    const next = withCatalogMode(
      search('breedId=5&sex=Mare&minAge=3&sort=priceAsc&page=9'),
      'forSale'
    );
    expect(paramsFromFilters(next).toString()).toBe(
      'atStud=0&sort=priceAsc&breedId=5&minAge=3&sex=Mare'
    );
  });

  it('carries the most the player will pay, and drops what the new choice does not have', () => {
    const forSale = search('atStud=0&minPrice=100&maxPrice=4000');
    expect(withCatalogMode(forSale, 'allOffers')).toMatchObject({
      minPrice: 100,
      maxPrice: 4000,
      maxStudFee: 4000,
    });
    const atStud = withCatalogMode(forSale, 'atStud');
    expect(atStud.maxStudFee).toBe(4000);
    expect(atStud.maxPrice).toBeUndefined();
    expect(atStud.minPrice).toBeUndefined();

    const all = withCatalogMode(search('minStudFee=5&maxPrice=9&studMode=private'), 'allHorses');
    expect(paramsFromFilters(all).toString()).toBe('forSale=0&atStud=0');
  });
});

describe('the one price box', () => {
  it('sets the sale price and the stud fee in All offers, and one of them otherwise', () => {
    expect(withPriceCap(search('page=4'), 4000)).toMatchObject({
      maxPrice: 4000,
      maxStudFee: 4000,
      page: 1,
    });
    expect(withPriceCap(search('atStud=0'), 4000).maxStudFee).toBeUndefined();
    expect(withPriceCap(search('forSale=0'), 800).maxPrice).toBeUndefined();
  });

  it('does not claim one limit when an address holds two', () => {
    expect(priceCapOf(search('maxPrice=4000&maxStudFee=4000'))).toBe(4000);
    expect(priceCapOf(search('maxPrice=4000&maxStudFee=800'))).toBeUndefined();
    expect(priceCapOf(search('maxPrice=4000'))).toBeUndefined();
  });
});

describe('the box for a name or number', () => {
  it('shows the name or number of an address saved before the box', () => {
    expect(findTextOf(search('name=Storm'))).toBe('Storm');
    expect(findTextOf(search('horseId=100004'))).toBe('#100004');
    expect(findTextOf(search('find=%23100004'))).toBe('#100004');
  });

  it('replaces what an old address held', () => {
    const next = withFindText(search('name=Storm&horseId=7&page=3'), '#12');
    expect(paramsFromFilters(next).toString()).toBe('find=%2312');
  });
});

describe('a page', () => {
  it('is turned in the search that was drawn', () => {
    const drawn = search('minAge=3&page=3');
    expect(withPage(search('minAge=3&page=3'), drawn, 4)).toEqual(search('minAge=3&page=4'));
    expect(withPage(search('minAge=3&page=4'), drawn, 2)).toEqual(search('minAge=3&page=2'));
  });

  it('is not carried into a search that has changed since', () => {
    const drawn = search('minAge=3&page=3');
    const typed = withFindText(drawn, 'Storm');
    expect(withPage(typed, drawn, 4)).toBe(typed);
    expect(withPage(withoutChip(drawn, 'minAge'), drawn, 4).page).toBe(1);
  });
});

describe('the chips', () => {
  it('names each filter the strip does not show', () => {
    expect(
      chipWords(search('atStud=0&breedId=5&sex=Mare&maxPrice=4000&minAge=3&maxAge=8'))
    ).toEqual(['Age from 3', 'Age to 8']);
    expect(
      chipWords(search('forSale=0&minStudFee=200&maxStudFee=800&studMode=private&color=Bay'))
    ).toEqual(['Bay', 'Stud from 200', 'Stud · Private']);
    expect(chipWords(search('minPrice=1500&maxPrice=4000&maxStudFee=800'))).toEqual([
      'Price from 1,500',
      'Price to 4,000',
      'Stud to 800',
    ]);
  });

  it('hides nothing an old address asks for', () => {
    expect(chipWords(search('name=Storm&horseId=7'))).toEqual(['Horse #7']);
    expect(chipWords(search('find=Moon&name=Storm'))).toEqual(['Name · Storm']);
  });

  it('leaves out a price filter that All horses does not use', () => {
    expect(chipWords(search('forSale=0&atStud=0&minPrice=5&maxStudFee=9&studMode=public'))).toEqual(
      []
    );
  });

  it('takes away its own filter only, and goes back to page 1', () => {
    const next = withoutChip(search('breedId=5&minAge=3&maxAge=8&page=3'), 'minAge');
    expect(paramsFromFilters(next).toString()).toBe('breedId=5&maxAge=8');
  });
});
