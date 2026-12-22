/**
 * What the player reads of a Conformation Show's age classes (Equoria-ywt9y.2; owner
 * rulings Q-DESK-880, 991 and 1058), and no "0 EQ" where nothing could be won
 * (Equoria-aw2wp).
 *
 * Real components, hooks and api client; only the network is stubbed (MSW). Every class
 * name comes from the server's answer: the browser holds no list of them.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationEntryModal from '../ConformationEntryModal';
import CompetitionResultsModal from '../CompetitionResultsModal';
import CompetitionResultsList from '../CompetitionResultsList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const showId = 101;

function renderWith(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('the entry window names the class before the fee is paid', () => {
  const eligible = {
    horseId: 7,
    horseName: 'Moonflower',
    eligible: true,
    errors: [] as string[],
    warnings: [] as string[],
    ageClass: 'Veterans' as string | null,
    movesUpAtAge: null as number | null,
    groomAssigned: true,
  };

  /** Answers like the server: the show-night class only when the show is named. */
  function stubEligibility(data: Partial<typeof eligible>, todayClass = 'class of today') {
    server.use(
      http.get(`${base}/api/v1/competition/conformation/eligibility/7`, ({ request }) => {
        const named = new URL(request.url).searchParams.get('showId') === String(showId);
        const body = { ...eligible, ...data };
        return HttpResponse.json({
          success: true,
          data: named ? body : { ...body, ageClass: todayClass, movesUpAtAge: null },
        });
      }),
      http.get(`${base}/api/v1/grooms/user/:userId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2 }],
        })
      )
    );
  }
  const openWindow = () =>
    renderWith(
      <ConformationEntryModal
        isOpen
        onClose={() => undefined}
        show={{ id: showId, name: 'Midwinter Conformation Show', entryFee: 100 }}
        horse={{ id: 7, name: 'Moonflower', sex: 'Mare' }}
      />
    );
  const chooseGroom = async () => {
    await screen.findByRole('option', { name: /mara quill/i });
    await userEvent.selectOptions(screen.getByLabelText('Groom'), '3');
  };

  it('says the class of the show night, not of today', async () => {
    stubEligibility({});
    openWindow();
    expect(await screen.findByTestId('conformation-class')).toHaveTextContent(
      /^Moonflower will show with the Veterans\.$/
    );
    expect(screen.queryByText(/class of today/)).not.toBeInTheDocument();
  });

  it('says so when a birthday moves the horse up', async () => {
    stubEligibility({ movesUpAtAge: 15 });
    openWindow();
    expect(await screen.findByTestId('conformation-class')).toHaveTextContent(
      /^Moonflower turns 15 by show night and will show with the Veterans\.$/
    );
  });

  it('a horse over 20 gets the reason and no empty class line', async () => {
    stubEligibility({
      eligible: false,
      ageClass: null,
      errors: ['Horses over 20 years old cannot compete'],
    });
    openWindow();
    expect(await screen.findByText('Horses over 20 years old cannot compete')).toBeInTheDocument();
    expect(screen.queryByTestId('conformation-class')).not.toBeInTheDocument();
    expect(screen.queryByText(/class/i)).not.toBeInTheDocument();
    await chooseGroom();
    expect(screen.getByTestId('conformation-entry-submit')).toBeDisabled();
  });

  // Changed wording (review of Equoria-ywt9y.2): the server says it once, in the player's
  // words, and the window adds no second line of its own.
  it('says once when no groom is assigned to the horse', async () => {
    stubEligibility({
      eligible: false,
      ageClass: null,
      groomAssigned: false,
      errors: ['No groom is assigned to Moonflower yet.'],
    });
    openWindow();
    await screen.findByText('No groom is assigned to Moonflower yet.');
    expect(screen.getAllByText(/groom is assigned|groom are required/i)).toHaveLength(1);
  });

  it('takes no fee until the class is known, and lets the player ask again', async () => {
    server.use(
      http.get(`${base}/api/v1/competition/conformation/eligibility/7`, () =>
        HttpResponse.json({ success: false, message: 'x' }, { status: 500 })
      ),
      http.get(`${base}/api/v1/grooms/user/:userId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2 }],
        })
      )
    );
    openWindow();
    const again = await screen.findByRole('button', { name: 'Try again' });
    await chooseGroom();
    expect(screen.getByTestId('conformation-entry-submit')).toBeDisabled();

    stubEligibility({});
    await userEvent.click(again);
    expect(await screen.findByTestId('conformation-class')).toHaveTextContent('Veterans');
    await waitFor(() => expect(screen.getByTestId('conformation-entry-submit')).toBeEnabled());
  });
});

