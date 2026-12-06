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
  id: string;
  username: string;
  stableName: string | null;
  bio: string | null;
  level: number;
  joinedAt: string;
  horseCount: number;
  horses: PublicPlayerHorse[];
}

export const usersApi = {
  search: (username: string) =>
    apiClient.get<{ users: { id: string; username: string }[] }>(
      `/api/v1/users/search?username=${encodeURIComponent(username)}`
    ),
  getPublicProfile: (username: string) =>
    apiClient.get<{ player: PublicPlayerProfile }>(
      `/api/v1/users/public/${encodeURIComponent(username)}`
    ),
};
