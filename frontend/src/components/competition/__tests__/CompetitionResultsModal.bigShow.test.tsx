/**
 * The results window of a show with more than 100 horses (Equoria-hzq6b): it says how many
 * horses really took part, and lists the player's own horses placed below the 100 it shows.
 *
 * The real window, hooks, mapper and api client; only the network is stubbed (MSW).
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import type { ShowResultRow } from '@/lib/api/competitionResults';
import CompetitionResultsModal from '../CompetitionResultsModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const showId = 700;

const row = (
  horseId: number,
  placement: number | null,
  extra: Partial<ShowResultRow> = {}
): ShowResultRow => ({
  resultId: horseId,
  horseId,
  horseName: `Horse ${horseId}`,
  ownerName: 'Rival',
  isViewerEntry: false,
  isViewerHorse: false,
  placement,
  score: 300 - (placement ?? 300),
  prizeWon: 0,
  runDate: '2026-12-15T10:00:00Z',
  horsePointsAwarded: 5,
  statGain: null,
  conformationAward: null,
  ...extra,
});
const mine = (horseId: number, placement: number | null, extra: Partial<ShowResultRow> = {}) =>
  row(horseId, placement, { ownerName: 'Me', isViewerEntry: true, isViewerHorse: true, ...extra });

const listed = Array.from({ length: 100 }, (_, i) => row(i + 1, i + 1));

interface Answer {
  totalEntries: number;
  yourOtherResults: { results: ShowResultRow[]; total: number };
  results?: ShowResultRow[];
}

async function openWindow(answer: Answer, showType = 'ridden') {
  server.use(
    http.get(`${base}/api/v1/competition/show/${showId}/results`, () =>
      HttpResponse.json({
        success: true,
        showId,
        count: 100,
        show: {
          id: showId,
          name: 'Midwinter Dressage',
          discipline: 'Dressage',
          showType,
          status: 'completed',
          scheduledRunDate: '2026-12-15T10:00:00Z',
          executedAt: '2026-12-15T10:00:00Z',
          prize: 0,
        },
        results: listed,
        ...answer,
      })
    )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CompetitionResultsModal isOpen onClose={() => undefined} competitionId={showId} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return screen.findByTestId('results-table');
}

const rowIds = () =>
  screen.getAllByTestId(/^result-row-/).map((r) => Number(r.dataset.testid?.split('-').at(-1)));
const headings = (table: HTMLElement) =>
  [...table.querySelectorAll('th[scope="rowgroup"]')].map((h) => h.textContent);

describe('the results window of a show with more than 100 horses', () => {
  it('says how many horses took part, not how many it lists', async () => {
    await openWindow({ totalEntries: 234, yourOtherResults: { results: [], total: 0 } });
    expect(screen.getByTestId('total-participants')).toHaveTextContent(/^234$/);
  });

  it("lists the player's other horses after the 100, in the same rows, marked as hers", async () => {
    const table = await openWindow({
      totalEntries: 234,
      yourOtherResults: { results: [mine(112, 112), mine(150, 150), mine(999, null)], total: 3 },
    });
    expect(rowIds().slice(98)).toEqual([99, 100, 112, 150, 999]);
    expect(headings(table)).toEqual(['Your other horses']);
    const own = within(screen.getByTestId('result-row-112'));
    expect(own.getByTestId('rank-value')).toHaveTextContent(/^112$/);
    expect(own.getByTestId('horse-name')).toHaveTextContent('Horse 112');
    expect(own.getByTestId('score-value')).toHaveTextContent('188.0');
    expect(screen.getByTestId('result-row-112').className).toContain('bg-[rgba(37,99,235,0.1)]');
    const withdrawn = within(screen.getByTestId('result-row-999'));
    expect(withdrawn.getByTestId('rank-value')).toHaveTextContent('—');
  });

  it('sorts them with the list, and keeps them after it', async () => {
    await openWindow({
      totalEntries: 234,
      yourOtherResults: { results: [mine(112, 112), mine(150, 150)], total: 2 },
    });
    await userEvent.click(screen.getByTestId('sort-by-rank'));
    const ids = rowIds();
    expect(ids[0]).toBe(100);
    expect(ids.slice(99)).toEqual([1, 150, 112]);
  });

  it('says so when even her other horses are more than it lists', async () => {
    const own = Array.from({ length: 100 }, (_, i) => mine(i + 101, i + 101));
    const table = await openWindow({
      totalEntries: 400,
      yourOtherResults: { results: own, total: 130 },
    });
    expect(headings(table)).toEqual(['Your other horses: the first 100 of 130']);
  });

  it('names the class of each of them at a Conformation Show', async () => {
    const award = (ageClass: string) => ({
      conformationAward: { ribbon: 'White', titlePoints: 0, ageClass },
    });
    const table = await openWindow(
      {
        totalEntries: 234,
        results: listed.map((r) => ({ ...r, ...award('Adults') })),
        yourOtherResults: {
          results: [
            mine(112, 101, award('Adults')),
            mine(150, 103, award('Veterans')),
            mine(999, null),
          ],
          total: 3,
        },
      },
      'conformation'
    );
    expect(headings(table)).toEqual([
      'Adults',
      'Your other horses',
      'Adults',
      'Veterans',
      'Withdrawn',
    ]);
  });

  it('says a lone withdrawn horse is withdrawn at a Conformation Show', async () => {
    const adults = { ribbon: 'White', titlePoints: 0, ageClass: 'Adults' };
    const table = await openWindow(
      {
        totalEntries: 234,
        results: listed.map((r) => ({ ...r, conformationAward: adults })),
        yourOtherResults: { results: [mine(999, null)], total: 1 },
      },
      'conformation'
    );
    expect(headings(table)).toEqual(['Adults', 'Your other horses', 'Withdrawn']);
  });

  it('adds nothing when she has no other horses there', async () => {
    const table = await openWindow({
      totalEntries: 234,
      yourOtherResults: { results: [], total: 0 },
    });
    expect(headings(table)).toEqual([]);
    expect(rowIds()).toHaveLength(100);
  });
});
