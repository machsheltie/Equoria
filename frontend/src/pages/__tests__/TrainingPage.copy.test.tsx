/**
 * Training Grounds words (Equoria-mn7ld). Weekly training raises the horse's
 * score in the discipline trained; the game has no caps or ceilings, so the
 * page claims neither stat gains nor higher limits. Equoria-iuh05: that number
 * is called the training score, as on the Training tab.
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { base, ok, serveSheet, sheet } from '@/components/training/grounds/__tests__/fixtures';
import TrainingPage from '../TrainingPage';

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/training?horseId=1&group=ready']}>
          <TrainingPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  serveSheet(() => sheet());
  server.use(
    http.get(`${base}/api/v1/training-grounds`, () =>
      ok({
        counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 0 },
        total: 0,
        page: 1,
        totalPages: 1,
        horses: [],
      })
    )
  );
});

describe('TrainingPage words (Equoria-mn7ld)', () => {
  it('says when a horse can train, with no stat, potential or ceiling claim', async () => {
    renderPage();
    const page = await screen.findByTestId('training-page');
    expect(await screen.findByText('One session every 7 days')).toBeInTheDocument();

    expect(page).not.toHaveTextContent('About the Training Grounds');
    expect(page.textContent).not.toMatch(/potential|ceiling|primary stats|stat stacking/i);
  });
});

describe('TrainingPage title (Equoria-vmr27)', () => {
  it('is set in the announcer lettering of a place in the game world', async () => {
    renderPage();
    const title = await screen.findByRole('heading', { level: 1, name: 'Training Grounds' });

    expect(title).toHaveClass('type-announcer-title');
  });
});
