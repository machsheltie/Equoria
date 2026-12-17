/**
 * HorseMarketplacePage — the Browse search lives in the page link
 * (Equoria-j37s6, owner ruling Q-DESK-843 A). Real router, real page, MSW at the
 * network boundary.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import HorseMarketplacePage from '../HorseMarketplacePage';
import React from 'react';

const captured: URLSearchParams[] = [];

function Where() {
  const l = useLocation();
  return <span data-testid="url">{l.pathname + l.search}</span>;
}

function renderAt(entry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <HorseMarketplacePage />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Marketplace search survives a refresh (Equoria-j37s6)', () => {
  beforeEach(() => {
    captured.length = 0;
    server.use(
      http.get('*/api/v1/auth/profile', () =>
        HttpResponse.json({ status: 'success', data: { user: { id: 1, money: 1000 } } })
      ),
      http.get('*/api/v1/breeds', () => HttpResponse.json({ success: true, data: [], count: 0 })),
      http.get('*/api/v1/marketplace/search', ({ request }) => {
        captured.push(new URL(request.url).searchParams);
        return HttpResponse.json({
          success: true,
          data: { horses: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 } },
        });
      })
    );
  });

  it('a link with a search reopens it: input filled and the server asked for it', async () => {
    renderAt('/marketplace?name=Storm&forSale=0');
    const input = await screen.findByLabelText(/search horses by name/i);
    expect(input).toHaveValue('Storm');
    await waitFor(() => {
      const last = captured[captured.length - 1];
      expect(last?.get('name')).toBe('Storm');
      expect(last?.get('forSale')).toBe('false');
    });
  });

  it('typing a name writes it to the page link', async () => {
    const user = userEvent.setup();
    renderAt('/marketplace');
    await user.type(await screen.findByLabelText(/search horses by name/i), 'Dawn');
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('name=Dawn'));
  });
});
