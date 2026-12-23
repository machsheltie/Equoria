/**
 * "Ready to Train" counts only horses the train call would accept (Equoria-aycdv, STA-02)
 *
 * The Home header and the side panel counted every horse whose training
 * cooldown had passed, so foals, retired horses, horses in Bad health and
 * horses with no trainer read as ready. The count now comes from the server's
 * own verdict (GET /api/v1/training/trainable/:userId, `canTrain`), the same
 * rules the train call applies (age 3-20, health, trainer, cooldown).
 *
 * Real Index / AsidePanel, real hooks and API client; MSW only at the HTTP boundary.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import Index from '../Index';
import { AsidePanel } from '@/components/layout/AsidePanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// No training cooldown on any of them: by cooldown alone, all four are "ready".
const horses = [
  { id: 1, name: 'Little Comet', sex: 'Filly', age: 1, ageYears: 1 },
  { id: 2, name: 'Old Lantern', sex: 'Mare', age: 22, ageYears: 22 },
  { id: 3, name: 'Pale Ember', sex: 'Stallion', age: 7, ageYears: 7, displayedHealth: 'Bad' },
  { id: 4, name: 'Moonlit', sex: 'Mare', age: 6, ageYears: 6 },
];

const verdicts = [
  { id: 1, name: 'Little Comet', canTrain: false, ineligibleReason: 'Horse is under age' },
  { id: 2, name: 'Old Lantern', canTrain: false, ineligibleReason: 'Horse is too old to train' },
  { id: 3, name: 'Pale Ember', canTrain: false, ineligibleReason: 'Pale Ember is in bad health' },
  { id: 4, name: 'Moonlit', canTrain: true, ineligibleReason: null },
];

function stub(trainable: () => Response) {
  server.use(
    http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: horses })),
    http.get(`${base}/api/v1/training/trainable/:userId`, () => trainable())
  );
}

function renderHub(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ completedOnboarding: true }}>
        <MemoryRouter initialEntries={['/']}>{ui}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('Ready to Train counts (Equoria-aycdv)', () => {
  it('the side panel counts only the horse the server says can train', async () => {
    stub(() => HttpResponse.json({ success: true, data: verdicts }));
    renderHub(<AsidePanel />);

    const value = screen.getByText('Ready to Train').nextElementSibling as HTMLElement;
    await waitFor(() => expect(value).toHaveTextContent(/^1$/));
  });

  it('the side panel timers never say Ready for a horse in Bad health (Equoria-c1pq1)', async () => {
    stub(() => HttpResponse.json({ success: true, data: verdicts }));
    renderHub(<AsidePanel />);

    const rowOf = (name: string) => screen.getByText(name).parentElement as HTMLElement;
    await screen.findByText('Pale Ember');
    expect(rowOf('Pale Ember')).toHaveTextContent("Can't Train");
    expect(rowOf('Pale Ember')).not.toHaveTextContent(/ready/i);
    expect(rowOf('Moonlit')).toHaveTextContent('Ready!');
  });

  it('the side panel shows "—", not a count, when the verdict cannot load', async () => {
    stub(() => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 }));
    renderHub(<AsidePanel />);

    await screen.findByText('Total Horses');
    await waitFor(() =>
      expect(screen.getByText('Total Horses').nextElementSibling).toHaveTextContent('4')
    );
    const value = screen.getByText('Ready to Train').nextElementSibling as HTMLElement;
    expect(value).toHaveTextContent('—');
  });

  it('the Home header says 1 ready to train, not 4', async () => {
    stub(() => HttpResponse.json({ success: true, data: verdicts }));
    renderHub(<Index />);

    const header = screen.getByTestId('page-header');
    await waitFor(() => expect(header).toHaveTextContent(/1\s+ready to train/));
    expect(header).not.toHaveTextContent(/4\s+ready to train/);
  });
});

// Old contract (Equoria-c1pq1): the marks and timers looked at the cooldown and
// health only. New (Equoria-k219j): they say what the server's verdict says.
describe('Training marks and timers on Home (Equoria-k219j)', () => {
  const stable = [
    { id: 41, name: 'Little Comet', sex: 'Filly', age: 1, ageYears: 1 },
    { id: 42, name: 'Old Lantern', sex: 'Mare', age: 22, ageYears: 22 },
    { id: 43, name: 'Lone Reed', sex: 'Mare', age: 6, ageYears: 6 },
    { id: 44, name: 'Moonlit', sex: 'Mare', age: 6, ageYears: 6 },
  ];
  const answers = [
    { id: 41, canTrain: false, age: 1, ineligibleReason: 'Horse is under age' },
    { id: 42, canTrain: false, age: 22, ineligibleReason: 'Horse is too old to train' },
    { id: 43, canTrain: false, age: 6, ineligibleCode: 'trainerRequired' },
    { id: 44, canTrain: true, age: 6 },
  ];

  function stubStable(trainable: () => Response | Promise<Response>) {
    server.use(
      http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: stable })),
      http.get(`${base}/api/v1/training/trainable/:userId`, () => trainable())
    );
  }
  const answered = () => HttpResponse.json({ success: true, data: answers });
  const failed = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
  const cardOf = (id: number) => screen.getByTestId(`dashboard-horse-card-${id}`);
  const rowOf = (name: string) => screen.getByText(name).parentElement as HTMLElement;

  it('the Home cards never say Can Train or Ready where the train call would refuse', async () => {
    stubStable(answered);
    renderHub(<Index />);

    await waitFor(() => expect(cardOf(44)).toHaveTextContent('Can Train'));
    for (const id of [41, 42]) {
      expect(cardOf(id)).not.toHaveTextContent(/can train|can't train|ready|training/i);
      expect(within(cardOf(id)).queryByTestId('cooldown-timer')).not.toBeInTheDocument();
    }
    expect(cardOf(43)).toHaveTextContent('No trainer');
    expect(cardOf(43)).not.toHaveTextContent(/can train|ready/i);
    expect(within(cardOf(43)).getByLabelText('Training: No trainer')).toBeInTheDocument();
    expect(within(cardOf(44)).getByLabelText('Training: Ready!')).toBeInTheDocument();
  });

  it('the side panel has no timer for a foal or a retired horse, and no Ready without a trainer', async () => {
    stubStable(answered);
    renderHub(<AsidePanel />);

    await waitFor(() => expect(rowOf('Moonlit')).toHaveTextContent('Ready!'));
    expect(screen.queryByText('Little Comet')).not.toBeInTheDocument();
    expect(screen.queryByText('Old Lantern')).not.toBeInTheDocument();
    expect(rowOf('Lone Reed')).toHaveTextContent('No trainer');
    expect(rowOf('Lone Reed')).not.toHaveTextContent(/ready/i);
  });

  it('a failed verdict shows a dash on the cards, never Can Train or Ready', async () => {
    stubStable(failed);
    renderHub(<Index />);

    await screen.findByTestId('dashboard-horse-card-44');
    expect(within(cardOf(44)).getByLabelText('Training: —')).toBeInTheDocument();
    expect(cardOf(44)).not.toHaveTextContent(/can train|ready/i);
  });

  it.each([
    ['is loading', () => new Promise<Response>(() => {})],
    ['failed', failed],
  ])('a foal and a retired horse have no timer while the verdict %s', async (_state, reply) => {
    stubStable(reply);
    renderHub(
      <>
        <Index />
        <AsidePanel />
      </>
    );

    // The cards' own row and the side panel's: a dash for the grown horse only.
    await waitFor(() => expect(screen.getAllByLabelText('Training: —')).toHaveLength(4));
    for (const id of [41, 42]) {
      expect(within(cardOf(id)).queryByLabelText(/^Training/)).not.toBeInTheDocument();
    }
    expect(within(cardOf(44)).getByLabelText('Training: —')).toBeInTheDocument();
  });

  it('a failed verdict shows a dash in the side panel', async () => {
    stubStable(failed);
    renderHub(<AsidePanel />);

    await screen.findByText('Moonlit');
    expect(rowOf('Moonlit')).toHaveTextContent('—');
    expect(rowOf('Moonlit')).not.toHaveTextContent(/ready/i);
  });
});
