/**
 * PrizeHistoryPage Component Tests
 *
 * Story 5-3: Competition History Display - Task 6: Prize History Page
 *
 * Boundary-level tests (Equoria-fefh2.12): the page renders against the REAL
 * `usePrizeHistory` hook (real React Query + real `fetchPrizeHistory` over
 * `apiClient`) with the network boundary stubbed by MSW (`server.use(...)`) —
 * NOT a `vi.mock('@/hooks/api/usePrizeHistory')`. Auth state comes from the
 * REAL `AuthContext` via `MockAuthProvider` (a real provider, not a module
 * mock), and the page renders the REAL `PrizeTransactionHistory` /
 * `PrizeTransactionRow` children rather than a stubbed double. This exercises
 * the real query-key construction, the `enabled` gating on userId, the
 * `{ success, data }` envelope unwrap performed by the api-client transport,
 * the URL→filter→re-query loop, and the loading/error transitions end-to-end.
 *
 * Tests cover:
 * - Component rendering (header, breadcrumbs, stat cards)
 * - Summary statistics display (total prize money, competitions, win rate)
 * - Navigation and routing (breadcrumb links, URL params)
 * - Filter integration with URL params (real Select drives the boundary query)
 * - PrizeTransactionHistory integration (real component, real rows)
 * - Loading and error states
 * - Edge cases (empty data, API errors)
 * - Accessibility compliance
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { MemoryRouter, Routes, Route, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import PrizeHistoryPage from '../PrizeHistoryPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// The MockAuthProvider injects this user; userId '123' drives the
// /users/123/prize-history boundary request the page issues.
const userId = '123';
const prizeHistoryPath = `${base}/api/v1/users/${userId}/prize-history`;

/**
 * Canonical prize-history rows — the REAL backend wire shape (Equoria-i3l23).
 * The route serializes raw `CompetitionResult` rows, so each row uses
 * `competitionResultId` (not transactionId/competitionId), an integer
 * `placement` (Equoria-f46tb), `runDate` (not date), and has NO xpGained/claimed/
 * claimedAt columns. The api-client unwraps the outer `{ success, data }`
 * envelope to the inner OBJECT `{ prizeHistory, pagination }`, and
 * `fetchPrizeHistory` maps `.prizeHistory` rows into the UI `PrizeTransaction`
 * shape (see frontend/src/lib/api/prizes.ts).
 *
 * Totals after mapping: prize 7000, xp 0 (no XP in the data model), 4 comps,
 * placements 1/2/3/1 → 2 firsts → 50% win rate.
 */
const mockRows = [
  {
    competitionResultId: 1,
    competitionName: 'Spring Dressage Championship',
    horseId: 1,
    horseName: 'Thunder',
    discipline: 'dressage',
    placement: 1,
    prizeMoney: 2500,
    runDate: '2026-03-15T10:00:00Z',
  },
  {
    competitionResultId: 2,
    competitionName: 'Winter Jumping Series',
    horseId: 2,
    horseName: 'Storm',
    discipline: 'jumping',
    placement: 2,
    prizeMoney: 1500,
    runDate: '2026-02-10T14:00:00Z',
  },
  {
    competitionResultId: 3,
    competitionName: 'Regional Eventing Finals',
    horseId: 1,
    horseName: 'Thunder',
    discipline: 'eventing',
    placement: 3,
    prizeMoney: 1000,
    runDate: '2026-01-25T09:00:00Z',
  },
  {
    competitionResultId: 4,
    competitionName: 'Holiday Dressage Cup',
    horseId: 1,
    horseName: 'Thunder',
    discipline: 'dressage',
    placement: 1,
    prizeMoney: 2000,
    runDate: '2025-12-20T10:00:00Z',
  },
];

/**
 * What the route sends beside the rows since Equoria-qwq3t: the whole career's
 * figures and the drop-down lists, both unaffected by the filters. `career` is
 * every result of the player, not only the page being answered.
 */
function careerFields(career = mockRows) {
  const totalWins = career.filter((row) => row.placement === 1).length;
  return {
    summary: {
      totalCompetitions: career.length,
      totalWins,
      winRate: career.length > 0 ? Math.round((totalWins / career.length) * 10000) / 100 : 0,
      totalPrizeMoney: career.reduce((sum, row) => sum + row.prizeMoney, 0),
    },
    filterOptions: {
      horses: [...new Map(career.map((row) => [row.horseId, row.horseName]))].map(([id, name]) => ({
        id,
        name,
      })),
      disciplines: [...new Set(career.map((row) => row.discipline))].sort(),
    },
  };
}

