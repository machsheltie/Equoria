/**
 * Training Grounds words (Equoria-mn7ld). Weekly training raises the horse's
 * score in the discipline trained; the game has no caps or ceilings, so the
 * page claims neither stat gains nor higher limits. Equoria-iuh05: that number
 * is called the training score, as on the Training tab.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import TrainingPage from '../TrainingPage';

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <TrainingPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('TrainingPage words (Equoria-mn7ld)', () => {
  it('says what a session builds, with no stat, potential or ceiling claim', async () => {
    renderPage();
    const page = await screen.findByTestId('training-page');

    expect(page).toHaveTextContent(
      "Each session builds your horse's skill in the discipline you train."
    );
    expect(page).toHaveTextContent('Each horse can train once every 7 days');
    expect(page).toHaveTextContent(
      "Training raises your horse's training score in that discipline"
    );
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
