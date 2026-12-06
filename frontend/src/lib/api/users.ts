/**
 * Users API client (Equoria-rfsml, Equoria-h3b6u) — player search & public profiles.
 *
 *   GET /api/v1/users/search?username=...    → { users: { id, username }[] }
 *   GET /api/v1/users/public/:username       → { player: PublicPlayerProfile }
 */

import { apiClient } from '../http/apiClient.js';

export interface PublicPlayerHorse {
  id: number;
  name: string;
  breed: string;
  age: number | null;
  sex: string;
  color: string | null;
  imageUrl: string | null;
}

export interface PublicPlayerProfile {
  username: string;
  stableName: string | null;
  bio: string | null;
  level: number;
  joinedAt: string;
  horseCount: number;
  horses: PublicPlayerHorse[];
}

export interface UserSearchPagination {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface UserSearchResult {
  users: { id: string; username: string }[];
  pagination?: UserSearchPagination;
}

export const usersApi = {
  search: (username: string, page?: number) => {
    const params = new URLSearchParams({ username });
    if (page && page > 1) params.set('page', String(page));
    return apiClient.get<UserSearchResult>(`/api/v1/users/search?${params.toString()}`);
  },
  getPublicProfile: (username: string) =>
    apiClient.get<{ player: PublicPlayerProfile }>(
      `/api/v1/users/public/${encodeURIComponent(username)}`
    ),
};
