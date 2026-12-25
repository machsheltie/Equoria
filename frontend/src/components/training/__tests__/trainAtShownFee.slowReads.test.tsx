/**
 * A corrected training fee survives slow trainer reads (Equoria-6ylxn.3, Codex finding).
 *
 * Old behavior: the fee a refusal named lived in the component that pressed. A trainer read
 * begun before the refusal but answered after it brought the old fee back, and so did closing
 * the popup or leaving the Training tab during a slow re-read. Now every place that shows the
 * fee shows the corrected one until a read begun after the refusal answers.
 *
 * Real components, hooks and apiClient; only HTTP is answered, and each trainer read is held
 * until the test answers it, so the order of the answers is the real one.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { MemoryRouter } from '../../../test/utils';
import { useAssignTrainer, useDismissTrainer } from '@/hooks/api/useTrainers';
import CareTeamSection from '@/pages/horse-detail/CareTeamSection';
import HorseActionBar from '@/pages/horse-detail/HorseActionBar';
import TrainingTab from '@/pages/horse-detail/TrainingTab';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';
import TrainingSessionModal from '../TrainingSessionModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const words = 'The price changed. The button shows the new price.';

const horseNumbered = (id: number) =>
  ({
    id,
    name: `TestFixture-Comet${id}`,
    breed: 'Thoroughbred',
    age: 5,
    gender: 'Mare',
    dateOfBirth: '2021-01-01T00:00:00Z',
    healthStatus: 'Good',
    stats: {},
    disciplineScores: { Dressage: 10 },
  }) as unknown as Horse;

const assignment = (trainerName: string, trainerSessionRate: number, horseId = 1) => ({
  id: 7,
  trainerId: 31,
  horseId,
  horseName: `TestFixture-Comet${horseId}`,
  trainerName,
  trainerPersonality: 'patient',
  trainerSessionRate,
  startDate: '2026-10-01T00:00:00Z',
  isActive: true,
});

/** Holds every trainer read until `answer(n, rows)`; n counts reads from 1. */
function holdTrainerReads() {
  const held: Array<(_rows: unknown[]) => void> = [];
  server.use(
    http.get(`${base}/api/v1/trainers/assignments`, async () => {
      const rows = await new Promise<unknown[]>((resolve) => held.push(resolve));
      return HttpResponse.json({ success: true, data: rows });
    }),
    http.get(`${base}/api/v1/training/status/:horseId`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
  return {
    begun: (count: number) => waitFor(() => expect(held).toHaveLength(count)),
    answer: async (n: number, ...rows: unknown[]) => {
      held[n - 1](rows);
      // Long enough for the answer to reach the page, or to be dropped.
      await new Promise((resolve) => setTimeout(resolve, 80));
    },
  };
}

/** Trains at 500 and refuses anything else, as the server does; records the fees sent. */
function trainsAt500() {
  const sent: unknown[] = [];
  server.use(
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const { price } = (await request.json()) as { price?: unknown };
      sent.push(price);
      return price === 500
        ? HttpResponse.json({
            success: true,
            message: 'server words',
            updatedScore: 15,
            nextEligibleDate: '2031-03-09T05:00:00.000Z',
          })
        : HttpResponse.json(
            {
              success: false,
              message: 'server words',
              data: { code: 'priceChanged', currentPrice: 500 },
            },
            { status: 409 }
          );
    })
  );
  return sent;
}

const tab = <TrainingTab key="tab" horse={horseNumbered(1)} />;
const popupFor = (id: number) => (
  <TrainingSessionModal
    key={`popup${id}`}
    horse={{
      id,
      name: `TestFixture-Comet${id}`,
      gender: 'Mare',
      age: 5,
      canTrain: true,
      bestDisciplines: [],
    }}
    onClose={() => {}}
  />
);
const popup = popupFor(1);
const actionBar = (
  <HorseActionBar
    key="bar"
    horse={horseNumbered(1)}
    onAssignRider={() => {}}
    onListForSale={() => {}}
    refetch={() => {}}
  />
);

const popupButton = () => screen.findByRole('button', { name: /Train Horse|Start Training/ });
const tabButton = () => screen.findByTestId('train-button');
const pickDressage = async () =>
  userEvent.click(await screen.findByRole('button', { name: /select dressage discipline/i }));

const StaffButtons = () => {
  const assign = useAssignTrainer();
  const dismiss = useDismissTrainer();
  return (
    <>
      <button onClick={() => assign.mutate({ trainerId: 44, horseId: 1 })}>assign other</button>
      <button onClick={() => dismiss.mutate(31)}>dismiss</button>
    </>
  );
};

