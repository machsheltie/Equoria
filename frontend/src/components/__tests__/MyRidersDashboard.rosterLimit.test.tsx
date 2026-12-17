/**
 * MyRidersDashboard — the rider limit comes from the server (Equoria-3lejp).
 *
 * The page always drew 5 slots while the server limits riders to 2-6 by stable level and
 * refuses a hire above it. The page now shows GET /api/v1/riders/roster-cap, the number the
 * hire path enforces, and never a number of its own (the trainer page does the same,
 * Equoria-asmsy).
 *
 * Real hooks and api-client; only the network boundary is stubbed (MSW).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import { server } from '@/test/msw/server';
import MyRidersDashboard from '../rider/MyRidersDashboard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'test-user-rider-cap';

const oneRider = [
  {
    id: 501,
    name: 'Ada Vane',
    firstName: 'Ada',
    lastName: 'Vane',
    personality: 'methodical',
    experience: 300,
    starLevel: 'novice',
    weeklyRate: 120,
    careerWeeks: 20,
    totalWins: 4,
    totalCompetitions: 12,
    prestige: 30,
    isActive: true,
    retired: false,
    bio: 'Steady in the saddle.',
    hiredDate: '2026-01-01T00:00:00Z',
  },
];

function serve(rosterCapResponse: () => Response) {
  server.use(
    http.get(`${base}/api/v1/riders/user/${userId}`, () => HttpResponse.json(oneRider)),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([])),
    http.get(`${base}/api/v1/riders/roster-cap`, rosterCapResponse)
  );
}

function renderDashboard() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <MyRidersDashboard userId={userId} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

describe('MyRidersDashboard — rider limit', () => {
  it("shows the server's limit, not a fixed five", async () => {
    serve(() =>
      HttpResponse.json({
        success: true,
        data: { rosterCap: 2, stableLevel: 1, activeRiders: 1 },
      })
    );
    renderDashboard();

    expect(await screen.findByText('Ada Vane')).toBeInTheDocument();
    expect(await screen.findByText('2')).toBeInTheDocument();
    expect(screen.getByTestId('rider-slot-cap')).toHaveTextContent('2');
    expect(screen.getByText(/rider slots used/i).textContent).toMatch(/1\s+of\s+2\s+rider/);
  });

  it('draws as many slot dots as the server limit', async () => {
    serve(() =>
      HttpResponse.json({
        success: true,
        data: { rosterCap: 6, stableLevel: 5, activeRiders: 1 },
      })
    );
    const { container } = renderDashboard();

    expect(await screen.findByText('6')).toBeInTheDocument();
    expect(screen.getByTestId('rider-slot-cap')).toHaveTextContent('6');
    expect(container.querySelectorAll('.rounded-full.w-2\\.5')).toHaveLength(6);
  });

  it('shows a dash, never a made-up number, when the limit cannot be read', async () => {
    serve(() => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 }));
    renderDashboard();

    const cap = await screen.findByTestId('rider-slot-cap');
    expect(cap).toHaveTextContent('—');
    expect(cap).not.toHaveTextContent('5');
  });
});
