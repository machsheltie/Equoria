/**
 * Home horse card shows no legacy `trait` column (Equoria-icfnx).
 *
 * GET /api/v1/horses used to send the row's old single `trait` column (it no
 * longer does, Equoria-bi5p9; a stale row must still print nothing), which
 * nothing in the game writes any more; older rows carry migration-rewritten
 * stored ids such as 'brave'. Players never see a raw code name (owner ruling
 * 2026-10-23) and a trait is shown only once revealed (owner ruling
 * 2026-10-19), which the Genetics tab already owns. The card prints nothing
 * from that column.
 *
 * Real Index page + real providers; MSW only at the HTTP boundary.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import Index from '../Index';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

describe('Home horse card legacy trait column (Equoria-icfnx)', () => {
  it('prints no raw trait code name for a horse whose row carries trait: brave', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 31,
              name: 'Moonflower',
              breed: { id: 1, name: 'Thoroughbred' },
              sex: 'Mare',
              age: 6,
              ageYears: 6,
              healthStatus: 'Excellent',
              trait: 'brave',
            },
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

    const card = await screen.findByTestId('dashboard-horse-card-31');
    expect(card).toHaveTextContent('Moonflower');
    expect(card.textContent ?? '').not.toMatch(/brave/i);
  });
});
