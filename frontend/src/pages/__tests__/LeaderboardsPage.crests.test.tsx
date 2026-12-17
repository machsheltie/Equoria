/**
 * Leaderboards page: the owner's small crest (Equoria-rxkkf, owner ruling Q-DESK-566 A).
 *
 * Real page, hooks, api client and query cache; MSW only at the HTTP boundary, with the
 * server's real response shapes for the crest catalog and GET /crest-badges/players.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { readyCatalog, storedCrest } from '@/components/crest/__tests__/crestFixture';
import LeaderboardsPage from '../LeaderboardsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const noCrestId = '33333333-3333-4333-8333-333333333333';

const row = (rank: number, ownerId: string, ownerName: string, horseName: string) => ({
  rank,
  horseId: 500 + rank,
  horseName,
  ownerId,
  ownerName,
  primaryStat: 90 - rank,
  secondaryStats: { wins: 5, totalCompetitions: 9, winRate: 55 },
  isCurrentUser: ownerId === userId,
});

const entries = [
  row(1, userId, 'Tester', 'Moonflower'),
  row(2, otherId, 'june', 'Silver Bough'),
  row(3, noCrestId, 'rowan', 'Evening Star'),
];

function serve(catalogReady: boolean) {
  const asked: string[] = [];
  server.use(
    http.get(`${base}/api/v1/leaderboards/user-summary/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: { userId, userName: 'Tester', rankings: [], bestRankings: [] },
      })
    ),
    http.get(`${base}/api/v1/leaderboards/boards/horseWins`, () =>
      HttpResponse.json({
        success: true,
        data: { entries, currentPage: 1, totalPages: 1, totalEntries: entries.length },
      })
    ),
    http.get(`${base}/api/v1/crest/catalog`, () =>
      HttpResponse.json({
        success: true,
        message: 'Crest catalog',
        data: catalogReady ? readyCatalog : { assetRevision: 'test', ready: false },
      })
    ),
    http.get(`${base}/api/v1/crest-badges/players`, ({ request }) => {
      const url = new URL(request.url);
      asked.push(url.searchParams.get('userIds') ?? '');
      return HttpResponse.json({
        success: true,
        message: 'Crests retrieved',
        data: { crests: { [userId]: storedCrest, [otherId]: storedCrest, [noCrestId]: null } },
      });
    })
  );
  return asked;
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: userId, username: 'Tester' }}>
        <MemoryRouter initialEntries={['/leaderboards?category=horse-wins']}>
          <LeaderboardsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('Leaderboards page: small crests (Equoria-rxkkf)', () => {
  it('asks once for the page owners and shows a crest beside each who has one', async () => {
    const asked = serve(true);
    renderPage();

    const table = await screen.findByRole('region', { name: /leaderboard table/i });
    const rows = await within(table).findAllByTestId('leaderboard-entry');
    await waitFor(() => expect(within(rows[0]).getByTestId('crest-badge')).toBeInTheDocument());
    expect(within(rows[1]).getByTestId('crest-badge')).toBeInTheDocument();
    expect(within(rows[2]).queryByTestId('crest-badge')).toBeNull();
    expect(within(rows[1]).getByText('june')).toBeInTheDocument();
    expect(asked).toEqual([[userId, otherId, noCrestId].sort().join(',')]);
  });

  it('asks for no crests and shows none while the crests are not open', async () => {
    const asked = serve(false);
    renderPage();

    const table = await screen.findByRole('region', { name: /leaderboard table/i });
    await within(table).findAllByTestId('leaderboard-entry');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toEqual([]);
    expect(screen.queryByTestId('crest-badge')).toBeNull();
  });
});
