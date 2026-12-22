/**
 * Show results: the entrant's small crest (Equoria-rxkkf, owner ruling Q-DESK-566 A).
 *
 * The real results modal, hooks, mapper, api client and query cache; MSW only at the HTTP
 * boundary, with the server's real shapes for the show results and
 * GET /crest-badges/show/:showId (keyed by the result ids the results already carry).
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { readyCatalog, storedCrest } from '@/components/crest/__tests__/crestFixture';
import CompetitionResultsModal from '../CompetitionResultsModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const showId = 555;

const result = (resultId: number, horseId: number, horseName: string, ownerName: string) => ({
  resultId,
  horseId,
  horseName,
  ownerName,
  isViewerEntry: false,
  isViewerHorse: false,
  placement: resultId,
  score: 100 - resultId * 5,
  prizeWon: null,
  runDate: '2026-03-15T10:00:00Z',
  horsePointsAwarded: null,
  statGain: null,
  conformationAward: null,
});

const wire = {
  success: true,
  showId,
  count: 3,
  show: {
    id: showId,
    name: 'Spring Classic',
    discipline: 'Dressage',
    showType: 'conformation',
    status: 'completed',
    scheduledRunDate: '2026-03-15T10:00:00Z',
    executedAt: '2026-03-15T10:00:00Z',
    prize: 0,
  },
  results: [
    result(11, 101, 'Comet', 'Alice'),
    result(12, 102, 'Zephyr', 'Bob'),
    result(13, 103, 'Apple', 'Cara'),
  ],
};

function serve(catalogReady: boolean) {
  const asked: string[] = [];
  server.use(
    http.get(`${base}/api/v1/competition/show/${showId}/results`, () => HttpResponse.json(wire)),
    http.get(`${base}/api/v1/crest/catalog`, () =>
      HttpResponse.json({
        success: true,
        message: 'Crest catalog',
        data: catalogReady ? readyCatalog : { assetRevision: 'test', ready: false },
      })
    ),
    http.get(`${base}/api/v1/crest-badges/show/${showId}`, ({ request }) => {
      asked.push(new URL(request.url).pathname);
      return HttpResponse.json({
        success: true,
        message: 'Crests retrieved',
        data: {
          crests: {
            '11': { entrantName: 'Alice', crest: storedCrest },
            '12': { entrantName: 'Bob', crest: null },
            // The name changed since the results were read: never draw this crest.
            '13': { entrantName: 'Someone Else', crest: storedCrest },
          },
        },
      });
    })
  );
  return asked;
}

function renderModal() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CompetitionResultsModal isOpen onClose={() => {}} competitionId={showId} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Show results: small crests (Equoria-rxkkf)', () => {
  it('shows the entrant crest beside her name, and none for no crest or a changed name', async () => {
    serve(true);
    renderModal();
    const table = await screen.findByTestId('results-table');

    await waitFor(() =>
      expect(within(screen.getByTestId('result-row-101')).getByTestId('crest-badge')).toBeVisible()
    );
    expect(within(screen.getByTestId('result-row-102')).queryByTestId('crest-badge')).toBeNull();
    expect(within(screen.getByTestId('result-row-103')).queryByTestId('crest-badge')).toBeNull();
    expect(within(table).getAllByTestId('crest-badge')).toHaveLength(1);
  });

  it('keeps each crest with its own row after the table is sorted', async () => {
    serve(true);
    const user = userEvent.setup();
    renderModal();
    await screen.findByTestId('results-table');
    await waitFor(() => expect(screen.getAllByTestId('crest-badge')).toHaveLength(1));

    await user.click(screen.getByTestId('sort-by-score'));
    await user.click(screen.getByTestId('sort-by-score'));

    expect(within(screen.getByTestId('result-row-101')).getByTestId('crest-badge')).toBeVisible();
    expect(screen.getAllByTestId('crest-badge')).toHaveLength(1);
  });

  it('asks for no crests and shows none while the crests are not open', async () => {
    const asked = serve(false);
    renderModal();
    await screen.findByTestId('results-table');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(asked).toEqual([]);
    expect(screen.queryByTestId('crest-badge')).toBeNull();
  });

  // The server sends no crests until a show's results are in (Q-DESK-1053 A). Asking early
  // would keep that empty answer for a minute after the results arrive.
  it('shows the crests as soon as results that were not in yet have arrived', async () => {
    const asked = serve(true);
    const pending = {
      ...wire,
      count: 0,
      results: [],
      show: { ...wire.show, status: 'closed', executedAt: null },
    };
    server.use(
      http.get(`${base}/api/v1/competition/show/${showId}/results`, () =>
        HttpResponse.json(pending)
      ),
      http.get(`${base}/api/v1/crest-badges/show/${showId}`, () => {
        asked.push('early');
        return HttpResponse.json({
          success: true,
          message: 'Crests retrieved',
          data: { crests: {} },
        });
      })
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const open = () =>
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <CompetitionResultsModal isOpen onClose={() => {}} competitionId={showId} />
          </MemoryRouter>
        </QueryClientProvider>
      );
    const first = open();
    await screen.findByText("The results aren't in yet");
    await new Promise((resolve) => setTimeout(resolve, 50));
    first.unmount();
    expect(asked).toEqual([]);

    serve(true);
    open();
    await screen.findByTestId('results-table');
    await waitFor(() => expect(screen.getAllByTestId('crest-badge')).toHaveLength(1));
  });
});
