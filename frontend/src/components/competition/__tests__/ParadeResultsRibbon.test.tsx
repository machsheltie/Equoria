/**
 * Parade results show the ribbon by place (Equoria-6y89o; P-18, Q-DESK-487:
 * Blue, Red, Yellow, then White for every other finisher). Results show only
 * the final score, place, ribbon, Horse Points and rewards (P-20, B-7).
 *
 * ResultsRankings (the show's results list) is rendered with the rows the
 * results modal hands it; ShowResultsTab (the horse's show ledger) reads the
 * real route through React Query with MSW at the network boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import ResultsRankings from '../results/ResultsRankings';
import ShowResultsTab from '@/pages/horse-detail/ShowResultsTab';
import type { ParticipantResult } from '@/lib/api/competitionResults';

function participant(overrides: Partial<ParticipantResult>): ParticipantResult {
  return {
    rank: 1,
    horseId: 1,
    horseName: 'Starlight',
    ownerName: 'Mara',
    finalScore: 85,
    prizeWon: null,
    isCurrentUser: false,
    horsePointsAwarded: 20,
    statGain: null,
    conformationAward: null,
    ...overrides,
  };
}

describe('Parade ribbon in the show results list', () => {
  it('names each Parade finisher’s ribbon beside the place', () => {
    render(
      <ResultsRankings
        isLoading={false}
        error={null}
        rows={[
          participant({
            rank: 1,
            horseId: 1,
            horseName: 'Starlight',
            paradeAward: { ribbon: 'Blue' },
          }),
          participant({
            rank: 2,
            horseId: 2,
            horseName: 'Comet',
            finalScore: 80,
            paradeAward: { ribbon: 'Red' },
          }),
          participant({
            rank: 5,
            horseId: 3,
            horseName: 'Willow',
            finalScore: 60,
            paradeAward: { ribbon: 'White' },
          }),
        ]}
        sortField="rank"
        sortDirection="asc"
        onSort={() => {}}
      />
    );

    const ribbons = screen.getAllByTestId('parade-ribbon').map((r) => r.textContent);
    expect(ribbons).toEqual(['Blue ribbon', 'Red ribbon', 'White ribbon']);
    const starlightRow = screen.getByText('Starlight').closest('tr') as HTMLElement;
    expect(within(starlightRow).getByTestId('parade-ribbon')).toHaveTextContent('Blue ribbon');
  });

  it('shows no ribbon on a show that is not a Parade', () => {
    render(
      <ResultsRankings
        isLoading={false}
        error={null}
        rows={[participant({ paradeAward: null }), participant({ horseId: 2, rank: 2 })]}
        sortField="rank"
        sortDirection="asc"
        onSort={() => {}}
      />
    );
    expect(screen.queryByTestId('parade-ribbon')).not.toBeInTheDocument();
  });
});

describe("Parade ribbon on the horse's show ledger", () => {
  const horseId = 42;

  function row(overrides: Record<string, unknown>) {
    return {
      showId: 1,
      showName: 'Lantern Night Parade',
      competitionType: { showType: 'parade', discipline: 'Parade' },
      status: 'completed',
      date: '2026-12-20T17:00:00.000Z',
      placement: null,
      horsePointsAwarded: null,
      winnings: null,
      statGain: null,
      conformationAward: null,
      ...overrides,
    };
  }

  it('shows the ribbon beside the prize, and alone when the Parade paid no coins', async () => {
    server.use(
      http.get('*/api/v1/competition/results/horse/:horseId', () =>
        HttpResponse.json({
          success: true,
          data: [
            row({
              showId: 3,
              showName: 'Lantern Night Parade',
              placement: 1,
              horsePointsAwarded: 20,
              winnings: 500,
              paradeAward: { ribbon: 'Blue' },
            }),
            row({
              showId: 2,
              showName: 'Hollyridge Club Parade',
              placement: 4,
              horsePointsAwarded: 2,
              winnings: null,
              paradeAward: { ribbon: 'White' },
            }),
          ],
          pagination: {
            currentPage: 1,
            pageSize: 50,
            totalRecords: 2,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        })
      )
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ShowResultsTab horseId={horseId} />
      </QueryClientProvider>
    );

    const winner = (await screen.findByText('Lantern Night Parade')).closest('li') as HTMLElement;
    const winnerRibbon = winner.querySelector('.show-ledger__ribbon');
    expect(winnerRibbon).toHaveTextContent('Blue ribbon');
    expect(winner).toHaveTextContent(/500/);

    const fourth = screen.getByText('Hollyridge Club Parade').closest('li') as HTMLElement;
    expect(fourth.querySelector('.show-ledger__ribbon')).toHaveTextContent('White ribbon');
  });
});
