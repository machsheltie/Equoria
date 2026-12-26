/**
 * The horse page's Prestige (Equoria-2eylq, owner ruling Q-DESK-850 A).
 *
 * The owner sees the horse's Prestige (total, per competition type, the shows
 * that earned it) on the Show Results tab, read from GET /horses/:id/prestige.
 * A visitor sees it too (Q-DESK-918 B, Equoria-2pptw), like Show Results. The real HorseDetailPage at /horses/:id; MSW at the HTTP
 * boundary only.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { mockHorse } from './pageDetail.testHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const prestige = {
  success: true,
  horseId: 1,
  total: 16,
  byType: [{ showType: 'ridden', discipline: 'Dressage', prestige: 16 }],
  shows: [
    {
      showId: 7,
      showName: 'Lantern Cup',
      showType: 'ridden',
      discipline: 'Dressage',
      placement: 1,
      prestigeAwarded: 16,
      settledAt: '2026-12-22T12:00:00.000Z',
    },
  ],
};

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('the horse page Prestige', () => {
  it("the owner's Show Results tab shows the horse's Prestige", async () => {
    server.use(
      http.get(`${base}/api/v1/horses/:id`, () =>
        HttpResponse.json({ success: true, data: mockHorse })
      ),
      http.get(`${base}/api/v1/horses/:id/prestige`, () => HttpResponse.json(prestige))
    );
    renderAt('/horses/1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Show Results' }));

    const panel = within(await screen.findByRole('tabpanel', { name: 'Show Results' }));
    expect(await panel.findByText(/Prestige earned in all/)).toBeInTheDocument();
    expect(panel.getByRole('list', { name: 'Shows that earned Prestige' })).toHaveTextContent(
      'Lantern Cup'
    );
  });

  it('a retired horse without Prestige is not told how to earn it (Equoria-jyf8c.6)', async () => {
    server.use(
      http.get(`${base}/api/v1/horses/:id`, () =>
        HttpResponse.json({ success: true, data: { ...mockHorse, age: 22, ageYears: 22 } })
      ),
      http.get(`${base}/api/v1/horses/:id/prestige`, () =>
        HttpResponse.json({ success: true, horseId: 1, total: 0, byType: [], shows: [] })
      )
    );
    renderAt('/horses/1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Show Results' }));

    const panel = within(await screen.findByRole('tabpanel', { name: 'Show Results' }));
    expect(
      await panel.findByText('This horse earned no Prestige in its show years.')
    ).toBeInTheDocument();
  });

  it("a visitor sees the horse's Prestige on the Show Results tab", async () => {
    server.use(
      http.get(`${base}/api/v1/horses/:id`, () =>
        HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 })
      ),
      http.get(`${base}/api/v1/horses/:id/visit`, () =>
        HttpResponse.json({
          success: true,
          data: {
            id: 99,
            name: 'Moonrise Sonata',
            breed: 'Friesian',
            sex: 'Stallion',
            age: 7,
            stats: {},
            disciplineScores: {},
            showRecord: { wins: 0, secondPlaces: 0, thirdPlaces: 0, winnings: 0, points: 0 },
            careTeam: { trainer: null, groom: null, rider: null },
            revealedTraits: { positive: [], negative: [] },
            traitDiscovery: { positive: [], negative: [], dormant: [], hiddenCount: 0 },
            offspring: [],
            sire: null,
            dam: null,
            owner: { username: 'Alder Hollow' },
            isOwn: false,
            stud: { mode: 'private', fee: 0 },
            forSale: false,
            salePrice: null,
          },
        })
      ),
      http.get(`${base}/api/v1/horses/:id/visit/show-results`, () =>
        HttpResponse.json({ success: true, data: [], pagination: {} })
      ),
      http.get(`${base}/api/v1/horses/:id/prestige`, () => {
        return HttpResponse.json(prestige);
      })
    );
    renderAt('/horses/99');
    await userEvent.click(await screen.findByRole('tab', { name: 'Show Results' }));
    const panel = within(await screen.findByRole('tabpanel', { name: 'Show Results' }));
    expect(await panel.findByText(/Prestige earned in all/)).toBeInTheDocument();
    expect(panel.getByRole('list', { name: 'Shows that earned Prestige' })).toHaveTextContent(
      'Lantern Cup'
    );
    expect(await panel.findByText('No shows entered yet')).toBeInTheDocument();
  });
});