describe('the results window', () => {
  type Row = [
    name: string,
    place: number | null,
    score: number,
    prize: number | null,
    ageClass?: string,
  ];
  function stubResults(rows: Row[], show: { showType?: string; prize?: number } = {}) {
    const { showType = 'conformation', prize = 0 } = show;
    server.use(
      http.get('*/api/v1/competition/show/:id/results', () =>
        HttpResponse.json({
          success: true,
          showId,
          count: rows.length,
          show: {
            id: showId,
            name: 'Midwinter Conformation Show',
            discipline: showType === 'conformation' ? 'Conformation' : 'Dressage',
            showType,
            status: 'completed',
            scheduledRunDate: null,
            executedAt: '2026-12-22T08:00:00Z',
            prize,
          },
          results: rows.map(([horseName, placement, score, prizeWon, ageClass], i) => ({
            resultId: i + 1,
            horseId: i + 1,
            horseName,
            ownerName: 'Rowan',
            isViewerEntry: false,
            isViewerHorse: false,
            placement,
            score,
            prizeWon,
            runDate: '2026-12-22T08:00:00Z',
            horsePointsAwarded: 1,
            statGain: null,
            conformationAward:
              showType === 'conformation' && placement !== null
                ? { ribbon: 'Blue', titlePoints: 1, ...(ageClass ? { ageClass } : {}) }
                : null,
          })),
        })
      )
    );
  }
  const openResults = async () => {
    renderWith(<CompetitionResultsModal isOpen onClose={() => undefined} competitionId={showId} />);
    return screen.findByTestId('results-table');
  };
  const headings = () => screen.queryAllByRole('rowheader').map((h) => h.textContent);
  /** Horse names under each heading, top to bottom. */
  const grouped = (table: HTMLElement) =>
    [...table.querySelectorAll('tbody')].map((body) => [
      within(body).queryByRole('rowheader')?.textContent ?? null,
      within(body)
        .getAllByTestId('horse-name')
        .map((n) => n.textContent),
    ]);

  const classed: Row[] = [
    ['Little Comet', 1, 69, 100, 'Foals and Yearlings'],
    ['Harrow Bell', 1, 82, 200, 'Adults'],
    ['Starling', 2, 77, 120, 'Adults'],
    ['Kestrel Dawn', 3, 60, 80, 'Adults'],
    ['Quiet Ember', 4, 55, 0, 'Adults'],
    ['Silver Thistle', 1, 83, 100, 'Veterans'],
  ];

  it('lists each class under its name, with its own first', async () => {
    stubResults(classed, { prize: 600 });
    const table = await openResults();
    expect(grouped(table)).toEqual([
      ['Foals and Yearlings', ['Little Comet']],
      ['Adults', ['Harrow Bell', 'Starling', 'Kestrel Dawn', 'Quiet Ember']],
      ['Veterans', ['Silver Thistle']],
    ]);
  });

  it('sorts inside the classes and never mixes them', async () => {
    stubResults(classed, { prize: 600 });
    const table = await openResults();
    await userEvent.click(screen.getByTestId('sort-by-score'));
    await userEvent.click(screen.getByTestId('sort-by-score'));
    expect(grouped(table)).toEqual([
      ['Foals and Yearlings', ['Little Comet']],
      ['Adults', ['Quiet Ember', 'Kestrel Dawn', 'Starling', 'Harrow Bell']],
      ['Veterans', ['Silver Thistle']],
    ]);
  });

  it('shows the whole pool without a 1st, 2nd and 3rd taken from different classes', async () => {
    stubResults(classed, { prize: 600 });
    await openResults();
    const pool = screen.getByTestId('prize-distribution');
    expect(pool).toHaveTextContent('600 EQ');
    expect(pool).toHaveTextContent('Each class shares out the entry fees of its own horses.');
    expect(within(pool).queryByTestId('prize-1st')).not.toBeInTheDocument();
  });

  it('puts a withdrawn horse after the classes', async () => {
    stubResults([...classed, ['Marsh Wren', null, 0, null]], { prize: 600 });
    const table = await openResults();
    expect(grouped(table).at(-1)).toEqual(['Withdrawn', ['Marsh Wren']]);
  });

  it('shows results from before there were classes as one list with no heading', async () => {
    stubResults([
      ['Silver Thistle', 1, 83, null],
      ['Harrow Bell', 2, 82, null],
    ]);
    const table = await openResults();
    expect(headings()).toEqual([]);
    expect(grouped(table)).toEqual([[null, ['Silver Thistle', 'Harrow Bell']]]);
  });

  it.each([
    ['a paid conformation show', 'conformation', 0],
    ['a free conformation show', 'conformation', null],
    ['a ridden show', 'ridden', 0],
  ])('fourth place in %s says no prize, never 0 EQ', async (_label, showType, prize) => {
    stubResults([['Quiet Ember', 4, 55, prize]], { showType, prize: 600 });
    await openResults();
    const cell = screen.getByTestId('prize-value');
    expect(cell).not.toHaveTextContent('0 EQ');
    expect(within(cell).getByLabelText('no prize')).toBeInTheDocument();
  });
});

describe('My Results cards', () => {
  const card = (row: Record<string, unknown>) =>
    render(
      <CompetitionResultsList
        onResultClick={() => undefined}
        results={[
          {
            competitionId: 9,
            competitionName: 'Midwinter Conformation Show',
            discipline: 'conformation',
            date: '2026-12-22T08:00:00.000Z',
            totalParticipants: 11,
            prizePool: 0,
            userResults: [
              {
                horseId: 1,
                horseName: 'Silver Thistle',
                rank: 1,
                ageClass: null,
                fieldSize: 11,
                score: 83,
                prizeWon: 0,
                horsePointsAwarded: 10,
                ...row,
              },
            ],
          },
        ]}
      />
    );

  it('names the class and counts it, not the show', () => {
    card({ ageClass: 'Veterans', fieldSize: 1, prizeWon: 100 });
    expect(screen.getByTestId('result-class')).toHaveTextContent(/^Veterans, 1 in class$/);
    expect(screen.getByTestId('result-card')).toHaveTextContent('100 EQ');
  });

  it('shows no class line for a result without one, and no 0 EQ for a show that paid nothing', () => {
    card({});
    expect(screen.queryByTestId('result-class')).not.toBeInTheDocument();
    expect(screen.getByTestId('result-card')).not.toHaveTextContent('EQ');
  });
});
