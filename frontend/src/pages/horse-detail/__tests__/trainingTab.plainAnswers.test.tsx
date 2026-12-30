/**
 * The horse page answers plainly (Equoria-wco76): each number says what it
 * counts, a refusal and its link are said once, a horse on cooldown offers no
 * discipline to pick and says when it can train, and a failed Points read says
 * that Points failed.
 *
 * Real components and React Query; the network boundary is stubbed with MSW.
 */

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import DisciplinesTab from '../DisciplinesTab';
import ProgressionTab from '../ProgressionTab';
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
    disciplineScores: { Dressage: 10 },
    ...overrides,
  }) as unknown as Horse;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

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

function stubReads({
  trainer = true,
  nextEligibleDate = null as string | null,
  pointsFail = false,
} = {}) {
  server.use(
    http.get('*/api/v1/training/status/:horseId', () =>
      ok([
        { discipline: 'Dressage', nextEligibleDate },
        { discipline: 'Racing', nextEligibleDate },
      ])
    ),
    http.get('*/api/v1/trainers/assignments', () => ok(trainer ? [trainerAssignment] : [])),
    http.get('*/api/v1/horses/:horseId/xp', () =>
      pointsFail
        ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
        : ok({
            horseId,
            horseName: 'Comet',
            currentXP: 0,
            availableStatPoints: 0,
            nextStatPointAt: 1000,
            xpToNextStatPoint: 1000,
            pointsPerStatPoint: 1000,
          })
    ),
    http.get('*/api/v1/horses/:horseId/discipline-scores', () =>
      ok({ disciplines: [{ discipline: 'Dressage', score: 26, level: 1 }] })
    )
  );
}

function renderSection(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Each number says what it counts', () => {
  it('Training calls its number the training score and says where the full score is', async () => {
    stubReads();
    renderSection(<TrainingTab horse={horseWith()} />);

    const dressage = await screen.findByRole('button', { name: /select dressage/i });
    expect(within(dressage).getByText('Training score: 10')).toBeInTheDocument();
    expect(dressage).toHaveAccessibleName('Select Dressage discipline, current training score: 10');
    expect(screen.queryByText(/^Score:/)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Training scores are one part of a horse’s Discipline Scores. The full scores, with stats and tack added, are under Progression.'
      )
    ).toBeInTheDocument();
  });

  it('Progression says what a Discipline Score counts', async () => {
    stubReads();
    renderSection(<ProgressionTab horse={horseWith()} />);

    expect(await screen.findByTestId('discipline-score-Dressage')).toHaveTextContent('26');
    expect(
      within(screen.getByTestId('discipline-scores')).getByText(
        'Each score counts the horse’s stats, training, saddle and bridle.'
      )
    ).toBeInTheDocument();
  });

  it('the Disciplines section, which lists training scores, is titled so', () => {
    renderSection(<DisciplinesTab horse={horseWith()} />);
    expect(screen.getByRole('heading', { name: 'Training Scores' })).toBeInTheDocument();
    expect(screen.queryByText('Discipline Scores')).not.toBeInTheDocument();
  });
});

describe('A refusal is said once', () => {
  it('with no trainer, one reason and one Assign Trainer link', async () => {
    stubReads({ trainer: false });
    renderSection(<TrainingTab horse={horseWith()} />);

    await screen.findByTestId('training-assign-trainer');
    expect(screen.getAllByText(/needs a trainer|no trainer/i)).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Assign Trainer' })).toHaveLength(1);
  });

  it.each([
    // Owner ruling Q-DESK-864 A (Equoria-bopjj): foals under 3 do not work with
    // a trainer, so TrainingTab and HorseTrainerPanel offer no Assign Trainer link.
    // Old contract (Equoria-wco76 / Equoria-iuh05) offered 1 link at age 2.
    [0, 'Horse must be at least 3 years old to train', 0],
    [2, 'Horse must be at least 3 years old to train', 0],
    // Equoria-iuh05: a horse that can never train is offered no trainer.
    [21, 'Horse is too old to train', 0],
  ])('at age %i with no trainer, the age is said once', async (age, reason, offers) => {
    stubReads({ trainer: false });
    renderSection(<TrainingTab horse={horseWith({ age })} />);

    await screen.findByText(/No trainer assigned\./);
    expect(screen.queryAllByRole('link', { name: 'Assign Trainer' })).toHaveLength(offers);
    expect(await screen.findByTestId('training-status-ineligible')).toBeInTheDocument();
    expect(screen.getAllByText(reason)).toHaveLength(1);
    expect(screen.queryByTestId('discipline-picker')).not.toBeInTheDocument();
  });
});

describe('On cooldown', () => {
  it('says the day and time it can train and offers nothing to pick', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-27T17:00:00Z'));
    stubReads({ nextEligibleDate: '2026-12-30T20:57:00Z' });
    renderSection(<TrainingTab horse={horseWith()} />);

    expect(await screen.findByTestId('training-status-cooldown')).toHaveTextContent(
      'Next training available Wednesday, December 30 at 3:57 PM EST'
    );
    const choices = within(screen.getByTestId('discipline-picker')).getAllByRole('button');
    expect(choices).toHaveLength(24);
    choices.forEach((choice) => expect(choice).toBeDisabled());
    expect(screen.queryByText('Select Discipline')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Training Scores' })).toBeInTheDocument();
    // The scores stay readable while nothing can be picked.
    expect(screen.getByText('Training score: 10')).toBeInTheDocument();
  });

  it('a discipline picked before the cooldown began does not stay picked', async () => {
    let nextEligibleDate: string | null = null;
    stubReads();
    server.use(
      http.get('*/api/v1/training/status/:horseId', () =>
        ok([{ discipline: 'Dressage', nextEligibleDate }])
      )
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <TrainingTab horse={horseWith()} />
        </QueryClientProvider>
      </MemoryRouter>
    );
    const dressage = await screen.findByRole('button', { name: /select dressage/i });
    await userEvent.click(dressage);
    expect(dressage).toHaveAttribute('aria-pressed', 'true');

    // Trained from another window: the next read brings the cooldown.
    nextEligibleDate = new Date(Date.now() + 7 * 864e5).toISOString();
    await act(() => queryClient.invalidateQueries());
    await screen.findByTestId('training-status-cooldown');
    expect(screen.getByRole('button', { name: /select dressage/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('opens the disciplines by itself when the cooldown ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubReads({ nextEligibleDate: new Date(Date.now() + 60_000).toISOString() });
    renderSection(<TrainingTab horse={horseWith()} />);
    await screen.findByTestId('training-status-cooldown');

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(await screen.findByTestId('training-status-ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /select dressage/i })).toBeEnabled();
  });
});

describe('A failed Points read', () => {
  it('stands under the Points heading', async () => {
    stubReads({ pointsFail: true });
    renderSection(<ProgressionTab horse={horseWith()} />);

    const notice = await screen.findByTestId('horse-points-error');
    const section = screen.getByRole('region', { name: 'Points' });
    expect(within(section).getByRole('heading', { name: 'Points' })).toBeInTheDocument();
    await waitFor(() => expect(section).toContainElement(notice));
  });
});
