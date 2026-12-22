/**
 * The horse page's Gaits section (Equoria-mz0at.7; Q-DESK-922): gaits are
 * ledger rows, and the section keeps its loading, empty and loaded states.
 * Gait scores run from 0 to 100, so "/ 100" stays.
 *
 * Real GaitsTab and real hooks; MSW at the HTTP boundary only.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import GaitsTab from '../GaitsTab';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function answerGaits(data: unknown) {
  server.use(
    http.get(`${base}/api/v1/horses/:horseId/gaits`, () =>
      HttpResponse.json({ success: true, data })
    )
  );
}

function renderGaits() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <GaitsTab horseId={42} />
    </QueryClientProvider>
  );
}

describe('Gaits section ledger (Equoria-mz0at.7)', () => {
  it('lists the standard and breed gaits as ledger rows', async () => {
    answerGaits({
      gaitScores: {
        walk: 91,
        trot: 72,
        canter: 55,
        gallop: 30,
        gaiting: [{ name: 'Slow Gait', score: 80 }],
      },
    });
    renderGaits();

    const tab = await screen.findByTestId('gaits-tab');
    const rows = within(tab).getAllByRole('listitem');
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual([
      'gait-walk',
      'gait-trot',
      'gait-canter',
      'gait-gallop',
      'gaiting-slow-gait',
    ]);
    expect(rows[0]).toHaveTextContent('Walk');
    expect(screen.getByTestId('gait-walk-score')).toHaveTextContent('91 / 100');
    expect(screen.getByTestId('gaiting-slow-gait')).toHaveTextContent('Slow Gait');
    expect(screen.getByRole('heading', { name: 'Breed-Specific Gaits' })).toBeInTheDocument();
  });

  it('announces that the scores are loading', async () => {
    server.use(
      http.get(`${base}/api/v1/horses/:horseId/gaits`, async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: null });
      })
    );
    renderGaits();

    const loading = await screen.findByRole('status');
    expect(loading).toHaveTextContent('Loading gait scores...');
    expect(screen.getByTestId('gaits-loading')).toContainElement(loading);
  });

  it('says so when the horse has no gait scores', async () => {
    answerGaits(null);
    renderGaits();

    expect(await screen.findByTestId('gaits-no-data')).toHaveTextContent(
      'No gait scores available for this horse.'
    );
  });
});
