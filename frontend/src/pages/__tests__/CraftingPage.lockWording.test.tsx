/**
 * CraftingPage wording (Equoria-wpz2z) — boundary-level, real page, network stubbed (MSW).
 *
 *  - a locked recipe shows the backend's in-world lock text, not a tier that implies an upgrade
 *  - a one-coin shortage reads "1 more EQ"
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const recipe = (id: string, name: string, cost: number, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  description: `${name} description`,
  tier: 0,
  cost,
  materials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 },
  result: id,
  resultName: name,
  resultCategory: 'tack',
  bonus: '+1',
  isCosmetic: false,
  locked: false,
  affordable: true,
  ...extra,
});

function stub(money: number) {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: 'u1', money } } })
    ),
    http.get(`${base}/api/v1/crafting/materials`, () =>
      HttpResponse.json({
        success: true,
        data: {
          workshopTier: 0,
          materials: { leather: 5, cloth: 5, dye: 5, metal: 5, thread: 5 },
        },
      })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      HttpResponse.json({
        success: true,
        data: {
          workshopTier: 0,
          recipes: [
            recipe('bridle', 'Bridle', 100),
            recipe('halter', 'Halter', 50, {
              tier: 2,
              locked: true,
              affordable: false,
              lockReason: 'Not yet available at your workshop',
            }),
          ],
        },
      })
    )
  );
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CraftingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('CraftingPage lock and shortage wording (Equoria-wpz2z)', () => {
  it('shows the in-world lock text for a locked recipe and no tier number', async () => {
    stub(1000);
    renderPage();
    await screen.findByText('Not yet available at your workshop');
    const page = screen.getByTestId('crafting-page');
    expect(page).not.toHaveTextContent(/Requires Leathersmith Workshop Tier/i);
    expect(page).not.toHaveTextContent(/Tier 2/i);
  });

  it('a one-coin shortage reads "1 more EQ"', async () => {
    stub(99);
    renderPage();
    await screen.findByRole('button', { name: 'Craft for 100 EQ' });
    expect(screen.getByText('Need: 1 more EQ')).toBeInTheDocument();
    expect(screen.getByTestId('crafting-page')).not.toHaveTextContent(/more coins?/i);
  });
});
