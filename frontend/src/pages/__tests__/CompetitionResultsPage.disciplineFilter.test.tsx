/**
 * The discipline filter on Competition Results (Equoria-piih8).
 *
 * A stored result names its discipline as the server does ('Western Pleasure'),
 * while the filter's options carry ids ('western-pleasure'). Every choice must
 * list that discipline's results.
 *
 * Real page, real hooks, real list; only the HTTP boundary is stubbed (MSW).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Routes, Route, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import CompetitionResultsPage from '../CompetitionResultsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// The names the server stores (backend disciplineRules.mjs), spelled out here.
const storedNames = [
  'Western Pleasure',
  'Reining',
  'Cutting',
  'Barrel Racing',
  'Roping',
  'Team Penning',
  'Rodeo',
  'Hunter',
  'Saddleseat',
  'Endurance',
  'Eventing',
  'Dressage',
  'Show Jumping',
  'Vaulting',
  'Polo',
  'Cross Country',
  'Combined Driving',
  'Fine Harness',
  'Gaited',
  'Gymkhana',
  'Steeplechase',
  'Racing',
  'Harness Racing',
  'Pleasure Driving',
];

const summary = (competitionId: number, competitionName: string, discipline: string) => ({
  competitionId,
  competitionName,
  discipline,
  date: '2026-10-20T10:00:00.000Z',
  totalParticipants: 6,
  prizePool: 1000,
  userResults: [
    {
      horseId: 7,
      horseName: 'Moonflower',
      rank: 2,
      score: 88,
      prizeWon: 500,
      horsePointsAwarded: 10,
      isFirstWin: false,
      viewed: true,
    },
  ],
});

const results = [
  ...storedNames.map((name, index) => summary(index + 1, `Halcyon ${name} Cup`, name)),
  // The spelling rows carried before the 2026-10-21 rename.
  summary(100, 'Halcyon Old Spelling Cup', 'Cross-Country'),
  summary(101, 'Halcyon Conformation Cup', 'conformation'),
];

const shownShows = () =>
  screen
    .queryAllByText(/^Halcyon .* Cup$/)
    .map((element) => element.textContent)
    .sort();

describe('CompetitionResultsPage — discipline filter (Equoria-piih8)', () => {
  it('lists the results of each discipline chosen, and all of them again', async () => {
    server.use(
      http.get(`${base}/api/v1/competition/user-results`, () =>
        HttpResponse.json({ success: true, results, count: results.length })
      )
    );
    const user = userEvent.setup();
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ id: '123', username: 'TestUser' }}>
          <MemoryRouter initialEntries={['/competitions/results']}>
            <Routes>
              <Route path="/competitions/results" element={<CompetitionResultsPage />} />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    await screen.findByText('Halcyon Dressage Cup');
    const everything = results.map((result) => result.competitionName).sort();
    expect(shownShows()).toEqual(everything);

    const filter = screen.getByTestId('filter-discipline');
    const shownByChoice: Record<string, unknown> = {};
    const expected: Record<string, unknown> = {};
    for (const name of storedNames) {
      await user.selectOptions(filter, name);
      shownByChoice[name] = shownShows();
      expected[name] =
        name === 'Cross Country'
          ? ['Halcyon Cross Country Cup', 'Halcyon Old Spelling Cup']
          : [`Halcyon ${name} Cup`];
    }
    expect(shownByChoice).toEqual(expected);

    await user.selectOptions(filter, 'All Disciplines');
    expect(shownShows()).toEqual(everything);
  });
});

function renderResults(rows: typeof results) {
  server.use(
    http.get(`${base}/api/v1/competition/user-results`, () =>
      HttpResponse.json({ success: true, results: rows, count: rows.length })
    )
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MockAuthProvider userOverrides={{ id: '123', username: 'TestUser' }}>
        <MemoryRouter initialEntries={['/competitions/results']}>
          <Routes>
            <Route path="/competitions/results" element={<CompetitionResultsPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

// A filter that finds nothing is not an empty record (Equoria-w3dol).
describe('CompetitionResultsPage — a filter that finds nothing (Equoria-w3dol)', () => {
  const oneSecondPlace = [summary(1, 'Halcyon Dressage Cup', 'Dressage')];

  it.each([
    ['discipline', 'filter-discipline', 'Reining'],
    ['status', 'filter-status', 'Wins (1st Place)'],
  ])(
    'says no result matches the %s filter, and Clear Filters brings them back',
    async (_name, testId, choice) => {
      const user = userEvent.setup();
      renderResults(oneSecondPlace);
      await screen.findByText('Halcyon Dressage Cup');

      await user.selectOptions(screen.getByTestId(testId), choice);

      const empty = screen.getByTestId('filtered-empty-state');
      expect(empty).toHaveTextContent('No results match your filters');
      expect(empty).toHaveTextContent('Try adjusting your filters to see more results.');
      expect(screen.queryByText('Enter competitions to see your results here.')).toBeNull();

      await user.click(screen.getByTestId('clear-filters'));
      expect(shownShows()).toEqual(['Halcyon Dressage Cup']);
      expect(screen.queryByTestId('filtered-empty-state')).toBeNull();
    }
  );

  it('keeps the words for a player with no results at all, whatever is chosen', async () => {
    const user = userEvent.setup();
    renderResults([]);
    await screen.findByText('Enter competitions to see your results here.');

    await user.selectOptions(screen.getByTestId('filter-discipline'), 'Reining');

    expect(screen.getByText('Enter competitions to see your results here.')).toBeInTheDocument();
    expect(screen.queryByTestId('filtered-empty-state')).toBeNull();
  });
});
