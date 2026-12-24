import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import DisciplineStatusPanel from '../DisciplineStatusPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const renderPanel = (horseId?: number) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <DisciplineStatusPanel horseId={horseId} />
    </QueryClientProvider>
  );
};

/**
 * Equoria-krjw5 — Invalid Date sentinel (migrated from retired
 * TrainingHistoryPanel in Equoria-0fzdj.3).
 */
describe('DisciplineStatusPanel — Invalid Date handling (Equoria-krjw5)', () => {
  it('renders "Date unavailable", not "Invalid Date", for an unparseable nextEligibleDate', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ discipline: 'dressage', score: 42, nextEligibleDate: 'not-a-date' }],
        })
      )
    );

    renderPanel(1);

    await waitFor(() => {
      expect(screen.getByText(/Cooldown until Date unavailable/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });

  it('renders "Ready to train", not "Invalid Date", for an empty-string nextEligibleDate', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ discipline: 'dressage', score: 42, nextEligibleDate: '' }],
        })
      )
    );

    renderPanel(1);

    await waitFor(() => {
      expect(screen.getByText(/Ready to train/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });

  it('renders the real formatted date when nextEligibleDate is valid', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ discipline: 'dressage', score: 42, nextEligibleDate: '2025-12-10T00:00:00Z' }],
        })
      )
    );

    renderPanel(1);

    await waitFor(() => {
      expect(screen.getByText(/Cooldown until /i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Date unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });
});

/** Equoria-q4pb8 — a stored discipline id never reaches the player raw. */
describe('DisciplineStatusPanel — discipline names', () => {
  it('shows the authored discipline name for a stored discipline id', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ discipline: 'showJumping', score: 42, nextEligibleDate: null }],
        })
      )
    );

    renderPanel(1);

    expect(await screen.findByText('Show Jumping')).toBeInTheDocument();
    expect(screen.queryByText(/showJumping/)).not.toBeInTheDocument();
  });
});

/**
 * Equoria-6m8zv (audit TRAIN-08): a horse the server refuses with no cooldown
 * running shows the server's reason, never "Ready to train".
 */
describe("DisciplineStatusPanel — the server's verdict", () => {
  it('shows why a refused horse cannot train, never "Ready to train"', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: {
            Dressage: {
              eligible: false,
              reason: 'Horse is too old to train',
              score: 30,
              nextEligibleDate: null,
            },
          },
        })
      )
    );

    renderPanel(1);

    expect(await screen.findByText('Horse is too old to train')).toBeInTheDocument();
    expect(screen.queryByText(/Ready to train/i)).not.toBeInTheDocument();
  });

  it('still says "Ready to train" when the server says the horse may train', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: { Dressage: { eligible: true, reason: null, score: 30, nextEligibleDate: null } },
        })
      )
    );

    renderPanel(1);

    expect(await screen.findByText(/Ready to train/i)).toBeInTheDocument();
  });
});

/** Equoria-da2fw + Equoria-0fzdj.3: current discipline scores come from useHorse; no Training History section renders. */
describe('DisciplineStatusPanel — current scores and retired history surface', () => {
  it("shows each discipline's current score from the horse and omits Training History", async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({
          success: true,
          data: {
            Dressage: { nextEligibleDate: null },
            'Show Jumping': { nextEligibleDate: null },
          },
        })
      ),
      http.get(`${base}/api/v1/horses/:id`, () =>
        HttpResponse.json({
          success: true,
          data: {
            id: 7,
            name: 'TestFixture-Scored',
            // The detail read's row shape (Equoria-yzmos).
            breed: { id: 1, name: 'Thoroughbred' },
            sex: 'Mare',
            age: 5,
            ageYears: 5,
            dateOfBirth: '2020-01-01T00:00:00Z',
            healthStatus: 'Good',
            disciplineScores: { Dressage: 40, 'Show Jumping': 12 },
          },
        })
      )
    );

    renderPanel(7);

    const dressage = await screen.findByText('Dressage');
    await waitFor(() =>
      expect(
        within(dressage.parentElement as HTMLElement).getByText('Training score: 40')
      ).toBeInTheDocument()
    );
    const jumping = screen.getByText('Show Jumping');
    expect(
      within(jumping.parentElement as HTMLElement).getByText('Training score: 12')
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Training History/i })).not.toBeInTheDocument();
  });

  it('prompts to select a horse when no horseId is supplied', () => {
    renderPanel(undefined);
    expect(screen.getByText(/Select a horse above to view discipline status/i)).toBeInTheDocument();
  });
});