/** Renders one screen at a time over one cache, as moving about the game does. */
function open(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (shown: React.ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{shown}</MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(wrap(ui));
  return { show: (next: React.ReactNode) => view.rerender(wrap(next)) };
}

describe('a trainer read begun before the refusal (Equoria-6ylxn.3)', () => {
  it('cannot bring the old fee back when it answers after it', async () => {
    const reads = holdTrainerReads();
    const sent = trainsAt500();
    open(popup);
    await reads.begun(1);
    await userEvent.click(await popupButton());
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(await popupButton()).toHaveTextContent('500');

    await reads.answer(1, assignment('Alice Thornton', 200));
    expect(await popupButton()).toHaveTextContent('500');

    await userEvent.click(await popupButton());
    await waitFor(() => expect(sent).toEqual([null, 500]));
  });

  it('is replaced by a read begun after it, whose fee is then shown', async () => {
    const reads = holdTrainerReads();
    trainsAt500();
    open(popup);
    await reads.begun(1);
    await userEvent.click(await popupButton());
    await screen.findByText(words);
    await reads.begun(2);

    await reads.answer(2, assignment('Cora Finch', 300));
    expect(await popupButton()).toHaveTextContent('300');
    await reads.answer(1, assignment('Alice Thornton', 200));
    expect(await popupButton()).toHaveTextContent('300');
  });
});

describe('leaving while the trainer is read again (Equoria-6ylxn.3)', () => {
  async function refusedInPopup() {
    const reads = holdTrainerReads();
    const sent = trainsAt500();
    const { show } = open(popup);
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200), assignment('Dell Marsh', 220, 2));
    expect(await popupButton()).toHaveTextContent('200');
    await userEvent.click(await popupButton());
    await screen.findByText(words);
    await reads.begun(2);
    return { reads, sent, show };
  }

  it('closing and reopening the popup keeps the corrected fee, and the press trains', async () => {
    const { sent, show } = await refusedInPopup();
    show(null);
    show(popup);
    expect(await popupButton()).toHaveTextContent('500');

    await userEvent.click(await popupButton());
    await waitFor(() => expect(sent).toEqual([200, 500]));
  });

  it('leaving the Training tab and coming back keeps the corrected fee', async () => {
    const reads = holdTrainerReads();
    const sent = trainsAt500();
    const { show } = open(tab);
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200));
    await pickDressage();
    expect(await tabButton()).toHaveTextContent('200');
    await userEvent.click(await tabButton());
    await screen.findByText(words);
    await reads.begun(2);

    show(null);
    show(tab);
    expect(await screen.findByText('Loading trainer…')).toBeInTheDocument();
    await pickDressage();
    expect(await tabButton()).toHaveTextContent('500');
    await userEvent.click(await tabButton());
    await waitFor(() => expect(sent).toEqual([200, 500]));
  });

  it('the horse page action bar shows the corrected fee too', async () => {
    const { show } = await refusedInPopup();
    show(actionBar);
    expect(await screen.findByTestId('action-train')).toHaveTextContent(/Train Horse\s*500/);
  });

  it('the action bar names the corrected fee when the old read found no trainer', async () => {
    const reads = holdTrainerReads();
    trainsAt500();
    const { show } = open(popup);
    await reads.begun(1);
    await reads.answer(1);
    await userEvent.click(await popupButton());
    await screen.findByText(words);
    show(actionBar);
    expect(await screen.findByTestId('action-train')).toHaveTextContent(/Train Horse\s*500/);
  });

  it('the Care Team never puts the corrected fee beside the old trainer', async () => {
    const { reads, show } = await refusedInPopup();
    show(<CareTeamSection horseId={1} age={5} />);
    const row = within(await screen.findByTestId('care-team-trainer'));
    expect(row.getByText('Loading trainer…')).toBeInTheDocument();
    expect(row.queryByText('Alice Thornton')).not.toBeInTheDocument();

    await reads.answer(2, assignment('Bram Vale', 500));
    expect(await row.findByText('Bram Vale')).toBeInTheDocument();
    expect(row.getByText(/per session/)).toHaveTextContent('500');
  });

  it("another horse keeps its own trainer's fee", async () => {
    const { show } = await refusedInPopup();
    show(popupFor(2));
    expect(await popupButton()).toHaveTextContent('220');
  });

  it('a read that answers while nothing shows the fee still ends the correction', async () => {
    const { reads, show } = await refusedInPopup();
    show(null);
    await reads.answer(2, assignment('Cora Finch', 300));
    show(popup);
    expect(await popupButton()).toHaveTextContent('300');
  });
});

describe('the trainer is changed after the refusal (Equoria-6ylxn.3)', () => {
  it.each([
    ['assign other', [assignment('Cora Finch', 300)], /Train Horse\s*300/],
    ['dismiss', [], /^Assign Trainer$/],
  ])('%s: a read begun before the change cannot answer for it', async (button, after, shown) => {
    const reads = holdTrainerReads();
    trainsAt500();
    let changed = 0;
    const saved = () => {
      changed += 1;
      return HttpResponse.json({ success: true, data: { success: true } });
    };
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, saved),
      http.delete(`${base}/api/v1/trainers/:trainerId/dismiss`, saved)
    );
    const { show } = open(popup);
    await reads.begun(1);
    await userEvent.click(await popupButton());
    await screen.findByText(words);
    await reads.begun(2);

    show([actionBar, <StaffButtons key="staff" />]);
    await userEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(changed).toBe(1));
    await reads.begun(3);
    await reads.answer(2, assignment('Bram Vale', 500));
    await reads.answer(3, ...after);
    expect(screen.getByTestId('action-train')).toHaveTextContent(shown);
  });
});
