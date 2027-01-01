/**
 * A stable name is kept exactly as typed (Equoria-h67fe, owner ruling Q-DESK-1265 A), so the
 * page another player sees must show it as letters, never as markup.
 *
 * Real page, router and API client; only the network boundary is stubbed with MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import PublicPlayerProfilePage from '../PublicPlayerProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const typed = '<img src=x onerror=alert(1)>';

describe('PublicPlayerProfilePage: a stable name is words, never markup (Equoria-h67fe)', () => {
  it('shows a stable name that looks like markup as the letters it is', async () => {
    server.use(
      http.get(`${base}/api/v1/users/public/:username`, () =>
        HttpResponse.json({
          success: true,
          data: {
            player: {
              username: 'StarRider',
              stableName: typed,
              bio: null,
              level: 9,
              joinedAt: '2026-01-01T00:00:00.000Z',
              horseCount: 0,
              horses: [],
            },
          },
        })
      )
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { container } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/players/StarRider']}>
          <Routes>
            <Route path="/players/:username" element={<PublicPlayerProfilePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(typed)).toBeInTheDocument();
    expect(screen.getByText(`${typed} · Level 9`)).toBeInTheDocument();
    expect(container.querySelector('img[src="x"]')).toBeNull();
  });
});
