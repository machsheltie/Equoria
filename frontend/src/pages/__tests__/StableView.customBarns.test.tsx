import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <StableView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Stable custom barn rail', () => {
  beforeEach(() => {
    localStorage.clear();
    server.use(
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({
          success: true,
          data: {
            slots: 3,
            horses: [
              { id: 1, name: 'Storm Runner', customBarnId: 20, automaticCategory: 'stallions' },
              { id: 2, name: 'Midnight Dream', customBarnId: 21, automaticCategory: 'mares' },
            ],
            barns: [
              {
                id: 20,
                name: 'Sales Prospects',
                isActive: false,
                horses: [{ id: 1, name: 'Storm Runner' }],
              },
              {
                id: 21,
                name: 'Show String',
                isActive: true,
                horses: [{ id: 2, name: 'Midnight Dream' }],
              },
            ],
          },
        })
      )
    );
  });

  it('adds private custom barns without removing horses from their automatic tabs', async () => {
    const user = userEvent.setup();
    renderPage();

    const showBarn = await screen.findByRole('button', { name: /Show String.*Active/i });
    await user.click(showBarn);
    expect(screen.getAllByText('Midnight Dream')).toHaveLength(2);
    expect(screen.getAllByText('Storm Runner')).toHaveLength(1);

    await user.click(screen.getByRole('tab', { name: /Mares/i }));
    expect(screen.getAllByText('Midnight Dream')).toHaveLength(2);
  });

  it('shows the reusable slot count and one-horse move controls', async () => {
    renderPage();
    expect(await screen.findByText('2 of 3 barn slots in use')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create barn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move horse' })).toBeInTheDocument();
  });

  it("names the player's own barn when it is empty, never its code (Equoria-y79hd)", async () => {
    server.use(
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({
          success: true,
          data: {
            slots: 3,
            horses: [],
            barns: [{ id: 12, name: 'Moonlit Broodmares', isActive: false, horses: [] }],
          },
        })
      )
    );
    const user = userEvent.setup();
    const { container } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Moonlit Broodmares' }));

    expect(await screen.findByText('No horses in Moonlit Broodmares yet')).toBeInTheDocument();
    expect(screen.getByText('You have no horses in this barn yet.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/custom:|\b12\b/);

    // The built-in barns keep their own words.
    await user.click(screen.getByRole('tab', { name: 'Colts' }));
    expect(screen.getByText('No colts yet')).toBeInTheDocument();
    expect(screen.getByText('You have no horses in this category yet.')).toBeInTheDocument();
  });
});
