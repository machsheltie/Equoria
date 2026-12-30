/**
 * The Community feed and the Profile's Recent Activity read the sentence the server sends
 * (Equoria-mko1d). Both pages showed "Completed … activity" for every real row, because
 * the sentence was never read.
 *
 * Real pages, real hooks and apiClient; only the HTTP boundary is MSW. The rows have the
 * shape and wording the two activity endpoints send (their own test:
 * backend/modules/competition/__tests__/activitySentences.integration.test.mjs).
 */

import type { ReactElement } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CommunityPage from '../CommunityPage';
import ProfilePage from '../ProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-7';
const at = (day: number) => `2026-12-${day}T12:00:00.000Z`;

const reply = (path: string, data: unknown) =>
  http.get(`${base}${path}`, () => HttpResponse.json({ success: true, data }));

async function rowTexts(path: string, page: ReactElement, count: number) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Rider' }}>
        <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const rows = await screen.findAllByTestId('activity-feed-item');
  expect(rows).toHaveLength(count);
  return rows.map((row) => row.querySelector('p')?.textContent);
}

describe('activity rows show what happened (Equoria-mko1d)', () => {
  it('Community: a show win, a new thread and a new club', async () => {
    server.use(
      reply('/api/v1/forum/threads', { threads: [], total: 0, page: 1 }),
      reply('/api/v1/clubs', { clubs: [] }),
      reply('/api/v1/messages/unread-count', { count: 0 }),
      reply('/api/v1/messages/conversations-count', { count: 0 }),
      reply('/api/v1/clubs/elections/open-count', { count: 0 }),
      reply('/api/v1/hall-of-fame', { rounds: [], inductees: [] }),
      reply('/api/v1/users/community/activity', [
        {
          id: 'win-1',
          type: 'competitionWin',
          description: "Rider's horse Comet won the Spring Classic!",
          timestamp: at(28),
          metadata: { horseId: 1, score: 88 },
        },
        {
          id: 'thread-2',
          type: 'forumPost',
          description: 'Rider started a new thread: "Hello"',
          timestamp: at(27),
          metadata: { threadId: 2, section: 'general' },
        },
        {
          id: 'club-3',
          type: 'clubCreated',
          description: 'New club formed: Meadow Riders',
          timestamp: at(26),
          metadata: { clubId: 3, type: 'discipline' },
        },
      ])
    );

    expect(await rowTexts('/community', <CommunityPage />, 3)).toEqual([
      "Rider's horse Comet won the Spring Classic!",
      'Rider started a new thread: "Hello"',
      'New club formed: Meadow Riders',
    ]);
  });

  it("Profile: the player's own placing and training", async () => {
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: userId,
              username: 'Rider',
              email: 'rider@example.com',
              firstName: 'Ada',
              lastName: 'Vane',
              role: 'user',
              money: 1000,
              level: 1,
              xp: 25,
            },
          },
        })
      ),
      reply(`/api/v1/users/${userId}/activity`, [
        {
          id: 2,
          userId,
          type: 'xpGain',
          description: '1st place with horse Comet in Dressage at Spring Classic',
          timestamp: at(28),
          metadata: { amount: 20 },
        },
        {
          id: 1,
          userId,
          type: 'xpGain',
          description: 'Trained horse Comet in Dressage',
          timestamp: at(27),
          metadata: { amount: 5 },
        },
      ])
    );

    expect(await rowTexts('/profile', <ProfilePage />, 2)).toEqual([
      '1st place with horse Comet in Dressage at Spring Classic',
      'Trained horse Comet in Dressage',
    ]);
  });
});
