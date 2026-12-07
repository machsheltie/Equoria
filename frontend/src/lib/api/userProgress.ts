/**
 * User Progress API client (Equoria-jog8w, Equoria-aodym slice 2).
 *
 * Path registry:
 *   GET /api/v1/users/:userId/progress       → UserProgress
 *   GET /api/v1/users/:userId/activity         → ActivityFeedItem[]
 *   GET /api/v1/users/community/activity       → ActivityFeedItem[]
 * (GET /api/v1/users/:userId went with its route: q151, Equoria-s6cd0.)
 */

import { apiClient } from '../http/apiClient.js';
import type { ActivityFeedItem, UserProgress } from './types.js';

export const userProgressApi = {
  getProgress: (userId: string | number) =>
    apiClient.get<UserProgress>(`/api/v1/users/${userId}/progress`),
  getActivity: (userId: string | number) =>
    apiClient.get<ActivityFeedItem[]>(`/api/v1/users/${userId}/activity`),

  /** Get global community activity feed */
  getCommunityActivity: () => apiClient.get<ActivityFeedItem[]>('/api/v1/users/community/activity'),
};
