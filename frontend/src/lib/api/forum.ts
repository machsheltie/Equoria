/**
 * Forum API client (Equoria-rfsml) — message board threads and posts.
 */

import { apiClient } from '../http/apiClient.js';

export type ForumSection = 'general' | 'art' | 'sales' | 'services' | 'clubs' | 'venting';

/**
 * Canonical board sections — mirrors the backend's VALID_SECTIONS
 * (backend/modules/community/routes/forumRoutes.mjs). Single source for
 * "how many sections exist" so no surface hardcodes a magic count
 * (Equoria-r4cyk).
 */
export const forumSections: readonly ForumSection[] = [
  'general',
  'art',
  'sales',
  'services',
  'clubs',
  'venting',
] as const;

/**
 * Owner ruling q376 (Equoria-puj1e.3): a held post or thread is shown only to its
 * author until a moderator accepts it.
 */
export type ForumStatus = 'published' | 'held';

export interface ForumAuthor {
  id: string;
  username: string;
  /** Equoria-10fyr: on a thread's posts, the writer is a steward (never muted or blocked). */
  isSteward?: boolean;
}

export interface ForumThread {
  id: number;
  section: ForumSection;
  title: string;
  author: ForumAuthor;
  tags: string[];
  isPinned: boolean;
  status?: ForumStatus;
  viewCount: number;
  replyCount: number;
  lastActivityAt: string;
  createdAt: string;
}

export interface ForumPost {
  id: number;
  threadId: number;
  author: ForumAuthor;
  content: string;
  createdAt: string;
  status?: ForumStatus;
  /** q382: the viewer has an open report on this post. */
  reportedByMe?: boolean;
}

/**
 * Owner ruling q382 (Equoria-puj1e.3): why a player reports a post. Other needs a
 * note. Stored values; players see the labels in components/forum/forumModeration.ts.
 */
export type ForumReportReason =
  | 'rudeOrBullying'
  | 'spamOrSelling'
  | 'personalInformation'
  | 'other';

export const forumReportReasons: readonly ForumReportReason[] = [
  'rudeOrBullying',
  'spamOrSelling',
  'personalInformation',
  'other',
] as const;

export interface ThreadsResponse {
  threads: ForumThread[];
  total: number;
  page: number;
}

/**
 * The horse on a Horse Sales thread, worked out by the server at every read
 * (Equoria-m2jpv.1, salesHorse.mjs). Sold, and a horse with no owner, carry no name.
 */
export type SalesHorseCard =
  | {
      state: 'listed';
      horseId: number;
      name: string;
      breed: string;
      age: number;
      sex: string;
      color: string | null;
      imageUrl: string | null;
      sale: { price: number } | null;
      stud: { mode: 'public' | 'private'; fee: number } | null;
    }
  | { state: 'sold' }
  | { state: 'retired'; name: string }
  | { state: 'withdrawn'; name?: string };

/** Where a thread opens: at one post, at the newest replies, or (neither) at its first post. */
export interface ThreadView {
  post?: number;
  at?: 'newest';
}

/** One page of a thread: where it opens, or the posts after or before those already read. */
export interface ThreadPageStart extends ThreadView {
  cursor?: string;
  before?: string;
}

export interface ThreadPageInfo {
  nextCursor: string | null;
  hasMore: boolean;
  previousCursor: string | null;
  hasPrevious: boolean;
}

export interface ThreadDetailResponse {
  /** Absent when the thread is hidden from the viewer (`threadHidden`). */
  thread?: ForumThread;
  /** One page of them, oldest first (Equoria-1g867). */
  posts?: ForumPost[];
  pageInfo?: ThreadPageInfo;
  /** All the posts of the thread this viewer is shown, on every page. */
  postCount?: number;
  /** Equoria-10fyr: published posts here by players the viewer blocked or muted. */
  hiddenPostCount?: number;
  /**
   * Equoria-sj8f3 (Q-DESK-495 B): the viewer muted or blocked this thread's writer, so
   * the server sends nothing else about it.
   */
  threadHidden?: boolean;
  /** The horse this thread shows; null when it has none. */
  horseCard?: SalesHorseCard | null;
}

export interface CreateThreadRequest {
  section: ForumSection;
  title: string;
  content: string;
  tags?: string[];
  /** One of the writer's own horses for sale or at stud; Horse Sales only. */
  horseId?: number;
}

export const forumApi = {
  getThreads: (section?: ForumSection, page = 1) => {
    const params = new URLSearchParams({ page: String(page) });
    if (section) params.set('section', section);
    return apiClient.get<ThreadsResponse>(`/api/v1/forum/threads?${params.toString()}`);
  },

  getThread: (id: number, start: ThreadPageStart = {}) => {
    const query = new URLSearchParams(
      Object.entries(start).map(([name, value]) => [name, String(value)])
    ).toString();
    return apiClient.get<ThreadDetailResponse>(
      `/api/v1/forum/threads/${id}${query && `?${query}`}`
    );
  },

  createThread: (req: CreateThreadRequest) =>
    apiClient.post<{ thread: ForumThread; firstPost: ForumPost }>('/api/v1/forum/threads', req),

  createPost: (threadId: number, content: string) =>
    apiClient.post<{ post: ForumPost }>(`/api/v1/forum/threads/${threadId}/posts`, { content }),

  reportPost: (postId: number, reason: ForumReportReason, note?: string) =>
    apiClient.post<{ postId: number; reportedByMe: true }>(
      `/api/v1/forum/posts/${postId}/report`,
      note === undefined ? { reason } : { reason, note }
    ),

  incrementView: (threadId: number) =>
    apiClient.post<Record<string, never>>(`/api/v1/forum/threads/${threadId}/view`, {}),
};
