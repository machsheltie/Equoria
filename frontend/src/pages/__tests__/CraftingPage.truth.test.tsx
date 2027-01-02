/**
 * CraftingPage tells the truth (Equoria-2enlz; owner rulings q38 and 2026-10-26).
 *
 * Boundary-level: the real page and hooks run; only the network is stubbed (MSW).
 *  - no claim of material sources or a workshop upgrade that do not exist
 *  - a recipe with the materials but too few coins is not ready
 *  - a craft is one click with the coin cost on the button, no confirm step
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const recipe = (id: string, name: string, cost: number) => ({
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
});

function stub(money: number, craftCalls: string[] = []) {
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
          recipes: [recipe('bridle', 'Bridle', 100), recipe('saddle', 'Saddle', 500)],
        },
      })
    ),
    http.post(`${base}/api/v1/crafting/craft`, async ({ request }) => {
      craftCalls.push(JSON.stringify(await request.json()));
      return HttpResponse.json({ success: false, message: 'stop' }, { status: 400 });
    })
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

describe('CraftingPage tells the truth (Equoria-2enlz)', () => {
  it('claims no login, placement or weekly-task materials and no workshop upgrade', async () => {
    stub(1000);
    renderPage();
    await screen.findByText('Material Stockpile');
    const page = screen.getByTestId('crafting-page');
    expect(page).not.toHaveTextContent(/login bonus/i);
    expect(page).not.toHaveTextContent(/competition placements/i);
    expect(page).not.toHaveTextContent(/weekly\s+stable tasks/i);
    expect(page).not.toHaveTextContent(/upgrade/i);
    expect(page).toHaveTextContent(/supply that came with your stable/i);
  });

  it('a recipe with the materials but too few coins is not ready', async () => {
    stub(300);
    renderPage();
    const saddle = await screen.findByRole('button', { name: 'Craft for 500 EQ' });
    expect(saddle).toBeDisabled();
    expect(screen.getByText('Need: 200 more EQ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Craft for 100 EQ' })).toBeEnabled();
  });

  it('crafts in one click with the cost on the button and no confirm step', async () => {
    const calls: string[] = [];
    stub(1000, calls);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Craft for 100 EQ' }));
    await screen.findByRole('alert');
    expect(calls).toEqual([JSON.stringify({ recipeId: 'bridle' })]);
    expect(screen.queryByRole('button', { name: /confirm/i })).not.toBeInTheDocument();
  });
});

describe('CraftingPage title (Equoria-3yjf3)', () => {
  it('is set in the announcer lettering of a place in the game world', async () => {
    stub(1000);
    renderPage();
    const title = await screen.findByRole('heading', { level: 1, name: 'Leathersmith Workshop' });

    expect(title).toHaveClass('type-announcer-title');
  });
});
