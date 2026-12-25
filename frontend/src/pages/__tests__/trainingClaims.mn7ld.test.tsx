/**
 * No screen claims training raises stats or that a trainer adds to a session
 * (Equoria-mn7ld; owner rulings 2026-10-19 and 2026-10-23: a session adds a flat +5
 * to the discipline score, whatever the trainer). Real pages, providers and hooks;
 * only the network is stubbed.
 */

import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { FirstVisitCard } from '../stable/FirstVisitCard';
import WorldHubPage from '../WorldHubPage';
import TrainersPage from '../TrainersPage';
import TrainerPage from '../TrainerPage';
import { getTrainerPersonalityInfo } from '@/components/trainer/TrainerPersonalityBadge';

function renderAt(ui: React.ReactElement, path = '/', route = '/') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={ui} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const noTrainers = () => [
  http.get('*/api/v1/trainers/user/:userId', () => HttpResponse.json({ success: true, data: [] })),
  http.get('*/api/v1/trainers/assignments', () => HttpResponse.json({ success: true, data: [] })),
];

describe('training and trainer words (Equoria-mn7ld)', () => {
  afterEach(() => sessionStorage.clear());

  it('Getting Started: training builds a discipline score, not stats', async () => {
    sessionStorage.setItem('equoria-day1', '1');
    renderAt(<FirstVisitCard isNewPlayer={false} onDismissed={() => {}} />);
    expect(
      await screen.findByText("Build your horse's score in a discipline of your choice")
    ).toBeInTheDocument();
    expect(screen.queryByText(/improve stats/i)).not.toBeInTheDocument();
  });

  it('World: the Training Center card claims no stat gain', () => {
    renderAt(<WorldHubPage />);
    expect(
      screen.getByText("One session a week builds your horse's score in the discipline you choose.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/discipline stats/i)).not.toBeInTheDocument();
  });

  it('Trainers: a trainer is needed to train, and adds nothing to the session', async () => {
    server.use(...noTrainers());
    renderAt(<TrainersPage />);
    expect(screen.getByText('A horse needs an assigned trainer before it can train')).toBeVisible();
    expect(screen.queryByText(/effectiveness/i)).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        'Every horse needs a trainer before it can train. Hiring one is free.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/accelerate/i)).not.toBeInTheDocument();
  });

  it("Trainer page: a specialty that will never be revealed reads 'Not shown'", async () => {
    server.use(
      http.get('*/api/v1/trainers/user/:userId', () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 10,
              firstName: 'Bram',
              lastName: 'Holt',
              name: 'Bram Holt',
              personality: 'encouraging',
              speciality: 'Show Jumping',
              sessionRate: 175,
              experience: 40,
              starLevel: 'novice',
              careerWeeks: 12,
              retired: false,
              bio: 'Builds confidence.',
            },
          ],
        })
      ),
      http.get('*/api/v1/trainers/assignments', () =>
        HttpResponse.json({ success: true, data: [] })
      ),
      http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [] }))
    );
    renderAt(<TrainerPage />, '/trainers/10', '/trainers/:trainerId');
    expect(await screen.findByTestId('trainer-speciality')).toHaveTextContent('Not shown');
  });

  it.each(['focused', 'encouraging', 'technical', 'competitive', 'patient'])(
    'the %s trainer tooltip describes a manner, not a training edge',
    (personality) => {
      expect(getTrainerPersonalityInfo(personality).description).not.toMatch(
        /excels|excellent|best with|works best|optimi|progression|discipline|horses/i
      );
    }
  );
});
