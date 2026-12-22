/**
 * CompetitionResultsModal behavioral test (Equoria-o5hub.34)
 *
 * The page-level test (CompetitionResultsPage.test.tsx) vi.mock()s this modal,
 * so its real rendering — sortable columns, user-row highlighting, prize
 * aggregation — had no coverage. This test exercises the REAL component.
 *
 * The modal drives its production fetch (Equoria-a1thh removed the `_test*`
 * injection props): each test serves the show-results wire DTO through MSW and
 * the real useCompetitionResults hook, api client and mapper turn it into what
 * the dialog renders. Since Equoria-q4uem.10 (owner ruling R7) the modal makes
 * no other request: the horse XP/level read behind the invented XP column is gone.
 *
 * Assertions target user-visible behavior:
 *   - sort headers reorder the visible rows (default rank, then score desc, name)
 *   - no row offers a score breakdown or temperament line (owner ruling R5,
 *     Equoria-q4uem.10); unrecorded values show a dash, never 0
 *   - the prize-distribution + per-row prizes render the real aggregated values
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import React from 'react';
import CompetitionResultsModal from '../CompetitionResultsModal';
import type {
  CompetitionResults,
  ParticipantResult,
  ShowResultsEnvelope,
} from '@/lib/api/competitionResults';

const RECORD = { horsePointsAwarded: null, statGain: null, conformationAward: null };

const RESULTS: CompetitionResults = {
  competitionId: 555,
  competitionName: 'TestFixture-Spring Classic',
  discipline: 'Dressage',
  showType: 'ridden',
  date: '2026-03-15T10:00:00Z',
  totalParticipants: 3,
  prizePool: 6000,
  prizeDistribution: { first: 3000, second: 1800, third: 1200 },
  results: [
    {
      rank: 2,
      horseId: 101,
      horseName: 'Zephyr',
      ownerName: 'Alice',
      finalScore: 88.2,
      prizeWon: 1800,
      isCurrentUser: false,
      ...RECORD,
    },
    {
      rank: 1,
      horseId: 102,
      horseName: 'Comet',
      ownerName: 'You',
      finalScore: 95.6,
      prizeWon: 3000,
      isCurrentUser: true,
      ...RECORD,
    },
    {
      rank: 3,
      horseId: 103,
      horseName: 'Apple',
      ownerName: 'Bob',
      finalScore: 80.1,
      prizeWon: 1200,
      isCurrentUser: false,
      ...RECORD,
    },
  ],
};

/** Records any horse XP/level read; R7 says the results modal makes none. */
const xpRequests: string[] = [];
function recordXpRequests() {
  return http.get('*/api/v1/horses/:horseId/xp', ({ request }) => {
    xpRequests.push(new URL(request.url).pathname);
    return HttpResponse.json({
      success: true,
      data: {
        horseId: 102,
        currentLevel: 5,
        currentXP: 120,
        availableStatPoints: 5,
        nextStatPointAt: 200,
        xpToNextStatPoint: 80,
        totalEarnedXP: 1200,
        progressPercent: 60,
      },
    });
  });
}

const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * The show-results wire DTO that `toCompetitionResults` maps to `results`: the
 * prize pool is the show's prize, the podium payouts are read from the rows.
 */
function toWire(results: CompetitionResults): ShowResultsEnvelope {
  return {
    success: true,
    showId: results.competitionId,
    count: results.totalParticipants,
    show: {
      id: results.competitionId,
      name: results.competitionName ?? 'Unnamed show',
      discipline: results.discipline ?? '',
      showType: results.showType ?? 'ridden',
      status: 'completed',
      scheduledRunDate: results.date,
      executedAt: results.date,
      prize: results.prizePool ?? 0,
    },
    results: results.results.map((r, index) => ({
      resultId: index + 1,
      horseId: r.horseId,
      horseName: r.horseName,
      ownerName: r.ownerName,
      // The fixture player entered and still owns each of her horses.
      isViewerEntry: r.isCurrentUser,
      isViewerHorse: r.isCurrentUser,
      placement: r.rank,
      score: r.finalScore,
      prizeWon: r.prizeWon,
      runDate: results.date,
      horsePointsAwarded: r.horsePointsAwarded,
      statGain: r.statGain,
      conformationAward: r.conformationAward,
    })),
  };
}

