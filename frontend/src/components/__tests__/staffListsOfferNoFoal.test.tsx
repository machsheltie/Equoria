/**
 * The trainer and rider lists offer no horse under 3 (Equoria-ole5g; owner ruling
 * Q-DESK-864 A, and Equoria-y2ksc for riders). A trainer a foal already has still shows.
 * Real components, hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MockAuthProvider } from '../../test/utils';
import { server } from '@/test/msw/server';
import MyRidersDashboard from '../rider/MyRidersDashboard';
import MyTrainersDashboard from '../trainer/MyTrainersDashboard';
import TrainerList from '../trainer/TrainerList';
import { assignStaffRefusalCodes } from '@/lib/http/actionMessage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const horses = [
  { id: 1, name: 'Little Fern', breed: 'Thoroughbred', age: 2 },
  { id: 2, name: 'Grown Bramble', breed: 'Thoroughbred', age: 3 },
];

const trainer = {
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
};

const rider = {
  ...trainer,
  id: 501,
  name: 'Ada Vane',
  skillLevel: 'experienced',
  weeklyRate: 120,
  totalWins: 0,
  totalCompetitions: 0,
  prestige: 0,
  isActive: true,
  assignedHorseId: null,
  bio: 'Steady in the saddle.',
  hiredDate: '2026-01-01T00:00:00Z',
};

const inApp = (node: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <BrowserRouter>{node}</BrowserRouter>
    </QueryClientProvider>
  );

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

beforeEach(() => {
  server.use(
    http.get(`${base}/api/v1/horses`, () => ok(horses)),
    http.get(`${base}/api/v1/trainers/assignments`, () => ok([]))
  );
});

describe('no list offers a foal under 3 (Equoria-ole5g)', () => {
  it('My Trainers', async () => {
    server.use(http.get(`${base}/api/v1/trainers/user/:userId`, () => ok([trainer])));
    const user = userEvent.setup();
    inApp(<MyTrainersDashboard userId="user-ole5g" />);

    await user.click(await screen.findByTestId('assign-button-10'));

    expect(await screen.findByRole('button', { name: /grown bramble/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /little fern/i })).not.toBeInTheDocument();
  });

  it('My Trainers still shows the trainer a foal already has', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/user/:userId`, () => ok([trainer])),
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        ok([
          {
            id: 7,
            trainerId: 10,
            horseId: 1,
            horseName: 'Little Fern',
            trainerName: 'Alice Thornton',
            isActive: true,
          },
        ])
      )
    );
    inApp(<MyTrainersDashboard userId="user-ole5g" />);

    expect(await screen.findByText('Little Fern')).toBeInTheDocument();
  });

  it('the trainer marketplace', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/marketplace`, () =>
        ok({ trainers: [], lastRefresh: null, nextFreeRefresh: null, refreshCost: 0 })
      )
    );
    inApp(
      <MockAuthProvider>
        <TrainerList />
      </MockAuthProvider>
    );

    expect(await screen.findByRole('option', { name: 'Grown Bramble' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Little Fern' })).not.toBeInTheDocument();
  });

  it('My Riders', async () => {
    server.use(
      http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json([rider])),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
    );
    const user = userEvent.setup();
    inApp(<MyRidersDashboard userId="user-ole5g" onBrowseMarketplace={() => {}} />);

    await user.click(await screen.findByTestId('assign-button-501'));

    expect(await screen.findByRole('button', { name: /grown bramble/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /little fern/i })).not.toBeInTheDocument();
  });
});

describe('My Riders offers no retired horse (Equoria-ot67t)', () => {
  it('lists a 20-year-old and a mare of 21 in foal, but no other horse of 21', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        ok([
          { id: 3, name: 'Late Clover', breed: 'Thoroughbred', age: 20 },
          { id: 4, name: 'Old Sorrel', breed: 'Thoroughbred', age: 21 },
          { id: 5, name: 'Dam Hazel', breed: 'Thoroughbred', age: 21, inFoal: true },
        ])
      ),
      http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json([rider])),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
    );
    const user = userEvent.setup();
    inApp(<MyRidersDashboard userId="user-ot67t" onBrowseMarketplace={() => {}} />);

    await user.click(await screen.findByTestId('assign-button-501'));

    expect(await screen.findByRole('button', { name: /late clover/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dam hazel/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /old sorrel/i })).not.toBeInTheDocument();
  });
});

describe('a refused foal says why (Equoria-ole5g)', () => {
  it('has the trainer sentence for its code', () => {
    expect(assignStaffRefusalCodes(undefined).horseTooYoungForTrainer).toBe(
      'This horse is too young for a trainer. Horses train from age 3.'
    );
  });
});
