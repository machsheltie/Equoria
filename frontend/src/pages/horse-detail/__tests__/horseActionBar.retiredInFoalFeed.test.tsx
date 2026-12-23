/**
 * HorseActionBar — Feed for a retired mare in foal (Equoria-7ho8q.6.3).
 *
 * The server feeds a horse of 21 or over while she is in foal, but sends her
 * hunger level as 'retired'. Feed must stay pressable for her; a retired horse
 * that is not in foal keeps the disabled button.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HorseActionBar from '../HorseActionBar';
import type { Horse } from '../HorseDetailPageTypes';

const retiredMare = {
  id: 1,
  name: 'TestFixture-RetiredMare',
  forSale: false,
  lastFedDate: null,
  equippedFeedType: 'basic',
  feedHealth: 'retired',
  inFoalSinceDate: null,
} as unknown as Horse;

function renderBar(horse: Horse) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HorseActionBar
          horse={horse}
          onAssignRider={() => {}}
          onListForSale={() => {}}
          refetch={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('HorseActionBar Feed for a retired mare (Equoria-7ho8q.6.3)', () => {
  it('offers Feed while she is in foal', () => {
    renderBar({ ...retiredMare, inFoalSinceDate: '2026-12-20T17:00:00.000Z' });
    expect(screen.getByTestId('action-feed')).toBeEnabled();
  });

  it('keeps Feed disabled for a retired horse that is not in foal', () => {
    renderBar(retiredMare);
    expect(screen.getByTestId('action-feed')).toBeDisabled();
    expect(screen.getByTestId('action-feed')).toHaveAttribute('title', 'Retired.');
  });
});
