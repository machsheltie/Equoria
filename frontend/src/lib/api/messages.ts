/**
 * Direct Messages API client (Equoria-rfsml, Epic 19B-2).
 *
 *   GET   /api/v1/messages/inbox         → InboxResponse
 *   GET   /api/v1/messages/sent          → InboxResponse
 *   GET   /api/v1/messages/unread-count  → { count: number }
 *   GET   /api/v1/messages/conversations-count → { count: number }
 *   GET   /api/v1/messages/:id           → { message: DirectMessage }
 *   POST  /api/v1/messages               → { message: DirectMessage }
 *   PATCH /api/v1/messages/:id/read      → { success: boolean }
 *   POST  /api/v1/messages/:id/report    → { messageId, reportedByMe: true } (Equoria-10fyr)
 */

import { apiClient } from '../http/apiClient.js';
import type { ForumReportReason } from './forum.js';

export interface DirectMessageUser {
  id: string;
  username: string;
  /** Equoria-10fyr: on a single message, this player is a steward (never muted or blocked). */
  isSteward?: boolean;
}

export interface DirectMessage {
  id: number;
  senderId: string;
  sender: DirectMessageUser;
  recipientId: string;
  recipient: DirectMessageUser;
  subject: string;
  /** Whole on a single message; in a box only the start of a long one (Equoria-55eo6). */
  content: string;
  tag?: string;
  isRead: boolean;
  createdAt: string;
  /** Equoria-10fyr: on a single received message, the viewer has an open report on it. */
  reportedByMe?: boolean;
}

export interface InboxResponse {
  messages: DirectMessage[];
}

/** One server page of a message box. `pageInfo.nextCursor` continues the list (Equoria-19gtz). */
export interface InboxPage extends InboxResponse {
  pageInfo?: { nextCursor: string | null; hasMore: boolean };
}

export interface SendMessageRequest {
  recipientId: string;
  subject: string;
  content: string;
  tag?: string;
}

function withCursor(path: string, cursor: string | null): string {
  return cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
}

export const messagesApi = {
  /** One page, newest first. Pass the previous page's `pageInfo.nextCursor` for older messages. */
  getInbox: (cursor: string | null = null) =>
    apiClient.get<InboxPage>(withCursor('/api/v1/messages/inbox', cursor)),
  getSent: (cursor: string | null = null) =>
    apiClient.get<InboxPage>(withCursor('/api/v1/messages/sent', cursor)),
  getUnreadCount: () => apiClient.get<{ count: number }>('/api/v1/messages/unread-count'),
  /** Distinct correspondents (either direction, deduplicated) — Equoria-r4cyk. */
  getConversationsCount: () =>
    apiClient.get<{ count: number }>('/api/v1/messages/conversations-count'),
  getMessage: (id: number) => apiClient.get<{ message: DirectMessage }>(`/api/v1/messages/${id}`),
  sendMessage: (req: SendMessageRequest) =>
    apiClient.post<{ message: DirectMessage }>('/api/v1/messages', req),
  markRead: (id: number) =>
    apiClient.patch<{ success: boolean }>(`/api/v1/messages/${id}/read`, {}),
  /** Equoria-10fyr: the q382 reasons and steward queue, for a message the player received. */
  reportMessage: (id: number, reason: ForumReportReason, note?: string) =>
    apiClient.post<{ messageId: number; reportedByMe: true }>(
      `/api/v1/messages/${id}/report`,
      note === undefined ? { reason } : { reason, note }
    ),
};