/**
 * Stub the prize-history boundary with the REAL backend envelope:
 * `{ success, data: { prizeHistory, pagination } }`. The api-client unwraps
 * `.data` to the object, and `fetchPrizeHistory` maps `.prizeHistory`. Honors
 * the same dateRange/horseId/discipline filtering the real route applies, so
 * the URL→filter→re-query loop is exercised against real query params.
 */
/**
 * Build the real backend prize-history envelope from a set of rows. Used by the
 * inline `server.use` overrides so every stub emits the same real wire shape
 * (`{ success, data: { prizeHistory, pagination } }`) the route really returns.
 */
function prizeHistoryEnvelope(rows = mockRows) {
  return {
    success: true,
    data: {
      prizeHistory: rows,
      pagination: { total: rows.length, limit: 20, offset: 0, hasMore: false },
      ...careerFields(rows),
    },
  };
}

function stubPrizeHistory(rows = mockRows) {
  server.use(
    http.get(prizeHistoryPath, ({ request }) => {
      const url = new URL(request.url);
      const dateRange = url.searchParams.get('dateRange');
      const horseId = url.searchParams.get('horseId');
      const discipline = url.searchParams.get('discipline');

      let filtered = [...rows];
      if (horseId) {
        filtered = filtered.filter((t) => t.horseId === Number(horseId));
      }
      if (discipline) {
        filtered = filtered.filter((t) => t.discipline === discipline);
      }
      if (dateRange && dateRange !== 'all') {
        const now = new Date('2026-03-20');
        const days = dateRange === '7days' ? 7 : dateRange === '30days' ? 30 : 90;
        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        filtered = filtered.filter((t) => new Date(t.runDate) >= cutoff);
      }

      return HttpResponse.json({
        success: true,
        data: {
          prizeHistory: filtered,
          pagination: { total: filtered.length, limit: 20, offset: 0, hasMore: false },
          ...careerFields(rows),
        },
      });
    })
  );
}

