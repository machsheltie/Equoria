/**
 * Training words and offers (Equoria-iuh05): the Train button in Quick Actions
 * says when a horse on cooldown can train, a horse of 21 or older is offered no
 * trainer it could never use, and the Training Status line is announced.
 *
 * Real components and React Query; the network boundary is stubbed with MSW.
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trainOffer } from '@/hooks/useTrainingCooldown';
import { server } from '@/test/msw/server';
import { MemoryRouter, useLocation } from '@/test/utils';
import HorseActionBar from '../HorseActionBar';
import HorseTrainerPanel from '../HorseTrainerPanel';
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

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
};

function renderWith(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        {ui}
        <Where />
      </QueryClientProvider>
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

  // Equoria-kqkrp: a mare in foal keeps her trainer at 21, but no session can
  // ever be bought, so neither place names a price.
  it.each([
    ['Care Team', 'care-team-trainer'],
    ['HorseTrainerPanel', 'horse-trainer-panel'],
  ])('%s names the trainer at 21 with no price per session', async (place, testId) => {
    stubReads();
    const mare = horseWith({ age: 21, inFoalSinceDate: '2026-12-20T00:00:00Z' });
    const { queryClient } = renderWith(
      place === 'Care Team' ? (
        <OverviewTab horse={mare} onAssignRider={() => {}} />
      ) : (
        <HorseTrainerPanel horseId={horseId} age={21} />
      )
    );

    const line = screen.getByTestId(testId);
    expect(await within(line).findByRole('link', { name: 'Alice Thornton' })).toBeInTheDocument();
    await settled(queryClient);
    expect(line).not.toHaveTextContent(/per session|250/);
  });

  it.each([
    ['Care Team', 'care-team-trainer'],
    ['HorseTrainerPanel', 'horse-trainer-panel'],
  ])('%s still names the price per session at 20', async (place, testId) => {
    stubReads();
    renderWith(
      place === 'Care Team' ? (
        <OverviewTab horse={horseWith({ age: 20 })} onAssignRider={() => {}} />
      ) : (
        <HorseTrainerPanel horseId={horseId} age={20} />
      )
    );

    const line = screen.getByTestId(testId);
    await waitFor(() => expect(line).toHaveTextContent(/250 EQ per session/));
  });

  // Owner ruling Q-DESK-864 A (Equoria-bopjj): foals under 3 do not work with
  // a trainer; old contract (Equoria-iuh05) offered Assign Trainer at age 2.
  it.each([3, 20])('at age %i Care Team still offers Assign Trainer', async (age) => {
    stubReads({ trainer: false });
    renderWith(<OverviewTab horse={horseWith({ age })} onAssignRider={() => {}} />);

    const line = screen.getByTestId('care-team-trainer');
    expect(await within(line).findByRole('link', { name: 'Assign Trainer' })).toBeInTheDocument();
  });
});

describe('A foal under 3 is offered no training or trainer (Q-DESK-864 A, Equoria-bopjj)', () => {
  it.each([
    [0, true, null],
    [0, false, null],
    [2, true, null],
    [2, false, nextTraining],
  ])(
    'trainOffer returns tooYoung at age %i before checking trainer (%s)',
    (age, needsTrainer, cooldown) => {
      expect(trainOffer({ age, needsTrainer, cooldown })).toBe('tooYoung');
    }
  );

  it.each([
    [3, true, null, 'assignTrainer'],
    [3, false, null, 'train'],
    [20, false, null, 'train'],
    [21, true, null, 'none'],
    [21, false, null, 'none'],
    [undefined, true, null, 'assignTrainer'],
    [undefined, false, null, 'train'],
    [null, false, nextTraining, 'wait'],
  ] as const)(
    'trainOffer keeps existing behavior at age %s (needsTrainer=%s)',
    (age, needsTrainer, cooldown, expected) => {
      expect(trainOffer({ age, needsTrainer, cooldown })).toBe(expected);
    }
  );

  it.each([
    [0, true],
    [0, false],
    [2, true],
    [2, false],
  ])(
    'Quick Actions at age %i (trainer=%s) hides Train/Assign Trainer, shows the age note, and sends Show to Conformation',
    async (age, trainer) => {
      stubReads({ trainer });
      const { queryClient } = renderWith(bar(horseWith({ age })));
      await settled(queryClient);

      expect(screen.queryByTestId('action-train')).not.toBeInTheDocument();
      const actionBar = screen.getByTestId('horse-action-bar');
      expect(actionBar).not.toHaveTextContent(/Assign Trainer|250/);
      expect(actionBar).toHaveTextContent('Trains and enters ridden shows from age 3.');

      const show = screen.getByTestId('action-enter-competition');
      expect(show).toBeInTheDocument();
      fireEvent.click(show);
      expect(screen.getByTestId('where')).toHaveTextContent(
        '/competitions?horseId=1&tab=conformation'
      );
    }
  );

  it.each([
    [3, true, /Train Horse\s*250/],
    [3, false, /^Assign Trainer$/],
    [20, true, /Train Horse\s*250/],
    [undefined, true, /Train Horse\s*250/],
    [undefined, false, /^Assign Trainer$/],
    [null, true, /Train Horse\s*250/],
  ] as const)(
    'Quick Actions at age %s (trainer=%s) keeps Train offer and plain Show link',
    async (age, trainer, expectedLabel) => {
      stubReads({ trainer });
      const { queryClient } = renderWith(bar(horseWith({ age: age as unknown as number })));
      await settled(queryClient);

      expect(screen.getByTestId('action-train')).toHaveTextContent(expectedLabel);
      expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent(
        'Trains and enters ridden shows from age 3.'
      );
      fireEvent.click(screen.getByTestId('action-enter-competition'));
      expect(screen.getByTestId('where')).toHaveTextContent('/competitions?horseId=1');
      expect(screen.getByTestId('where').textContent).not.toContain('tab=conformation');
    }
  );

  it('Quick Actions at 21 shows no too-young note and keeps plain Show link', async () => {
    stubReads({ trainer: false });
    const { queryClient } = renderWith(bar(horseWith({ age: 21 })));
    await settled(queryClient);

    expect(screen.queryByTestId('action-train')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent(
      'Trains and enters ridden shows from age 3.'
    );
    fireEvent.click(screen.getByTestId('action-enter-competition'));
    expect(screen.getByTestId('where')).toHaveTextContent('/competitions?horseId=1');
    expect(screen.getByTestId('where').textContent).not.toContain('tab=conformation');
  });

  // The server refuses a rider under 3 (Equoria-y2ksc).
  it.each([0, 2])('Quick Actions at age %i offers no Assign Rider', async (age) => {
    stubReads();
    const { queryClient } = renderWith(bar(horseWith({ age })));
    await settled(queryClient);
    expect(screen.queryByTestId('action-assign-rider')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent('Assign Rider');
  });

  it.each([3, 20, 21, undefined])('Quick Actions at age %s keeps Assign Rider', async (age) => {
    stubReads();
    const { queryClient } = renderWith(bar(horseWith({ age: age as unknown as number })));
    await settled(queryClient);
    expect(screen.getByTestId('action-assign-rider')).toBeInTheDocument();
  });

  it.each([0, 2])('at age %i Care Team has no Assign Trainer link', async (age) => {
    stubReads({ trainer: false });
    renderWith(<OverviewTab horse={horseWith({ age })} onAssignRider={() => {}} />);

    const line = screen.getByTestId('care-team-trainer');
    await waitFor(() => expect(line).toHaveTextContent('No trainer assigned.'));
    expect(within(line).queryByRole('link', { name: 'Assign Trainer' })).not.toBeInTheDocument();
  });

  it.each([0, 2])('at age %i HorseTrainerPanel has no Assign Trainer link', async (age) => {
    stubReads({ trainer: false });
    renderWith(<HorseTrainerPanel horseId={horseId} age={age} />);

    const panel = screen.getByTestId('horse-trainer-panel');
    await waitFor(() => expect(panel).toHaveTextContent('No trainer assigned.'));
    expect(within(panel).queryByRole('link', { name: 'Assign Trainer' })).not.toBeInTheDocument();
  });

  it.each([3, 20, undefined])(
    'at age %s HorseTrainerPanel still offers Assign Trainer',
    async (age) => {
      stubReads({ trainer: false });
      renderWith(<HorseTrainerPanel horseId={horseId} age={age} />);

      const panel = screen.getByTestId('horse-trainer-panel');
      expect(await within(panel).findByRole('link', { name: 'Assign Trainer' })).toHaveAttribute(
        'href',
        `/trainers?horseId=${horseId}`
      );
    }
  );

  it.each([0, 2])('at age %i TrainingTab has no Assign Trainer link', async (age) => {
    stubReads({ trainer: false });
    renderWith(<TrainingTab horse={horseWith({ age })} />);

    await screen.findByText(/No trainer assigned\./);
    expect(await screen.findByTestId('training-status-ineligible')).toHaveTextContent(
      'Horse must be at least 3 years old to train'
    );
    expect(screen.queryAllByRole('link', { name: 'Assign Trainer' })).toHaveLength(0);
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
