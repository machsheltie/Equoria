/**
 * A club with no president on the Clubs page (Equoria-nsgsk, owner ruling chat-1224-club-founding,
 * 2026-12-24). The Owner creates every new club and it has no president until its first monthly
 * vote is won: the club lists and My Club say so instead of failing on the missing name.
 *
 * The real page and hooks; MSW stubs the HTTP boundary.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import ClubsPage from '../ClubsPage';

const CLUBS = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api/v1/clubs`;
const noPresident = 'No president yet. A vote opens on the 1st of each month.';

const newClub = {
  id: 201,
  name: 'Night Riders',
  type: 'discipline',
  category: 'Dressage',
  description: 'We ride at night.',
  leader: null,
  memberCount: 1,
  createdAt: '2026-12-24T17:00:00Z',
};
const ledClub = {
  ...newClub,
  id: 202,
  name: 'Silver Bit',
  leader: { id: 'user-9', username: 'clublead' },
};

function renderPage() {
  server.use(
    http.get(CLUBS, ({ request }) =>
      HttpResponse.json({
        clubs: new URL(request.url).searchParams.get('type') === 'breed' ? [] : [newClub, ledClub],
      })
    ),
    http.get(`${CLUBS}/mine`, () =>
      HttpResponse.json({
        memberships: [newClub, ledClub].map((club, i) => ({
          id: i + 1,
          club,
          role: 'member',
          joinedAt: '2026-12-24T18:00:00Z',
        })),
      })
    ),
    http.get(`${CLUBS}/:id/elections`, () => HttpResponse.json({ elections: [] })),
    http.get(`${CLUBS}/:id/vote-results`, () => HttpResponse.json({ results: [] }))
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ id: '3', username: 'ClubTester' }}>
        <MemoryRouter initialEntries={['/clubs']}>
          <ClubsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe('a club with no president', () => {
  it('says so on its card, beside a club that has one', async () => {
    renderPage();

    expect(within(await screen.findByTestId('club-card-201')).getByText(noPresident)).toBeVisible();
    const led = within(screen.getByTestId('club-card-202'));
    expect(led.getByText('clublead')).toBeVisible();
    expect(led.queryByText(noPresident)).toBeNull();
  });

  it('says so in My Club, and offers its members nothing only a president may do', async () => {
    const user = renderPage();
    await user.click(await screen.findByTestId('tab-my-club'));

    const mine = await screen.findByTestId('my-club-201');
    expect(within(mine).getByText(noPresident)).toBeVisible();
    expect(within(mine).queryByRole('button')).toBeNull();
    expect(within(screen.getByTestId('my-club-202')).queryByText(noPresident)).toBeNull();

    expect(await screen.findByTestId('leaderboard-row-201')).toHaveTextContent(
      'No president yet · 1 member'
    );
    expect(screen.getByTestId('leaderboard-row-202')).toHaveTextContent('clublead · 1 member');
  });
});
