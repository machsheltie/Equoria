/**
 * My Results writes the win rate as Prize History and Profile do (Equoria-0y450).
 * Real page and hooks; only the network is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionResultsPage from '../CompetitionResultsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

describe('CompetitionResultsPage win rate (Equoria-0y450)', () => {
  it.each([
    [50, '50%'],
    [35.7, '35.7%'],
  ])('writes a win rate of %s as %s', async (winRate, shown) => {
    server.use(
      http.get(`${base}/api/v1/users/123/competition-stats`, () =>
        HttpResponse.json({
          totalCompetitions: 14,
          totalWins: 7,
          totalTop3: 9,
          winRate,
          totalPrizeMoney: 100,
          totalXpGained: 0,
          bestPlacement: 1,
          mostSuccessfulDiscipline: 'Dressage',
          recentCompetitions: [],
        })
      )
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ id: '123', username: 'TestUser' }}>
          <MemoryRouter initialEntries={['/competitions/results']}>
            <CompetitionResultsPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    const card = await screen.findByTestId('stat-win-rate');
    expect(within(card).getByText(shown)).toBeInTheDocument();
  });
});