describe('PrizeHistoryPage', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    stubPrizeHistory();
  });

  const renderPage = (route = '/prizes') =>
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: userId, username: 'TestUser' }}>
          <MemoryRouter initialEntries={[route]}>
            <Routes>
              <Route path="/prizes" element={<PrizeHistoryPage />} />
              <Route path="/profile/prizes" element={<PrizeHistoryPage />} />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  // =========================================
  // 1. Rendering Tests (6 tests)
  // =========================================
  describe('Rendering Tests', () => {
    it('renders page title correctly', () => {
      renderPage();

      expect(screen.getByRole('heading', { name: /prize history/i, level: 1 })).toBeInTheDocument();
    });

    it('displays breadcrumb navigation', () => {
      renderPage();

      const nav = screen.getByRole('navigation', { name: /breadcrumb/i });
      expect(nav).toBeInTheDocument();
      expect(within(nav).getByText(/home/i)).toBeInTheDocument();
      expect(within(nav).getByText(/profile/i)).toBeInTheDocument();
      expect(within(nav).getByText(/prize history/i)).toBeInTheDocument();
    });

    it('shows 3 summary stat cards', async () => {
      renderPage();

      // Stats render once the boundary resolves (loading shows skeletons first).
      // (Equoria-o3try) The Total XP card was removed — CompetitionResult has no
      // XP column, so an XP number would be a fabricated value (Constitution §2).
      expect(await screen.findByTestId('stat-total-prize-money')).toBeInTheDocument();
      expect(screen.getByTestId('stat-total-competitions')).toBeInTheDocument();
      expect(screen.getByTestId('stat-win-rate')).toBeInTheDocument();
      expect(screen.queryByTestId('stat-total-xp')).not.toBeInTheDocument();
    });

    it('renders PrizeTransactionHistory component', async () => {
      renderPage();

      expect(await screen.findByTestId('prize-transaction-history')).toBeInTheDocument();
    });

    it('loading state shows skeleton cards', async () => {
      // Delay the boundary so the loading state is observable.
      server.use(
        http.get(prizeHistoryPath, async () => {
          await delay(100);
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      renderPage();

      const skeletons = await screen.findAllByTestId('stat-card-skeleton');
      expect(skeletons.length).toBe(3);
    });

    it('error state shows a user-safe message, not the raw server error', async () => {
      // The boundary 500 carries a server-supplied `message`. The api-client
      // surfaces it as `error.message` (apiClient.ts:204), so rendering it
      // verbatim would leak raw server text — forbidden by
      // FRONTEND_ASYNC_STATE_DOCTRINE §3 and the ErrorState JSDoc. Only
      // caller-provided, user-safe copy may reach the UI. (Equoria-x6l44)
      server.use(
        http.get(prizeHistoryPath, () =>
          HttpResponse.json(
            { status: 'error', message: 'Failed to load prize history' },
            { status: 500 }
          )
        )
      );

      renderPage();

      expect(await screen.findByTestId('stats-error')).toBeInTheDocument();
      // User-safe canned copy is shown …
      expect(screen.getByText(/couldn't load your prize history/i)).toBeInTheDocument();
      // … and the raw server message is NOT leaked to the UI.
      expect(screen.queryByText(/failed to load prize history/i)).not.toBeInTheDocument();
    });
  });

  // =========================================
  // 2. Summary Statistics Tests (4 tests)
  // =========================================
  describe('Summary Statistics Tests', () => {
    it('total prize money displays correctly with formatting', async () => {
      renderPage();

      const prizeCard = await screen.findByTestId('stat-total-prize-money');
      // Total: 2500 + 1500 + 1000 + 2000 = 7000 — rendered by the canonical
      // Currency component (grouped digits + "EQ", Q-DESK-919 B).
      expect(within(prizeCard).getByText('7,000 EQ')).toBeInTheDocument();
      expect(within(prizeCard).getByLabelText('7,000 EQ')).toBeInTheDocument();
      expect(prizeCard.querySelector('svg.lucide-wallet')).not.toBeNull();
      expect(prizeCard.querySelector('svg.lucide-trophy')).toBeNull();
    });

    it('total competitions count is correct', async () => {
      renderPage();

      const compCard = await screen.findByTestId('stat-total-competitions');
      // Total: 4 transactions
      expect(within(compCard).getByText('4')).toBeInTheDocument();
    });

    it('win rate calculates and displays as percentage', async () => {
      renderPage();

      const winRateCard = await screen.findByTestId('stat-win-rate');
      // First places: 2 out of 4 = 50%
      expect(within(winRateCard).getByText(/50\.0%/)).toBeInTheDocument();
    });
  });

  // =========================================
  // 3. Navigation Tests (3 tests)
  // =========================================
  describe('Navigation Tests', () => {
    it('breadcrumb links navigate correctly', () => {
      renderPage();

      const nav = screen.getByRole('navigation', { name: /breadcrumb/i });
      const homeLink = within(nav).getByRole('link', { name: /home/i });
      const profileLink = within(nav).getByRole('link', { name: /profile/i });

      expect(homeLink).toHaveAttribute('href', '/');
      expect(profileLink).toHaveAttribute('href', '/profile');
    });

    it('route is accessible from URL', () => {
      renderPage('/prizes');

      expect(screen.getByRole('heading', { name: /prize history/i, level: 1 })).toBeInTheDocument();
    });

    it('back navigation works via breadcrumb', () => {
      renderPage();

      const nav = screen.getByRole('navigation', { name: /breadcrumb/i });
      const profileLink = within(nav).getByRole('link', { name: /profile/i });

      expect(profileLink).toBeInTheDocument();
      expect(profileLink).toHaveAttribute('href', '/profile');
    });
  });

  // =========================================
  // 4. Filter Integration Tests (3 tests)
  // =========================================
  describe('Filter Integration Tests', () => {
    it('changing the date-range filter re-queries the boundary with the filter', async () => {
      // Record every prize-history request the boundary sees, so we can assert
      // the date-range change drives a real re-query carrying the param.
      const seenDateRanges: Array<string | null> = [];
      server.use(
        http.get(prizeHistoryPath, ({ request }) => {
          const url = new URL(request.url);
          seenDateRanges.push(url.searchParams.get('dateRange'));
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      const user = userEvent.setup();
      renderPage('/prizes');

      // Wait for the real PrizeTransactionHistory (with its date-range Select).
      const dateRangeSelect = await screen.findByTestId('filter-date-range');
      await user.selectOptions(dateRangeSelect, '30days');

      // The page syncs the filter into the URL, which re-runs usePrizeHistory
      // with the new query key → a fresh boundary request carrying dateRange.
      await waitFor(() => expect(seenDateRanges).toContain('30days'));
    });

    it('URL params are parsed on load and reflected in the filter control', async () => {
      // Record the params the very first boundary request carries.
      let firstRequestUrl: URL | null = null;
      server.use(
        http.get(prizeHistoryPath, ({ request }) => {
          if (!firstRequestUrl) firstRequestUrl = new URL(request.url);
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      renderPage('/prizes?dateRange=7days&horseId=2&discipline=jumping');

      // The real date-range Select reflects the URL value.
      const dateRangeSelect = (await screen.findByTestId('filter-date-range')) as HTMLSelectElement;
      expect(dateRangeSelect.value).toBe('7days');

      // And the initial boundary request carried the URL-derived params.
      await waitFor(() => expect(firstRequestUrl).not.toBeNull());
      expect(firstRequestUrl!.searchParams.get('dateRange')).toBe('7days');
      expect(firstRequestUrl!.searchParams.get('horseId')).toBe('2');
      expect(firstRequestUrl!.searchParams.get('discipline')).toBe('jumping');
    });

    it('a URL discipline filter narrows the rendered rows to matching transactions', async () => {
      // The page forwards the URL `discipline` param to the prize-history
      // boundary; the stub filters server-side, so only matching rows render.
      // (Choosing a discipline in the drop-down is covered under "Whole career".)
      renderPage('/prizes?discipline=jumping');

      // Only the jumping transaction comes back from the filtered boundary.
      expect(await screen.findByText('Winter Jumping Series')).toBeInTheDocument();
      expect(screen.queryByText('Spring Dressage Championship')).not.toBeInTheDocument();
      expect(screen.queryByText('Regional Eventing Finals')).not.toBeInTheDocument();
    });
  });

  // =========================================
  // 5. Integration Tests (2 tests)
  // =========================================
  describe('Integration Tests', () => {
    it('issues the prize-history request for the authenticated user id', async () => {
      let requestedPath: string | null = null;
      server.use(
        http.get(prizeHistoryPath, ({ request }) => {
          requestedPath = new URL(request.url).pathname;
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      renderPage();

      await waitFor(() => expect(requestedPath).toBe(`/api/v1/users/${userId}/prize-history`));
    });

    it('carries URL filters through to the prize-history boundary request', async () => {
      let requestUrl: URL | null = null;
      server.use(
        http.get(prizeHistoryPath, ({ request }) => {
          requestUrl = new URL(request.url);
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      renderPage('/prizes?dateRange=30days');

      await waitFor(() => expect(requestUrl).not.toBeNull());
      expect(requestUrl!.searchParams.get('dateRange')).toBe('30days');
    });
  });

  // =========================================
  // 6. Edge Cases (2 tests)
  // =========================================
  describe('Edge Cases', () => {
    it('handles no transaction data gracefully', async () => {
      stubPrizeHistory([]);

      renderPage();

      // Stats should show zeros (Currency renders "0 EQ").
      const prizeCard = await screen.findByTestId('stat-total-prize-money');
      expect(within(prizeCard).getByText('0 EQ')).toBeInTheDocument();
      expect(within(prizeCard).getByLabelText('0 EQ')).toBeInTheDocument();

      const compCard = screen.getByTestId('stat-total-competitions');
      expect(within(compCard).getByText('0')).toBeInTheDocument();

      const winRateCard = screen.getByTestId('stat-win-rate');
      expect(within(winRateCard).getByText(/0\.0%/)).toBeInTheDocument();
    });

    it('handles API error with retry button', async () => {
      // First load fails; the retry button re-runs the query, which succeeds.
      let calls = 0;
      server.use(
        http.get(prizeHistoryPath, () => {
          calls += 1;
          if (calls === 1) {
            return HttpResponse.json(
              { status: 'error', message: 'Failed to load prize history' },
              { status: 500 }
            );
          }
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      const user = userEvent.setup();
      renderPage();

      // Error state should show first.
      expect(await screen.findByTestId('stats-error')).toBeInTheDocument();

      // Click retry (canonical ErrorState renders "Try Again").
      const retryButton = screen.getByRole('button', { name: /try again/i });
      await user.click(retryButton);

      // Retry re-queries the boundary and the stats render.
      expect(await screen.findByTestId('stat-total-prize-money')).toBeInTheDocument();
      expect(calls).toBeGreaterThanOrEqual(2);
    });
  });

  // =========================================
  // 7. Accessibility Tests (4 tests)
  // =========================================
  describe('Accessibility', () => {
    it('has main landmark role', () => {
      renderPage();

      expect(screen.getByRole('main')).toBeInTheDocument();
    });

    it('page title is accessible heading', () => {
      renderPage();

      const heading = screen.getByRole('heading', { name: /prize history/i, level: 1 });
      expect(heading.tagName).toBe('H1');
    });

    it('stats section has proper ARIA label', () => {
      renderPage();

      const statsSection = screen.getByTestId('stats-summary');
      expect(statsSection).toHaveAttribute('aria-label', 'Prize statistics summary');
    });

    it('icons have aria-hidden attribute', async () => {
      renderPage();

      // Wait for the resolved (non-skeleton) stat cards before inspecting icons.
      await screen.findByTestId('stat-total-prize-money');
      const statCards = screen.getAllByTestId(/^stat-/);
      statCards.forEach((card) => {
        const icon = card.querySelector('svg');
        if (icon) {
          expect(icon).toHaveAttribute('aria-hidden', 'true');
        }
      });
    });
  });

  // =========================================
  // 8. Responsive Design (2 tests)
  // =========================================
  describe('Responsive Design', () => {
    it('constrains content via PageContainer (no page-local gutters)', () => {
      renderPage();

      // DECISIONS.md §1: the page must not own horizontal gutters (px-*) —
      // those belong to the DashboardLayout shell. Content measure comes from
      // the wide PageContainer variant.
      const main = screen.getByRole('main');
      expect(main.className).toContain('max-w-6xl');
      expect(main.className).toContain('mx-auto');
      expect(main.className).not.toMatch(/(^|\s)px-/);
    });

    it('stats grid is responsive', () => {
      renderPage();

      const statsGrid = screen.getByTestId('stats-grid');
      expect(statsGrid).toHaveClass('grid-cols-2');
      expect(statsGrid).toHaveClass('md:grid-cols-3');
    });
  });

  // =========================================
  // 9. Four-state doctrine — list + stats honesty (Equoria-x6l44)
  // =========================================
  // The page drives BOTH the stat cards and the transaction list off the SAME
  // usePrizeHistory query. Before this fix a FAILED fetch rendered the error
  // banner AND still passed `transactions ?? []` to PrizeTransactionHistory —
  // which, being a presentational component with no error concept, showed its
  // "No transactions yet" empty (a false empty on a failed fetch) — plus
  // fabricated "0" stat cards. Per FRONTEND_ASYNC_STATE_DOCTRINE §1/§4 the
  // empty state is reachable ONLY through a successful fetch, and a query's
  // failure must not falsify a section on the same page.
  describe('Four-state doctrine (Equoria-x6l44)', () => {
    it('a failed fetch never renders the false "No transactions yet" empty', async () => {
      server.use(
        http.get(prizeHistoryPath, () =>
          HttpResponse.json({ status: 'error', message: 'boom' }, { status: 500 })
        )
      );

      renderPage();

      const errorBanner = await screen.findByTestId('stats-error');
      expect(errorBanner).toBeInTheDocument();
      // Retry is WIRED to refetch — the ErrorState renders a "Try Again" button.
      expect(within(errorBanner).getByRole('button', { name: /try again/i })).toBeInTheDocument();
      // The false empty must NOT appear anywhere on the page during the error …
      expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();
      // … and the presentational history component must not render at all.
      expect(screen.queryByTestId('prize-transaction-history')).not.toBeInTheDocument();
    });

    it('a failed fetch does not render fabricated zero stat cards', async () => {
      server.use(
        http.get(prizeHistoryPath, () =>
          HttpResponse.json({ status: 'error', message: 'boom' }, { status: 500 })
        )
      );

      renderPage();

      await screen.findByTestId('stats-error');
      // Stats come from the SAME failed query; rendering "0" would fabricate
      // data (§4) and falsify a section on the query's failure (§1).
      expect(screen.queryByTestId('stat-total-prize-money')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stat-total-competitions')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stat-win-rate')).not.toBeInTheDocument();
    });

    // Equoria-g3n8c (owner decision 23): an unresolved query that is NOT
    // actively fetching (paused offline, or disabled while the user id is not
    // yet known) has isSuccess=false, isError=false, isLoading=false and no
    // data. Gating on `!isError` / `isLoading` let that state fall through to
    // zero stat cards and "No transactions yet" — a fabricated empty.
    it('an unresolved query with no data renders neither zero stats nor the empty state', async () => {
      let requests = 0;
      server.use(
        http.get(`${base}/api/v1/users/:id/prize-history`, () => {
          requests += 1;
          return HttpResponse.json(prizeHistoryEnvelope());
        })
      );

      render(
        <QueryClientProvider client={queryClient}>
          <MockAuthProvider value={{ user: null }}>
            <MemoryRouter initialEntries={['/prizes']}>
              <Routes>
                <Route path="/prizes" element={<PrizeHistoryPage />} />
              </Routes>
            </MemoryRouter>
          </MockAuthProvider>
        </QueryClientProvider>
      );

      expect(screen.getByTestId('prize-history-page')).toBeInTheDocument();
      expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();
      expect(screen.queryByTestId('stat-total-prize-money')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stat-total-competitions')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stat-win-rate')).not.toBeInTheDocument();
      expect(screen.queryByTestId('stats-error')).not.toBeInTheDocument();
      // The query is disabled without a user id — no prize history was fetched for anyone, so
      // nothing may be presented as a result.
      expect(requests).toBe(0);
    });

    it('the honest empty state is reachable only via a successful, genuinely-empty fetch', async () => {
      stubPrizeHistory([]);

      renderPage();

      // Success + empty → honest empty, and NO error banner.
      expect(await screen.findByText(/no transactions yet/i)).toBeInTheDocument();
      expect(screen.queryByTestId('stats-error')).not.toBeInTheDocument();
    });

    it('a successful fetch with rows renders rows and never the empty state', async () => {
      renderPage(); // default stub returns mockRows

      expect(await screen.findByText('Spring Dressage Championship')).toBeInTheDocument();
      expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();
      expect(screen.queryByTestId('stats-error')).not.toBeInTheDocument();
    });
  });

  // =========================================
  // 10. Whole career — server paging, sort, filters (Equoria-qwq3t)
  // =========================================
  describe('Whole career (Equoria-qwq3t)', () => {
    const pageSize = 20;
    /** 45 results, newest first; the 9 oldest are wins by Storm in Racing. */
    const longCareer = Array.from({ length: 45 }, (_, i) => ({
      competitionResultId: 1000 - i,
      competitionName: `Career Show ${i + 1}`,
      horseId: i < 36 ? 1 : 2,
      horseName: i < 36 ? 'Thunder' : 'Storm',
      discipline: i < 36 ? 'dressage' : 'Racing',
      placement: i < 36 ? 4 : 1,
      prizeMoney: i < 36 ? 0 : 100,
      runDate: new Date(Date.UTC(2026, 2, 15) - i * 24 * 60 * 60 * 1000).toISOString(),
    }));
    let requests: URLSearchParams[];

    /** The route's answer for a long career: filters, then one page of the rest. */
    const answer = (request: Request) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      const horseId = params.get('horseId');
      const discipline = params.get('discipline');
      const offset = Number(params.get('offset') ?? 0);
      const matching = longCareer.filter(
        (row) =>
          (!horseId || row.horseId === Number(horseId)) &&
          (!discipline || row.discipline === discipline) &&
          params.get('dateRange') !== '7days' // nothing in the last week
      );
      return HttpResponse.json({
        success: true,
        data: {
          prizeHistory: matching.slice(offset, offset + pageSize),
          pagination: {
            total: matching.length,
            limit: pageSize,
            offset,
            hasMore: offset + pageSize < matching.length,
          },
          ...careerFields(longCareer),
        },
      });
    };

    beforeEach(() => {
      requests = [];
      server.use(http.get(prizeHistoryPath, ({ request }) => answer(request)));
    });

    it('counts the whole career and pages through all of it', async () => {
      const user = userEvent.setup();
      renderPage();

      expect(await screen.findByTestId('page-info')).toHaveTextContent('Page 1 of 3');
      expect(screen.getByTestId('total-transactions')).toHaveTextContent('45');
      expect(screen.getByTestId('stat-total-competitions')).toHaveTextContent('45');
      expect(screen.getByTestId('stat-total-prize-money')).toHaveTextContent('900 EQ');
      expect(screen.getByTestId('stat-win-rate')).toHaveTextContent('20.0%');

      await user.click(screen.getByTestId('next-page-btn'));
      expect(await screen.findByText('Career Show 21')).toBeInTheDocument();
      expect(requests.at(-1)!.get('offset')).toBe('20');
      expect(screen.queryByText('Career Show 20')).not.toBeInTheDocument();

      await user.click(screen.getByTestId('next-page-btn'));
      expect(await screen.findByText('Career Show 45')).toBeInTheDocument();
      expect(screen.getAllByTestId('prize-transaction-row')).toHaveLength(5);
      expect(screen.getByTestId('next-page-btn')).toBeDisabled();
    });

    it('keeps the page, and the keyboard focus on it, while the next one loads', async () => {
      const user = userEvent.setup();
      renderPage();
      const next = await screen.findByTestId('next-page-btn');
      server.use(
        http.get(prizeHistoryPath, async ({ request }) => {
          await delay(50);
          return answer(request);
        })
      );

      await user.click(next);

      expect(screen.queryByTestId('transaction-skeleton')).not.toBeInTheDocument();
      expect(await screen.findByText('Career Show 21')).toBeInTheDocument();
      expect(screen.getByTestId('next-page-btn')).toHaveFocus();
    });

    it('offers the horses and disciplines by name, filters on the server, and starts at page 1', async () => {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByTestId('next-page-btn'));
      await screen.findByText('Career Show 21');

      const optionsOf = (testId: string) =>
        within(screen.getByTestId(testId))
          .getAllByRole('option')
          .map((option) => option.textContent);
      expect(optionsOf('filter-horse')).toEqual(['All Horses', 'Thunder', 'Storm']);
      expect(optionsOf('filter-discipline')).toEqual(['All Disciplines', 'Racing', 'Dressage']);

      await user.selectOptions(screen.getByTestId('filter-horse'), 'Storm');
      expect(await screen.findByText('Career Show 37')).toBeInTheDocument();
      expect(requests.at(-1)!.get('horseId')).toBe('2');
      expect(requests.at(-1)!.get('offset')).toBe('0');
      expect(screen.getByTestId('page-info')).toHaveTextContent('Page 1 of 1');
      expect(screen.getByTestId('total-transactions')).toHaveTextContent('9');
      expect(screen.getByTestId('filter-horse')).toHaveValue('2');
      // The figures stay the career's, as on Profile.
      expect(screen.getByTestId('stat-total-competitions')).toHaveTextContent('45');

      await user.click(screen.getByTestId('clear-filters'));
      expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
      expect(requests.at(-1)!.has('horseId')).toBe(false);
      expect(requests.at(-1)!.has('discipline')).toBe(false);
      expect(screen.getByTestId('page-info')).toHaveTextContent('Page 1 of 3');

      await user.selectOptions(screen.getByTestId('filter-discipline'), 'Dressage');
      await waitFor(() => expect(requests.at(-1)!.get('discipline')).toBe('dressage'));
      expect(requests.at(-1)!.has('horseId')).toBe(false);
    });

    it('a filter that matches nothing says so and leaves the filters in reach', async () => {
      const user = userEvent.setup();
      renderPage('/prizes?dateRange=7days');

      expect(await screen.findByTestId('filtered-empty-state')).toBeInTheDocument();
      expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();

      await user.click(screen.getByTestId('clear-filters'));
      expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();
      expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
    });

    it('sorts on the server and goes back to page 1', async () => {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByTestId('next-page-btn'));
      await screen.findByText('Career Show 21');

      await user.click(screen.getByTestId('sort-prize'));

      await waitFor(() => expect(requests.at(-1)!.get('sortBy')).toBe('prize'));
      expect(requests.at(-1)!.get('sortDirection')).toBe('desc');
      expect(requests.at(-1)!.get('offset')).toBe('0');
      expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
    });

    it('ignores filter values in the address that are not filters', async () => {
      renderPage('/prizes?dateRange=custom&horseId=all&discipline=all');

      expect(await screen.findByTestId('page-info')).toHaveTextContent('Page 1 of 3');
      expect(requests[0].has('horseId')).toBe(false);
      expect(requests[0].has('discipline')).toBe(false);
      expect(requests[0].get('dateRange')).not.toBe('custom');
    });
  });
});
