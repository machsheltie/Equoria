/**
 * Horse Marketplace API client (Equoria-jog8w, Equoria-aodym slice 2, Epic 21).
 *
 * Path registry:
 *   GET    /api/v1/marketplace/search     → all-horses search (for sale and/or at stud)
 *   GET    /api/v1/marketplace/colors     → every coat color in the game (color dropdown)
 *   POST   /api/v1/marketplace/list       → list horse for sale
 *   DELETE /api/v1/marketplace/list/:id   → delist horse
 *   POST   /api/v1/marketplace/buy/:id    → purchase horse
 *   GET    /api/v1/marketplace/my-listings → seller's active listings
 *   GET    /api/v1/marketplace/history     → sale history
 *   POST   /api/v1/marketplace/store/buy  → buy store horse (Horse Trader)
 */

import { apiClient } from '../http/apiClient.js';
import type { HorseSummary } from './types.js';

export interface MarketplaceListing {
  id: number;
  name: string;
  breed: string;
  age: number | null;
  sex: string;
  salePrice: number;
  seller: string;
  stats: {
    speed: number;
    stamina: number;
    agility: number;
    precision: number;
    strength: number;
    intelligence: number;
  };
  imageUrl: string | null;
  color: string | null;
}

export interface MarketplacePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MarketplaceParent {
  id: number;
  name: string;
}

/** One horse in the all-horses search: for sale, at stud, or both (Equoria-q4uem.9.1). */
export interface MarketplaceSearchHorse {
  id: number;
  name: string;
  breed: string;
  age: number | null;
  sex: string;
  color: string | null;
  owner: { username: string };
  /** The parents; null for a store horse (Equoria-aqxv4.1). */
  sire?: MarketplaceParent | null;
  dam?: MarketplaceParent | null;
  /** True when the signed-in viewer owns this horse (all-horses search mode). */
  isOwnHorse?: boolean;
  stats: MarketplaceListing['stats'];
  /** Revealed traits only; the server never sends a hidden one. */
  revealedTraits: { positive: string[]; negative: string[] };
  /** Equoria-no441: each revealed trait id with its authored name. */
  traitLabels?: Record<string, string>;
  imageUrl: string | null;
  sale: { price: number } | null;
  stud: { mode: 'public' | 'private'; fee: number } | null;
}

export interface MarketplaceSearchResult {
  horses: MarketplaceSearchHorse[];
  pagination: MarketplacePagination;
}

export interface MarketplaceSearchFilters {
  /** When both are false, searches ALL owned horses in Equoria (Equoria-h3b6u / BF-02). */
  forSale: boolean;
  atStud: boolean;
  /** The Sale Catalog's one box: "#123" is that horse, anything else a name or a number. */
  find?: string;
  horseId?: number;
  name?: string;
  breedId?: number;
  /** 'Mare' | 'Stallion' (the server matches the whole sex group). */
  sex?: string;
  color?: string;
  minAge?: number;
  maxAge?: number;
  minPrice?: number;
  maxPrice?: number;
  minStudFee?: number;
  maxStudFee?: number;
  studMode?: 'public' | 'private';
  sort?: 'priceAsc' | 'priceDesc' | 'newest' | 'youngest';
  page?: number;
}

export interface MyListing {
  id: number;
  name: string;
  breed: string;
  age: number | null;
  sex: string;
  salePrice: number;
  imageUrl: string | null;
}

export interface SaleHistoryEntry {
  id: number;
  horseName: string;
  salePrice: number;
  soldAt: string;
  type: 'sold' | 'bought';
  counterparty: string;
}

/** One server page of the sale history. `pageInfo.nextCursor` continues the list (Equoria-r8uzh). */
export interface SaleHistoryPage {
  data: SaleHistoryEntry[];
  pageInfo?: { nextCursor: string | null; hasMore: boolean };
}

export interface BuyHorseResult {
  horseName: string;
  salePrice: number;
  sellerUsername: string;
  saleId: number;
  newBalance: number;
}

export const horseMarketplaceApi = {
  /** `limit` is how many horses a page holds; without it the server decides. */
  search: (filters: MarketplaceSearchFilters, limit?: number) => {
    const params = new URLSearchParams();
    params.set('forSale', String(filters.forSale));
    params.set('atStud', String(filters.atStud));
    const optional: Array<[string, string | number | undefined]> = [
      ['find', filters.find],
      ['horseId', filters.horseId],
      ['name', filters.name],
      ['breedId', filters.breedId],
      ['sex', filters.sex],
      ['color', filters.color],
      ['minAge', filters.minAge],
      ['maxAge', filters.maxAge],
      ['minPrice', filters.forSale ? filters.minPrice : undefined],
      ['maxPrice', filters.forSale ? filters.maxPrice : undefined],
      ['minStudFee', filters.atStud ? filters.minStudFee : undefined],
      ['maxStudFee', filters.atStud ? filters.maxStudFee : undefined],
      ['studMode', filters.atStud ? filters.studMode : undefined],
      ['sort', filters.sort],
      ['page', filters.page],
      ['limit', limit],
    ];
    for (const [key, value] of optional) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    return apiClient.get<MarketplaceSearchResult>(
      `/api/v1/marketplace/search?${params.toString()}`
    );
  },
  /** Every coat color in the game, alphabetical (Equoria-merxy). */
  coatColors: () => apiClient.get<string[]>('/api/v1/marketplace/colors'),
  listHorse: (data: { horseId: number; price: number }) =>
    apiClient.post<{ horseId: number; salePrice: number }>('/api/v1/marketplace/list', data),
  delistHorse: (horseId: number) => apiClient.delete<void>(`/api/v1/marketplace/list/${horseId}`),
  /** The request carries the price and color the buyer saw; the server refuses if the listing no longer says them (Equoria-b6zb2, Equoria-li9s4.5). */
  buyHorse: (horseId: number, price: number, color: string | null) =>
    apiClient.post<BuyHorseResult>(`/api/v1/marketplace/buy/${horseId}`, { price, color }),
  myListings: () => apiClient.get<MyListing[]>('/api/v1/marketplace/my-listings'),
  /** One page, newest first. Pass the previous page's `pageInfo.nextCursor` for older sales. */
  saleHistory: (cursor: string | null = null) =>
    apiClient.getEnvelope<SaleHistoryPage>(
      cursor
        ? `/api/v1/marketplace/history?cursor=${encodeURIComponent(cursor)}`
        : '/api/v1/marketplace/history'
    ),
  buyStoreHorse: (breedId: number, sex: 'Mare' | 'Stallion') =>
    apiClient.post<{ horse: HorseSummary; pricePaid: number; newBalance: number }>(
      '/api/v1/marketplace/store/buy',
      { breedId, sex }
    ),
};
