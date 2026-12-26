/**
 * The friends server for the page tests (Equoria-korit.2): answers over MSW as
 * backend/modules/community/controllers/friendController.mjs does, and keeps its lists, so a
 * page that reads them again sees what the last action did.
 */

import { http, HttpResponse } from 'msw';
import type { FriendLists } from '@/lib/api/friends';

export const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
export const friendsUrl = `${base}/api/v1/friends`;

export const askedDay = '2026-12-03T17:00:00.000Z';
export const today = '2026-12-26T17:00:00.000Z';

const without = (lists: FriendLists, username: string): FriendLists => ({
  friends: lists.friends.filter((entry) => entry.username !== username),
  received: lists.received.filter((entry) => entry.username !== username),
  sent: lists.sent.filter((entry) => entry.username !== username),
});

export function friendsServer(start: Partial<FriendLists> = {}) {
  let lists: FriendLists = { friends: [], received: [], sent: [], ...start };
  /** Every change asked for, as "accept Moonrider". */
  const asked: string[] = [];

  const change = (action: string) =>
    http.post(`${friendsUrl}/:username/${action}`, ({ params }) => {
      const username = String(params.username);
      asked.push(`${action} ${username}`);
      const theyAsked = lists.received.some((entry) => entry.username === username);
      lists = without(lists, username);
      if (action === 'accept' || (action === 'ask' && theyAsked)) {
        lists.friends = [...lists.friends, { username, since: today }].sort((one, other) =>
          one.username.localeCompare(other.username, 'en')
        );
        return HttpResponse.json({ success: true, data: { username, since: today } });
      }
      if (action === 'ask') {
        lists.sent = [{ username, askedAt: today }, ...lists.sent];
        return HttpResponse.json({ success: true, data: { username, askedAt: today } });
      }
      return HttpResponse.json({ success: true, data: { username } });
    });

  return {
    asked,
    handlers: [
      http.get(friendsUrl, () => HttpResponse.json({ success: true, data: lists })),
      ...['ask', 'accept', 'decline', 'withdraw'].map(change),
      http.delete(`${friendsUrl}/:username`, ({ params }) => {
        asked.push(`remove ${String(params.username)}`);
        lists = without(lists, String(params.username));
        return HttpResponse.json({ success: true, data: { username: params.username } });
      }),
    ],
  };
}

export const refusal = (status: number, code: string, more: Record<string, unknown> = {}) =>
  HttpResponse.json(
    { success: false, code, message: 'The server’s own words', ...more },
    { status }
  );
