/**
 * Rider and trainer "Select a Horse to Assign" pickers — Back closes the
 * picker before leaving the page (Equoria-j37s6, owner ruling Q-DESK-843 A).
 * Real jsdom history, real hooks through MSW, real router.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, useLocation } from 'react-router';
import { server } from '@/test/msw/server';
import MyTrainersDashboard from '../trainer/MyTrainersDashboard';
import MyRidersDashboard from '../rider/MyRidersDashboard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const uid = 'user-j37s6';

const oneTrainer = [
  {
    id: 10,
    firstName: 'Alice',
    lastName: 'Thornton',
    name: 'Alice Thornton',
    starLevel: 'expert',
    personality: 'focused',
    speciality: 'Dressage',
    sessionRate: 150,
    experience: 8,
    level: 5,
    careerWeeks: 12,
    retired: false,
  },
];
const oneRider = [
  {
    id: 501,
    name: 'Ada Vane',
    firstName: 'Ada',
    lastName: 'Vane',
    skillLevel: 'experienced',
    personality: 'methodical',
    experience: 300,
    level: 3,
    weeklyRate: 120,
    careerWeeks: 20,
    totalWins: 4,
    totalCompetitions: 12,
    prestige: 30,
    isActive: true,
    retired: false,
    assignedHorseId: null,
    bio: 'Steady in the saddle.',
    hiredDate: '2026-01-01T00:00:00Z',
  },
];

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 30));
  });
};

const cases = [
  {
    label: 'MyTrainersDashboard',
    assignLabel: /assign trainer/i,
    node: <MyTrainersDashboard userId={uid} />,
    handlers: () => [
      http.get(`${base}/api/v1/trainers/user/${uid}`, () => HttpResponse.json(oneTrainer)),
      http.get(`${base}/api/v1/trainers/assignments`, () => HttpResponse.json([])),
    ],
  },
  {
    label: 'MyRidersDashboard',
    assignLabel: /assign to horse/i,
    node: <MyRidersDashboard userId={uid} onBrowseMarketplace={() => {}} />,
    handlers: () => [
      http.get(`${base}/api/v1/riders/user/${uid}`, () => HttpResponse.json(oneRider)),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([])),
    ],
  },
];

afterEach(() => window.history.replaceState(null, '', '/'));

describe.each(cases)('$label — Back closes the horse picker', ({ node, handlers, assignLabel }) => {
  it('Back closes the picker and the page stays put', async () => {
    window.history.replaceState(null, '', '/stable?tab=staff');
    server.use(...handlers());
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <Where />
          {node}
        </BrowserRouter>
      </QueryClientProvider>
    );
    await user.click(await screen.findByRole('button', { name: assignLabel }));
    expect(await screen.findByTestId('horse-picker-modal')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry
      ).toBeTruthy()
    );

    await goBack();

    await waitFor(() => expect(screen.queryByTestId('horse-picker-modal')).not.toBeInTheDocument());
    expect(window.location.pathname + window.location.search).toBe('/stable?tab=staff');
    expect(screen.getByTestId('where')).toHaveTextContent('/stable?tab=staff');
  });
});
