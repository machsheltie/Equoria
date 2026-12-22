/**
 * No player-facing result reads "0 EQ" where nothing could be won (Equoria-aw2wp).
 * Every surface that prints a show's prize, given a prize of nothing.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import PrizeTransactionRow, { type PrizeTransaction } from '../PrizeTransactionRow';
import CompetitionCard from '../CompetitionCard';
import CompetitionDetailModal from '../CompetitionDetailModal';
import CompetitionResultsModal from '../CompetitionResultsModal';
import PrizeSummaryCard from '../PrizeSummaryCard';
import LeaderboardHorseDetailModal from '@/components/leaderboard/LeaderboardHorseDetailModal';

const zeroEq = /(^|[^\d,])0 EQ/;
const pageText = () => document.body.textContent ?? '';

const transaction: PrizeTransaction = {
  transactionId: 't1',
  date: '2026-12-01',
  competitionId: 4,
  competitionName: 'Free Conformation Show',
  horseId: 9,
  horseName: 'Lantern Moth',
  discipline: 'conformation',
  placement: 1,
  prizeMoney: 0,
  claimed: true,
};

const show = {
  id: 4,
  name: 'Free Show',
  discipline: 'Dressage',
  date: '2026-12-01T12:00:00Z',
  prizePool: 0,
  entryFee: 0,
};

describe('a prize of nothing is never printed as 0 EQ (Equoria-aw2wp)', () => {
  it.each(['table', 'card'] as const)('Prize History, %s layout', (layout) => {
    const row = <PrizeTransactionRow transaction={transaction} layout={layout} />;
    render(
      layout === 'table' ? (
        <table>
          <tbody>{row}</tbody>
        </table>
      ) : (
        row
      )
    );
    expect(pageText()).not.toMatch(zeroEq);
    expect(
      within(screen.getByTestId('prize-money')).getByRole('img', { name: 'no prize' })
    ).toBeInTheDocument();
  });

  it('a placing with Horse Points and no prize keeps its card, with no amount', () => {
    render(
      <PrizeSummaryCard
        competitionId={4}
        competitionName="Free Show"
        date="2026-12-01"
        isExpanded
        prizes={[
          {
            horseId: 9,
            horseName: 'Lantern Moth',
            placement: 1,
            prizeMoney: 0,
            horsePointsAwarded: 10,
          },
        ]}
      />
    );
    expect(pageText()).not.toMatch(zeroEq);
    expect(screen.getByTestId('prize-summary-card')).toHaveTextContent('10');
    expect(screen.getAllByRole('img', { name: 'no prize' })).toHaveLength(2);
  });

  it('the open-show card says there is no prize', () => {
    render(<CompetitionCard competition={show} onClick={() => {}} />);
    expect(pageText()).not.toMatch(zeroEq);
    expect(pageText()).toContain('Prize: None');
  });

  it('the show window says there is no prize, and the entry is still free', () => {
    render(
      <CompetitionDetailModal
        isOpen
        onClose={() => {}}
        competition={{ ...show, description: '' }}
      />
    );
    expect(pageText()).not.toMatch(zeroEq);
    expect(screen.getAllByText('None').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Free')).toHaveLength(1);
  });

  it("the leaderboard horse window's recent results", () => {
    render(
      <MemoryRouter>
        <LeaderboardHorseDetailModal
          isOpen
          onClose={() => {}}
          horseData={{
            horseId: 9,
            horseName: 'Lantern Moth',
            breed: 'Arabian',
            age: 4,
            sex: 'Mare',
            stats: {
              speed: 1,
              stamina: 1,
              agility: 1,
              balance: 1,
              strength: 1,
              precision: 1,
              intelligence: 1,
              flexibility: 1,
              obedience: 1,
              focus: 1,
            },
            competitionHistory: {
              total: 1,
              wins: 1,
              top3Finishes: 1,
              winRate: 100,
              totalPrizeMoney: 250,
              recentCompetitions: [
                {
                  competitionId: 4,
                  competitionName: 'Free Show',
                  discipline: 'Dressage',
                  date: '2026-12-01',
                  rank: 1,
                  totalParticipants: 1,
                  prizeWon: 0,
                },
              ],
            },
            owner: { ownerId: 'u1', ownerName: 'Alice' },
            achievements: [],
          }}
        />
      </MemoryRouter>
    );
    expect(pageText()).not.toMatch(zeroEq);
    expect(screen.getByRole('img', { name: 'no prize' })).toBeInTheDocument();
  });

  it('a ridden show with no prize: no pool, no prize card, no amount', async () => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:3000';
    server.use(
      http.get(`${apiBase}/api/v1/competition/show/4/results`, () =>
        HttpResponse.json({
          success: true,
          showId: 4,
          count: 1,
          show: {
            id: 4,
            name: 'Free Show',
            discipline: 'Dressage',
            showType: 'ridden',
            status: 'completed',
            scheduledRunDate: '2026-12-01T12:00:00Z',
            executedAt: '2026-12-01T12:00:00Z',
            prize: 0,
          },
          results: [
            {
              resultId: 1,
              horseId: 9,
              horseName: 'Lantern Moth',
              ownerName: 'You',
              isViewerEntry: true,
              isViewerHorse: true,
              placement: 1,
              score: 90,
              prizeWon: 0,
              runDate: '2026-12-01T12:00:00Z',
              horsePointsAwarded: null,
              statGain: null,
              conformationAward: null,
            },
          ],
        })
      )
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <CompetitionResultsModal isOpen onClose={() => {}} competitionId={4} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByTestId('results-table');
    expect(pageText()).not.toMatch(zeroEq);
    expect(screen.queryByTestId('prize-distribution')).not.toBeInTheDocument();
    expect(screen.queryByTestId('prize-summary-card')).not.toBeInTheDocument();
  });
});
