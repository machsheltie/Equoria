/**
 * Home horse cards say nothing about Bad health (Equoria-nzrl2).
 *
 * Old contract (Equoria-2uqdg, decisions q28): each card said "<name> is in bad
 * health and needs to be vetted." (adding "and fed" for Fair or Bad hunger).
 * New contract (Stacey, 2026-12-23): the Fed, Shod, Groomed, Vetted and Can
 * Train marks on the card already show it, so the card neither shows nor
 * announces the sentence. The Next Actions line is unchanged.
 *
 * Real Index page + real providers; MSW only at the HTTP boundary.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import Index from '../Index';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function badHealthHorse(id: number, name: string, feedHealth: string) {
  return {
    id,
    name,
    breed: { id: 1, name: 'Thoroughbred' },
    sex: 'Mare',
    age: 6,
    ageYears: 6,
    healthStatus: 'Excellent',
    vetHealth: 'Bad',
    feedHealth,
    displayedHealth: 'Bad',
  };
}

describe('Home horse card in Bad health (Equoria-nzrl2)', () => {
  it('neither shows nor announces the sentence, and keeps its care marks', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({
          success: true,
          data: [
            badHealthHorse(21, 'Blaze', 'Good'),
            badHealthHorse(22, 'Ember', 'Fair'),
            badHealthHorse(23, 'Willow', 'Bad'),
            { ...badHealthHorse(24, 'Clover', 'Good'), vetHealth: 'Good', displayedHealth: 'Good' },
          ],
        })
      )
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider userOverrides={{ completedOnboarding: false }}>
          <MemoryRouter>
            <Index />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

    await screen.findByTestId('dashboard-horse-card-21');
    for (const id of [21, 22, 23]) {
      const card = within(screen.getByTestId(`dashboard-horse-card-${id}`));
      expect(card.queryByText(/bad health/i)).not.toBeInTheDocument();
      expect(card.queryByRole('status', { name: /bad health/i })).not.toBeInTheDocument();
      expect(card.queryByText(/just arrived/i)).not.toBeInTheDocument();
      for (const mark of ['Fed', 'Shod', 'Groomed', 'Vetted', 'Can Train']) {
        expect(card.getByText(new RegExp(`${mark}$`))).toBeInTheDocument();
      }
    }
    // A horse in Good health still tells its story line.
    expect(
      within(screen.getByTestId('dashboard-horse-card-24')).getByText('Just arrived at the stable')
    ).toBeInTheDocument();
  });
});
