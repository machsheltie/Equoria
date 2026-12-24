/**
 * Training words and offers (Equoria-iuh05): the Train button in Quick Actions
 * says when a horse on cooldown can train, a horse of 21 or older is offered no
 * trainer it could never use, and the Training Status line is announced.
 *
 * Real components and React Query; the network boundary is stubbed with MSW.
 */

import { act, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import HorseActionBar from '../HorseActionBar';
import OverviewTab from '../OverviewTab';
import TrainingTab from '../TrainingTab';
import type { Horse } from '../HorseDetailPageTypes';

const horseId = 1;
const horseWith = (overrides: Partial<Horse> = {}) =>
  ({
    id: horseId,
    name: 'Comet',
    breed: 'Thoroughbred',
    age: 5,
    gender: 'Mare',
    dateOfBirth: '2021-01-01T00:00:00Z',
    healthStatus: 'Good',
    stats: {},
    disciplineScores: {},
    forSale: false,
    equippedFeedType: 'basic',
    feedHealth: 'good',
    ...overrides,
  }) as unknown as Horse;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const failed = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });

const trainerAssignment = {
  id: 1,
  trainerId: 1,
  horseId,
  horseName: 'Comet',
  trainerName: 'Alice Thornton',
  trainerPersonality: 'focused',
  trainerSessionRate: 250,
  startDate: '2026-01-01T00:00:00Z',
  isActive: true,
};

/** A Wednesday; the next training time is one week on, to the minute. */
const now = new Date('2026-12-23T20:57:00Z');
const nextTraining = '2026-12-30T20:57:00Z';
const canTrainSaid = 'Can train Wednesday, December 30 at 3:57 PM EST';

function stubReads({
  trainer = true,
  status = () => ok([{ discipline: 'Dressage', nextEligibleDate: null }]) as Response,
} = {}) {
  server.use(
    http.get('*/api/v1/training/status/:horseId', status),
    http.get('*/api/v1/trainers/assignments', () => ok(trainer ? [trainerAssignment] : []))
  );
}

const cooldownUntil = (nextEligibleDate: string) => () =>
  ok([{ discipline: 'Dressage', nextEligibleDate }]);

function renderWith(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
  return { ...view, queryClient };
}

const bar = (horse: Horse) => (
  <HorseActionBar
    horse={horse}
    onAssignRider={() => {}}
    onListForSale={() => {}}
    refetch={() => {}}
  />
);

/** Every read this render started has answered. */
const settled = (queryClient: QueryClient) =>
  waitFor(() => expect(queryClient.isFetching()).toBe(0));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Quick Actions Train button on cooldown', () => {
  it('says the day and Eastern time the horse can train, and no price', async () => {
    stubReads({ status: cooldownUntil(nextTraining) });
    renderWith(bar(horseWith()));

    const train = screen.getByTestId('action-train');
    await waitFor(() => expect(train).toHaveTextContent(canTrainSaid));
    expect(train).not.toHaveTextContent('250');
  });

  it('is the Train button again by itself when the cooldown ends', async () => {
    stubReads({ status: cooldownUntil(new Date(now.getTime() + 60_000).toISOString()) });
    renderWith(bar(horseWith()));
    const train = screen.getByTestId('action-train');
    await waitFor(() => expect(train).toHaveTextContent('Can train'));

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(train).toHaveTextContent(/Train Horse\s*250/);
  });

  it('keeps the plain button when the training read fails', async () => {
    stubReads({ status: failed });
    const { queryClient } = renderWith(bar(horseWith()));

    await settled(queryClient);
    expect(screen.getByTestId('action-train')).toHaveTextContent(/Train Horse\s*250/);
  });

  it('keeps the plain button while the training read is loading', async () => {
    stubReads({ status: () => new Promise<Response>(() => {}) as unknown as Response });
    renderWith(bar(horseWith()));

    await waitFor(() =>
      expect(screen.getByTestId('action-train')).toHaveTextContent(/Train Horse\s*250/)
    );
  });
});

describe('A horse of 21 or older is offered no training', () => {
  it('has no Train or Assign Trainer button in Quick Actions', async () => {
    stubReads({ trainer: false });
    renderWith(bar(horseWith({ age: 21, inFoalSinceDate: '2026-12-20T00:00:00Z' })));

    await waitFor(() => expect(screen.queryByTestId('action-train')).not.toBeInTheDocument());
    expect(screen.queryByText('Assign Trainer')).not.toBeInTheDocument();
    expect(screen.getByTestId('action-enter-competition')).toBeInTheDocument();
  });

  // Equoria-tvpa2: only a mare in foal still has a trainer at 21. Before, she
  // was offered "Train Horse 250 EQ".
  it.each([
    ['rested', null],
    ['on cooldown', nextTraining],
  ])('has no Train button or price with a trainer either, %s', async (_name, nextEligibleDate) => {
    stubReads({ status: () => ok([{ discipline: 'Dressage', nextEligibleDate }]) });
    const mare = horseWith({ age: 21, inFoalSinceDate: '2026-12-20T00:00:00Z' });
    const { queryClient } = renderWith(bar(mare));

    await settled(queryClient);
    expect(screen.queryByTestId('action-train')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent(/Train|250/);
  });

  it('keeps Train and the price at 20', async () => {
    stubReads();
    renderWith(bar(horseWith({ age: 20 })));

    await waitFor(() =>
      expect(screen.getByTestId('action-train')).toHaveTextContent(/Train Horse\s*250/)
    );
  });

  it('has no Assign Trainer link in Care Team', async () => {
    stubReads({ trainer: false });
    renderWith(<OverviewTab horse={horseWith({ age: 21 })} onAssignRider={() => {}} />);

    const line = screen.getByTestId('care-team-trainer');
    await waitFor(() => expect(line).toHaveTextContent('No trainer assigned.'));
    expect(within(line).queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([2, 20])('at age %i Care Team still offers Assign Trainer', async (age) => {
    stubReads({ trainer: false });
    renderWith(<OverviewTab horse={horseWith({ age })} onAssignRider={() => {}} />);

    const line = screen.getByTestId('care-team-trainer');
    expect(await within(line).findByRole('link', { name: 'Assign Trainer' })).toBeInTheDocument();
  });
});

describe('Training Status is announced', () => {
  it('one status region, there from the start, says when it can train and that it can', async () => {
    stubReads({ status: cooldownUntil(new Date(now.getTime() + 60_000).toISOString()) });
    renderWith(<TrainingTab horse={horseWith()} />);
    const region = screen.getByTestId('training-status-line');
    expect(region).toHaveAttribute('role', 'status');

    await waitFor(() => expect(region).toHaveTextContent('Next training available'));
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    await waitFor(() => expect(region).toHaveTextContent('Ready to train!'));
    expect(screen.getByTestId('training-status-line')).toBe(region);
  });
});
