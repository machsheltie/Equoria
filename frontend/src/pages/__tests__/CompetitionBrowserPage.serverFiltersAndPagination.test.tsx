/**
 * CompetitionBrowserPage — server-side filters, Unentered Only & multi-page pagination
 * (Equoria-c9tbd, BF-08).
 *
 * Real CompetitionBrowserPage, CompetitionFilters, CompetitionList,
 * useCompetitionsPage, and competitionsApi.listPage (apiClient.getEnvelope);
 * only the network is stubbed with MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import CompetitionBrowserPage from '../CompetitionBrowserPage';
import { MockAuthProvider } from '@/test/utils';
import { server } from '../../test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const runDate = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();

interface StubShow {
  id: number;
  name: string;
  discipline: string;
  showType: 'ridden';
  runDate: string;
  closeDate: string;
  date: string;
  prizePool: number;
  entryFee: number;
  status: 'open';
  levelMin: number;
  levelMax: number;
  enteredByMe?: boolean;
}

function makeShows(count: number): StubShow[] {
  return Array.from({ length: count }, (_, idx) => {
    const id = idx + 1;
    return {
      id,
      name: `Arena Show #${id}`,
      discipline: id % 2 === 0 ? 'Show Jumping' : 'Dressage',
      showType: 'ridden',
      runDate,
      closeDate: runDate,
      date: runDate,
      entryFee: id <= 25 ? 200 : 0,
      prizePool: id <= 25 ? 2000 : 0,
      status: 'open',
      levelMin: 1,
      levelMax: 20,
      enteredByMe: id <= 5,
    };
  });
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/competitions']}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('CompetitionBrowserPage — server filters & multi-page pagination (Equoria-c9tbd)', () => {
  let requests: URLSearchParams[] = [];
  let shows: StubShow[] = [];

  beforeEach(() => {
    requests = [];
    shows = makeShows(45);

    server.use(
      http.get(`${base}/api/v1/competition`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);

        const page = Math.max(1, Number(params.get('page') ?? '1'));
        const limit = Math.max(1, Number(params.get('limit') ?? '20'));
        const discipline = params.get('discipline');
        const entryFee = params.get('entryFee');
        const unenteredOnly = params.get('unenteredOnly') === 'true';

        let filtered = shows;
        if (discipline) {
          const normalized = discipline.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          filtered = filtered.filter(
            (s) => s.discipline.toLowerCase().replace(/[^a-z0-9]+/g, '-') === normalized
          );
        }
        if (entryFee === 'free') {
          filtered = filtered.filter((s) => s.entryFee === 0);
        } else if (entryFee === 'range') {
          filtered = filtered.filter((s) => s.entryFee >= 100 && s.entryFee <= 500);
        }
        if (unenteredOnly) {
          filtered = filtered.filter((s) => !s.enteredByMe);
        }

        const totalRecords = filtered.length;
        const totalPages = Math.ceil(totalRecords / limit);
        const startIdx = (page - 1) * limit;
        const data = filtered.slice(startIdx, startIdx + limit);

        return HttpResponse.json({
          success: true,
          data,
          pagination: {
            currentPage: page,
            pageSize: limit,
            totalRecords,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
            nextPage: page < totalPages ? page + 1 : null,
            prevPage: page > 1 ? page - 1 : null,
            startRecord: totalRecords > 0 ? startIdx + 1 : 0,
            endRecord: Math.min(startIdx + limit, totalRecords),
          },
        });
      })
    );
  });

  it('paginates past the first 20 shows using preserved server pagination metadata', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    expect(screen.getByText('45 competitions available')).toBeInTheDocument();
    expect(screen.getByTestId('competitions-pagination-status')).toHaveTextContent(
      'Page 1 of 3 (1–20 of 45)'
    );
    expect(screen.getByTestId('competitions-pagination-prev')).toBeDisabled();
    expect(screen.getByTestId('competitions-pagination-next')).not.toBeDisabled();

    // Advance to page 2
    await user.click(screen.getByTestId('competitions-pagination-next'));
    expect(await screen.findByText('Arena Show #21')).toBeInTheDocument();
    expect(screen.queryByText('Arena Show #1')).not.toBeInTheDocument();
    expect(screen.getByTestId('competitions-pagination-status')).toHaveTextContent(
      'Page 2 of 3 (21–40 of 45)'
    );
    expect(screen.getByTestId('competitions-pagination-prev')).not.toBeDisabled();

    // Advance to page 3 (last page)
    await user.click(screen.getByTestId('competitions-pagination-next'));
    expect(await screen.findByText('Arena Show #41')).toBeInTheDocument();
    expect(screen.getByTestId('competitions-pagination-status')).toHaveTextContent(
      'Page 3 of 3 (41–45 of 45)'
    );
    expect(screen.getByTestId('competitions-pagination-next')).toBeDisabled();

    // Navigate back to page 2
    await user.click(screen.getByTestId('competitions-pagination-prev'));
    expect(await screen.findByText('Arena Show #21')).toBeInTheDocument();
  });

  it('wires Unentered Only and search filters to backend query params and resets to page 1', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    await user.click(screen.getByTestId('competitions-pagination-next'));
    expect(await screen.findByText('Arena Show #21')).toBeInTheDocument();

    // Toggling Unentered Only resets to page 1 and sends unenteredOnly=true
    await user.click(screen.getByTestId('filter-unentered-only'));
    expect(await screen.findByText('Arena Show #6')).toBeInTheDocument();
    expect(screen.queryByText('Arena Show #1')).not.toBeInTheDocument();
    expect(screen.getByText('40 competitions available')).toBeInTheDocument();
    expect(screen.getByTestId('competitions-pagination-status')).toHaveTextContent(
      'Page 1 of 2 (1–20 of 40)'
    );

    const lastUnenteredReq = requests[requests.length - 1];
    expect(lastUnenteredReq.get('unenteredOnly')).toBe('true');
    expect(lastUnenteredReq.get('showType')).toBe('ridden');
    expect(lastUnenteredReq.get('page')).toBe('1');
    expect(lastUnenteredReq.get('limit')).toBe('20');

    // Selecting discipline + fee + dateRange + prize forwards all params to backend
    await user.selectOptions(screen.getByTestId('filter-discipline'), 'show-jumping');
    await user.click(screen.getByTestId('filter-fee-free'));
    await user.click(screen.getByTestId('filter-date-week'));
    await user.click(screen.getByTestId('filter-prize-none'));

    await waitFor(() => {
      const latest = requests[requests.length - 1];
      expect(latest.get('discipline')).toBe('show-jumping');
      expect(latest.get('entryFee')).toBe('free');
      expect(latest.get('dateRange')).toBe('week');
      expect(latest.get('prize')).toBe('none');
      expect(latest.get('unenteredOnly')).toBe('true');
      expect(latest.get('page')).toBe('1');
    });

    // Clear Filters resets every filter including Unentered Only and returns to 45 shows
    await user.click(screen.getByTestId('filter-clear'));
    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    expect(screen.getByText('45 competitions available')).toBeInTheDocument();
    expect(screen.getByTestId('filter-unentered-only')).toHaveAttribute('aria-pressed', 'false');
    const panel = screen.getByTestId('ridden-tab-panel');
    expect(within(panel).getAllByTestId('competition-card')).toHaveLength(20);
  });

  it('forwards level filter and resets page to 1 when level changes', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    await user.click(screen.getByTestId('competitions-pagination-next'));
    expect(await screen.findByText('Arena Show #21')).toBeInTheDocument();

    await user.selectOptions(screen.getByTestId('filter-level'), '7');

    await waitFor(() => {
      const latest = requests[requests.length - 1];
      expect(latest.get('level')).toBe('7');
      expect(latest.get('page')).toBe('1');
    });
  });

  it('clamps page back to last valid page when entering the final show on page 2 shrinks results', async () => {
    // 21 shows total -> page 1 has 20, page 2 has 1 (Arena Show #21).
    shows = makeShows(21);
    shows.forEach((s) => {
      s.enteredByMe = false;
    });

    server.use(
      http.get(`${base}/api/v1/competition/show/:showId/entries`, ({ params }) =>
        HttpResponse.json({
          success: true,
          show: {
            id: Number(params.showId),
            name: `Arena Show #${params.showId}`,
            discipline: 'Dressage',
            entryFee: 200,
            status: 'open',
            closeDate: runDate,
          },
          entryCount: 0,
          daysRemaining: 3,
          entries: [],
        })
      ),
      // Equoria-eb13w: the window reads which horses may enter before Enter works.
      http.get(`${base}/api/v1/competition/show/:showId/entry-options`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            show: { id: Number(params.showId) },
            horses: [1, 2].map((horseId) => ({ horseId, eligible: true, reason: null })),
          },
        })
      ),
      http.post(`${base}/api/v1/competition/enter`, async ({ request }) => {
        const body = (await request.json()) as { showId: number; horseId: number };
        const target = shows.find((s) => s.id === body.showId);
        if (target) {
          target.enteredByMe = true;
        }
        return HttpResponse.json(
          {
            success: true,
            data: { entryId: 999, horseId: body.horseId, showId: body.showId, entryFee: 200 },
          },
          { status: 201 }
        );
      })
    );

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    await user.click(screen.getByTestId('filter-unentered-only'));
    expect(await screen.findByTestId('competitions-pagination-status')).toHaveTextContent(
      'Page 1 of 2 (1–20 of 21)'
    );

    await user.click(screen.getByTestId('competitions-pagination-next'));
    expect(await screen.findByText('Arena Show #21')).toBeInTheDocument();

    // Enter Arena Show #21 -> remaining unentered shows drop from 21 to 20 (1 page total).
    await user.click(screen.getByText('Arena Show #21'));
    const enterBtn = await screen.findByRole('button', { name: /enter competition/i });
    await waitFor(() => expect(enterBtn).toBeEnabled());
    await user.click(enterBtn);

    // Page clamps back to page 1 and displays the 20 remaining unentered shows.
    expect(await screen.findByText('Arena Show #1')).toBeInTheDocument();
    expect(screen.getByText('20 competitions available')).toBeInTheDocument();
    expect(screen.queryByTestId('competitions-pagination')).not.toBeInTheDocument();
  });

  it('does not render contradictory pagination nav when server omits pagination metadata', async () => {
    const bareShows = makeShows(25);
    server.use(
      http.get(`${base}/api/v1/competition`, () =>
        HttpResponse.json({ success: true, data: bareShows })
      )
    );

    renderPage();
    expect(await screen.findByText('Arena Show #25')).toBeInTheDocument();
    expect(screen.queryByTestId('competitions-pagination')).not.toBeInTheDocument();
  });
});

// The server filters, so an empty answer does not mean an empty Arena (Equoria-repq7).
describe('CompetitionBrowserPage — a filter that finds nothing (Equoria-repq7)', () => {
  let shows: StubShow[] = [];
  const later = 'Check back later for upcoming competitions to enter.';

  beforeEach(() => {
    shows = makeShows(3);
    server.use(
      http.get(`${base}/api/v1/competition`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        let filtered = shows;
        if (params.get('discipline')) filtered = [];
        if (params.get('unenteredOnly') === 'true') {
          filtered = filtered.filter((s) => !s.enteredByMe);
        }
        return HttpResponse.json({
          success: true,
          data: filtered,
          pagination: {
            currentPage: 1,
            pageSize: 20,
            totalRecords: filtered.length,
            totalPages: filtered.length > 0 ? 1 : 0,
            hasNextPage: false,
            hasPrevPage: false,
            nextPage: null,
            prevPage: null,
            startRecord: filtered.length > 0 ? 1 : 0,
            endRecord: filtered.length,
          },
        });
      })
    );
  });

  const chooseDiscipline = (user: ReturnType<typeof userEvent.setup>) =>
    user.selectOptions(screen.getByTestId('filter-discipline'), 'reining');
  const chooseUnentered = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByTestId('filter-unentered-only'));

  it.each([
    ['discipline', chooseDiscipline],
    ['entry status', chooseUnentered],
  ])(
    'says no competition matches the %s filter, and Clear Filters brings them back',
    async (_name, choose) => {
      const user = userEvent.setup();
      renderPage();
      expect(await screen.findAllByTestId('competition-card')).toHaveLength(3);

      await choose(user);

      const empty = await screen.findByTestId('filtered-empty-state');
      expect(empty).toHaveTextContent('No competitions match your filters');
      expect(empty).toHaveTextContent('Try adjusting your filters to see more results.');
      expect(screen.queryByText(later)).toBeNull();

      await user.click(screen.getByTestId('filter-clear'));
      expect(await screen.findAllByTestId('competition-card')).toHaveLength(3);
      expect(screen.queryByTestId('filtered-empty-state')).toBeNull();
    }
  );

  it('keeps the words for an Arena with no shows at all, whatever is chosen', async () => {
    shows = [];
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(later);

    await chooseDiscipline(user);

    expect(screen.getByTestId('filter-clear')).toBeEnabled();
    expect(screen.getByText(later)).toBeInTheDocument();
    expect(screen.queryByTestId('filtered-empty-state')).toBeNull();
  });
});
