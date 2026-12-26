/**
 * A recipe that scores says what it does (Equoria-bcm6l).
 *
 * The Basic Halter scores in Conformation Shows (owner ruling 2026-12-08,
 * Q-DESK-530), so its recipe shows the server's effect words and never
 * "Cosmetic". Boundary-level: the real page and hooks run; only the network is
 * stubbed (MSW), with the flags and words the server sends.
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const halterWords = '+2 presentation in Conformation Shows';
const bridleWords = '+5 in Dressage shows';

const recipe = (name: string, extra: Record<string, unknown>) => ({
  id: name,
  name,
  description: `${name} description`,
  tier: 0,
  cost: 75,
  materials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 },
  result: name,
  resultName: name,
  resultCategory: 'tack',
  isCosmetic: false,
  locked: false,
  affordable: true,
  ...extra,
});

beforeEach(() => {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: 'u1', money: 1000 } } })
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
            recipe('Basic Halter', { isCosmetic: true, bonus: halterWords }),
            recipe('Cloth Blanket', { isCosmetic: true, comingSoon: true }),
            recipe('Precision Bridle', {
              tier: 2,
              bonus: bridleWords,
              locked: true,
              lockReason: 'Requires Tier II Workshop',
            }),
            recipe('Plain Strap', {}),
          ],
        },
      })
    )
  );
});

/** Everything written on one recipe: the surface around its heading. */
async function recipeCard(name: string) {
  const heading = await screen.findByRole('heading', { name });
  return heading.closest('[data-testid="surface"]') as HTMLElement;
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

describe('CraftingPage effect words (Equoria-bcm6l)', () => {
  it('the Basic Halter shows what it does in shows, and never "Cosmetic"', async () => {
    renderPage();
    const halter = await recipeCard('Basic Halter');
    expect(within(halter).getByText(halterWords)).toHaveClass('leathersmith-recipe__effect');
    expect(screen.getByTestId('crafting-page')).not.toHaveTextContent(/cosmetic/i);
  });

  it('a locked recipe says what it does on its own line too', async () => {
    renderPage();
    const bridle = await recipeCard('Precision Bridle');
    expect(within(bridle).getByText(bridleWords)).toHaveClass('leathersmith-recipe__effect');
  });

  it('a recipe that does not score yet says "Coming soon" and no effect', async () => {
    renderPage();
    const blanket = await recipeCard('Cloth Blanket');
    expect(within(blanket).getByText('Coming soon')).toBeInTheDocument();
    expect(blanket.querySelector('.leathersmith-recipe__effect')).toBeNull();
  });

  it('a recipe with neither leaves no empty effect line', async () => {
    renderPage();
    const strap = await recipeCard('Plain Strap');
    expect(strap.querySelector('.leathersmith-recipe__effect')).toBeNull();
    expect(within(strap).queryByText('Coming soon')).not.toBeInTheDocument();
  });
});
