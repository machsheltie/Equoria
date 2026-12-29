/**
 * The player's shortlist of horses (Equoria-aqxv4.3).
 *
 *   GET    /api/v1/marketplace/shortlist?page=N    → newest star first, 30 a page
 *   PUT    /api/v1/marketplace/shortlist/:horseId  → star a horse
 *   DELETE /api/v1/marketplace/shortlist/:horseId  → remove the star
 */
import { apiClient } from '../http/apiClient.js';
import type { MarketplaceSearchResult } from './horseMarketplace.js';

interface StarAnswer {
  horseId: number;
  isShortlisted: boolean;
}

const pathOf = (horseId: number) => `/api/v1/marketplace/shortlist/${horseId}`;

export const horseShortlistApi = {
  list: (page: number) =>
    apiClient.get<MarketplaceSearchResult>(`/api/v1/marketplace/shortlist?page=${page}`),
  star: (horseId: number, options?: RequestInit) =>
    apiClient.put<StarAnswer>(pathOf(horseId), undefined, options),
  unstar: (horseId: number, options?: RequestInit) =>
    apiClient.delete<StarAnswer>(pathOf(horseId), options),
};