type WireRow = ShowResultsEnvelope['results'][number];

function renderModal(
  results: CompetitionResults = RESULTS,
  props = {},
  adjustRow: (row: WireRow) => WireRow = (row) => row
) {
  const wire = toWire(results);
  server.use(
    http.get(`${apiBase}/api/v1/competition/show/${results.competitionId}/results`, () =>
      HttpResponse.json({ ...wire, results: wire.results.map(adjustRow) })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CompetitionResultsModal
          isOpen
          onClose={() => {}}
          competitionId={results.competitionId}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** Read the visible horse-name cells in DOM order from the results table. */
function visibleHorseOrder(): string[] {
  const table = screen.getByTestId('results-table');
  return within(table)
    .getAllByTestId('horse-name')
    .map((el) => el.textContent?.trim() ?? '');
}

describe('CompetitionResultsModal — behavior (Equoria-o5hub.34)', () => {
  beforeEach(() => {
    xpRequests.length = 0;
    server.use(recordXpRequests());
  });

  it('defaults to rank ascending (best horse first)', async () => {
    renderModal();
    await screen.findByTestId('results-table');
    // rank 1 = Comet, rank 2 = Zephyr, rank 3 = Apple.
    expect(visibleHorseOrder()).toEqual(['Comet', 'Zephyr', 'Apple']);
  });

  it('sorting by Score defaults to descending (highest score first)', async () => {
    const user = userEvent.setup();
    renderModal();
    await screen.findByTestId('results-table');

    await user.click(screen.getByTestId('sort-by-score'));

    // Comet 95.6 > Zephyr 88.2 > Apple 80.1 — descending is the score default.
    await waitFor(() => {
      expect(visibleHorseOrder()).toEqual(['Comet', 'Zephyr', 'Apple']);
    });

    // Clicking again toggles to ascending (lowest score first).
    await user.click(screen.getByTestId('sort-by-score'));
    await waitFor(() => {
      expect(visibleHorseOrder()).toEqual(['Apple', 'Zephyr', 'Comet']);
    });
  });

  it('sorting by Horse name orders alphabetically (ascending)', async () => {
    const user = userEvent.setup();
    renderModal();
    await screen.findByTestId('results-table');

    await user.click(screen.getByTestId('sort-by-horse'));

    await waitFor(() => {
      expect(visibleHorseOrder()).toEqual(['Apple', 'Comet', 'Zephyr']);
    });
  });

  // Owner ruling R5 (2026-10-15): no score breakdown is shown to anyone. Old
  // contract: the user's row was a "View performance" button opening a breakdown.
  it('offers no score breakdown from any row, the player’s own included', async () => {
    renderModal();
    await screen.findByTestId('results-table');

    for (const id of [101, 102, 103]) {
      expect(screen.getByTestId(`result-row-${id}`)).not.toHaveAttribute('role', 'button');
    }
    expect(screen.queryByRole('button', { name: /view performance/i })).not.toBeInTheDocument();
  });

  it('renders the real prize-pool distribution and per-row prize aggregation', async () => {
    renderModal();
    await screen.findByTestId('results-table');

    // Prize distribution block reflects the served 50/30/20 split of 6000.
    const dist = screen.getByTestId('prize-distribution');
    expect(within(dist).getByText('Prize Pool:').parentElement).toHaveTextContent('6,000');
    expect(within(within(dist).getByTestId('prize-1st')).getByText('3,000 EQ')).toBeInTheDocument();
    expect(within(within(dist).getByTestId('prize-2nd')).getByText('1,800 EQ')).toBeInTheDocument();
    expect(within(within(dist).getByTestId('prize-3rd')).getByText('1,200 EQ')).toBeInTheDocument();

    // Per-row prize values map to each finisher's winnings.
    const table = screen.getByTestId('results-table');
    const cometRow = within(table).getByTestId('result-row-102');
    expect(within(cometRow).getByTestId('prize-value')).toHaveTextContent('3,000');
  });

  it('aggregates the current user prizes into the prize summary card (top-3 user finishes)', async () => {
    renderModal();
    const card = await screen.findByTestId('prize-summary-card');

    // Comet (current user) placed 1st → the user prize summary surfaces and the
    // aggregated total reflects the real 3,000-coin win (proves the modal
    // computed userPrizes from the served results, not a placeholder).
    expect(within(card).getByTestId('total-prize-money')).toHaveTextContent('3,000');
    // The per-horse breakdown reveals the winning horse name once expanded.
    const user = userEvent.setup();
    await user.click(within(card).getByTestId('expand-toggle'));
    await waitFor(() => {
      const entry = within(card).getByTestId('horse-prize-entry');
      expect(entry).toHaveTextContent('Comet');
      expect(entry).toHaveTextContent(/1st Place/i);
    });
  });

  it('does NOT show the prize summary card when the user placed outside the top 3', async () => {
    // Demote the current user (Comet) below 3rd; no other user finishers.
    renderModal({
      ...RESULTS,
      results: RESULTS.results.map((r) => (r.horseId === 102 ? { ...r, rank: 8, prizeWon: 0 } : r)),
    });
    await screen.findByTestId('results-table');
    expect(screen.queryByTestId('prize-summary-card')).not.toBeInTheDocument();
  });

  // Equoria-j52zs (owner ruling q256): the player who entered a horse keeps its
  // result after a sale. The row highlight and the prize card follow the entry,
  // never the horse's current owner (who keeps only its stat gain, R7).
  const viewerRowClass = 'bg-[rgba(37,99,235,0.1)]';

  it('keeps the seller’s prize card and highlighted row after she sells the winner', async () => {
    renderModal(RESULTS, {}, (row) =>
      row.horseId === 102 ? { ...row, isViewerEntry: true, isViewerHorse: false } : row
    );

    const card = await screen.findByTestId('prize-summary-card');
    expect(within(card).getByTestId('total-prize-money')).toHaveTextContent('3,000');
    expect(screen.getByTestId('result-row-102')).toHaveClass(viewerRowClass);
  });

  it('gives the buyer of the winner no prize card and no highlighted row', async () => {
    renderModal(RESULTS, {}, (row) =>
      row.horseId === 102
        ? {
            ...row,
            ownerName: 'Seller',
            isViewerEntry: false,
            isViewerHorse: true,
            statGain: { stat: 'precision', gain: 1 },
          }
        : row
    );

    await screen.findByTestId('results-table');
    expect(screen.queryByTestId('prize-summary-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('result-row-102')).not.toHaveClass(viewerRowClass);
  });

  it('shows the empty state honestly when there are zero results', async () => {
    renderModal({ ...RESULTS, results: [], totalParticipants: 0 });
    expect(await screen.findByTestId('empty-state')).toBeInTheDocument();
    expect(screen.queryByTestId('results-table')).not.toBeInTheDocument();
  });

  // Owner ruling Q-DESK-1053 A (2026-12-22): a show's results stay hidden until every
  // placing is paid, then show all together. The server sends such a show with no rows and
  // a status that is not completed ('resultsDelayed' when it is held back).
  describe('a show whose results are not in yet', () => {
    const settled = toWire(RESULTS);

    /** Serves the show unsettled until `settle()`, and renders the modal on one query cache. */
    function renderUnsettled(status: string) {
      let isSettled = false;
      server.use(
        http.get(`${apiBase}/api/v1/competition/show/555/results`, () =>
          HttpResponse.json(
            isSettled
              ? settled
              : {
                  ...settled,
                  count: 0,
                  results: [],
                  show: { ...settled.show, status, executedAt: null },
                }
          )
        )
      );
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const open = () =>
        render(
          <QueryClientProvider client={qc}>
            <MemoryRouter>
              <CompetitionResultsModal isOpen onClose={() => {}} competitionId={555} />
            </MemoryRouter>
          </QueryClientProvider>
        );
      return {
        open,
        settle: () => {
          isSettled = true;
        },
      };
    }

    it.each([['closed'], ['resultsDelayed']])(
      'says so in plain words, with no count of entrants (%s)',
      async (status) => {
        const { open } = renderUnsettled(status);
        open();

        const notice = await screen.findByTestId('empty-state');
        expect(notice).toHaveTextContent("The results aren't in yet");
        expect(notice).toHaveTextContent(
          'Every placing will appear here together once the show is finished.'
        );
        expect(notice).not.toHaveTextContent(/no results/i);
        expect(screen.getByRole('heading', { name: 'TestFixture-Spring Classic' })).toBeVisible();
        expect(screen.queryByTestId('total-participants')).not.toBeInTheDocument();
        expect(screen.queryByTestId('results-table')).not.toBeInTheDocument();
      }
    );

    it('asks again the next time it is opened, and shows every placing once they are in', async () => {
      const { open, settle } = renderUnsettled('closed');
      const first = open();
      expect(await screen.findByText("The results aren't in yet")).toBeInTheDocument();
      first.unmount();

      settle();
      open();

      await screen.findByTestId('results-table');
      expect(visibleHorseOrder()).toEqual(['Comet', 'Zephyr', 'Apple']);
      expect(screen.getByTestId('total-participants')).toHaveTextContent('3');
      expect(screen.queryByText("The results aren't in yet")).not.toBeInTheDocument();
    });
  });

  // Owner ruling R7 (2026-10-15): the modal's XP column, horse level badge,
  // prize ÷ 10 "XP" and fallback 50 XP were invented. Old contract: an
  // "XP Progress" column and a level badge on every row (from the first user
  // horse's XP, rival rows included).
  it('shows no XP, horse level or XP progress anywhere, and reads no horse XP', async () => {
    const user = userEvent.setup();
    renderModal();
    await screen.findByTestId('results-table');
    await user.click(within(screen.getByTestId('prize-summary-card')).getByTestId('expand-toggle'));

    expect(screen.queryByRole('columnheader', { name: /xp/i })).not.toBeInTheDocument();
    expect(screen.queryAllByTestId('horse-level-badge')).toHaveLength(0);
    expect(screen.queryAllByTestId('xp-progress-tracker')).toHaveLength(0);
    expect(screen.queryByText(/\bXP\b/)).not.toBeInTheDocument();
    expect(xpRequests).toEqual([]);
  });

  it('opens the prize notification without an experience line', async () => {
    renderModal(RESULTS, { showPrizeNotification: true });

    expect(await screen.findByTestId('prize-notification-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('xp-gained')).not.toBeInTheDocument();
    expect(screen.queryByText(/experience gained/i)).not.toBeInTheDocument();
  });

  // Owner ruling R5: temperament's effect is part of the score, never itemised.
  // Old contract: a "Bold: +5% (ridden score)" chip under the horse name.
  it('shows no temperament line on any row', async () => {
    renderModal();
    await screen.findByTestId('results-table');

    expect(screen.queryByText(/temperament/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ridden score/i)).not.toBeInTheDocument();
  });

  it('shows a dash, not 0, for a podium place nobody took', async () => {
    renderModal({
      ...RESULTS,
      totalParticipants: 2,
      prizeDistribution: { first: 3000, second: 1800, third: null },
      results: RESULTS.results.filter((r) => r.rank !== 3),
    });
    const dist = await screen.findByTestId('prize-distribution');

    // Label, share, then the amount: a dash where a coin figure would be.
    expect(within(dist).getByTestId('prize-3rd')).toHaveTextContent(/^3rd20%—$/);
  });

  it('shows a dash, not "N/A", for an unknown discipline or date', async () => {
    renderModal({ ...RESULTS, discipline: null, date: null });
    await screen.findByTestId('results-table');

    expect(screen.getByTestId('competition-discipline')).toHaveTextContent(/^—$/);
    expect(screen.getByTestId('competition-date')).toHaveTextContent(/^—$/);
    expect(screen.queryByText('N/A')).not.toBeInTheDocument();
  });

  it('shows a free conformation show’s ribbon with no prize pool and no prize amount', async () => {
    const ribbonRow: ParticipantResult = {
      ...RESULTS.results[1],
      prizeWon: null,
      conformationAward: { ribbon: 'Blue', titlePoints: 10 },
    };
    renderModal({
      ...RESULTS,
      discipline: 'conformation',
      showType: 'conformation',
      prizePool: null,
      prizeDistribution: null,
      totalParticipants: 1,
      results: [ribbonRow],
    });
    await screen.findByTestId('results-table');

    expect(screen.queryByTestId('prize-distribution')).not.toBeInTheDocument();
    expect(screen.getByTestId('prize-value')).toHaveTextContent('—');
    expect(screen.getByTestId('conformation-ribbon')).toHaveTextContent('Blue ribbon');
    expect(screen.queryByText(/\b0 EQ/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('prize-summary-card')).not.toBeInTheDocument();
  });

  describe('a conformation show that paid its entry fees out (Q-DESK-1054)', () => {
    const ribbons = ['Blue', 'Red', 'Yellow'];
    const paid = (prizes: number[]): CompetitionResults => ({
      ...RESULTS,
      discipline: 'Conformation',
      showType: 'conformation',
      prizePool: prizes.reduce((sum, prize) => sum + prize, 0),
      totalParticipants: prizes.length,
      results: prizes.map((prizeWon, index) => ({
        ...RESULTS.results[1],
        rank: index + 1,
        horseId: 201 + index,
        isCurrentUser: index === 0,
        prizeWon,
        conformationAward: { ribbon: ribbons[index], titlePoints: 5 },
      })),
    });

    it('shows each place’s ribbon and winnings, the pool, and the player’s own prize', async () => {
      renderModal(paid([150, 90, 60]));
      await screen.findByTestId('results-table');

      const winner = within(screen.getByTestId('result-row-201'));
      expect(winner.getByTestId('conformation-ribbon')).toHaveTextContent('Blue ribbon');
      expect(winner.getByTestId('prize-value')).toHaveTextContent('150 EQ');
      const dist = within(screen.getByTestId('prize-distribution'));
      expect(dist.getByText(/prize pool/i)).toHaveTextContent('300 EQ');
      expect(dist.getByTestId('prize-1st')).toHaveTextContent(/^1st50%150 EQ$/);
      expect(dist.getByTestId('prize-3rd')).toHaveTextContent(/^3rd20%60 EQ$/);
      expect(screen.getByTestId('prize-summary-card')).toBeInTheDocument();
    });

    it('names no 50/30/20 share when a short field split the pool between fewer places', async () => {
      renderModal(paid([125, 75]));
      const dist = within(await screen.findByTestId('prize-distribution'));

      expect(dist.getByTestId('prize-1st')).toHaveTextContent(/^1st125 EQ$/);
      expect(dist.getByTestId('prize-2nd')).toHaveTextContent(/^2nd75 EQ$/);
      expect(dist.getByTestId('prize-3rd')).toHaveTextContent(/^3rd—$/);
    });
  });

  it('shows a loading skeleton while the results are fetched, then the table', async () => {
    renderModal();
    expect(screen.getByRole('status', { name: /loading results/i })).toBeInTheDocument();
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(8);
    await screen.findByTestId('results-table');
    expect(screen.queryByTestId('skeleton-row')).not.toBeInTheDocument();
  });

  it('shows the error state, not an empty table, when the results fail to load', async () => {
    // The default MSW handlers answer show 999 with a 500.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CompetitionResultsModal isOpen onClose={() => {}} competitionId={999} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByTestId('error-state')).toBeInTheDocument();
    expect(screen.queryByTestId('results-table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument();
  });

  it('offers Retry on the error state only when the page passes onRetry', async () => {
    const onRetry = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CompetitionResultsModal
            isOpen
            onClose={() => {}}
            competitionId={999}
            onRetry={onRetry}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('retry-button'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('reports the first view once the player has podium prizes, and not before', async () => {
    const onFirstView = vi.fn();
    renderModal(RESULTS, { onFirstView });
    await screen.findByTestId('prize-summary-card');
    expect(onFirstView).toHaveBeenCalled();
  });

  it('does not report a first view when the player has no podium prize', async () => {
    const onFirstView = vi.fn();
    renderModal(
      {
        ...RESULTS,
        results: RESULTS.results.map((r) => ({ ...r, isCurrentUser: false })),
      },
      { onFirstView }
    );
    await screen.findByTestId('results-table');
    expect(onFirstView).not.toHaveBeenCalled();
  });

  // DESIGN.md: result dialog titles are Basteleur Moonlight (Equoria-spja8).
  it('sets the show name in the ceremonial title voice', async () => {
    renderModal();
    const title = await screen.findByRole('heading', {
      level: 2,
      name: 'TestFixture-Spring Classic',
    });
    expect(title).toHaveClass('type-ceremonial-title');
  });
});
