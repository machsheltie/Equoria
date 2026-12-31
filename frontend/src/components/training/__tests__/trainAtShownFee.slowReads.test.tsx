/**
 * A corrected training fee survives slow trainer reads (Equoria-6ylxn.3, Codex finding).
 *
 * Old behavior: the fee a refusal named lived in the component that pressed. A trainer read
 * begun before the refusal but answered after it brought the old fee back, and so did leaving
 * the horse or the Training tab during a slow re-read. Now every place that shows the
 * fee shows the corrected one until a read begun after the refusal answers.
 *
 * The Training Grounds' sheet stands where its popup stood (Equoria-dcpyc.12). It takes no press
 * without a fee, so each case begins from a fee that was read.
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
import { trainerKeys, useAssignTrainer, useDismissTrainer } from '@/hooks/api/useTrainers';
import CareTeamSection from '@/pages/horse-detail/CareTeamSection';
import HorseActionBar from '@/pages/horse-detail/HorseActionBar';
import TrainingTab from '@/pages/horse-detail/TrainingTab';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';
import { TrainingSheet } from '../grounds/TrainingSheet';
import { ok, serveSheet, sheet } from '../grounds/__tests__/fixtures';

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
    /**
     * Answers every read from `n` on. Where a trainer has been read before, each refresh a
     * change makes begins one of its own, so their number is not fixed.
     */
    answerFrom: async (n: number, ...rows: unknown[]) => {
      await waitFor(() => expect(held.length).toBeGreaterThanOrEqual(n));
      held.slice(n - 1).forEach((answer) => answer(rows));
      await new Promise((resolve) => setTimeout(resolve, 80));
    },
  };
}

/**
 * Trains at 500 and refuses anything else, as the server does; records the fees sent. The
 * answers wait for `until`.
 */
function trainsAt500(until: Promise<void> = Promise.resolve()) {
  const sent: unknown[] = [];
  serveSheet(() => sheet());
  server.use(
    http.get(`${base}/api/v1/training-grounds/:horseId`, ({ params }) => {
      const id = Number(params.horseId);
      return ok(sheet({ horse: { ...sheet().horse, id, name: `TestFixture-Comet${id}` } }));
    }),
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const { price } = (await request.json()) as { price?: unknown };
      sent.push(price);
      await until;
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
const sheetOf = (id: number) => <TrainingSheet key="sheet" horseId={id} />;
const actionBar = (
  <HorseActionBar
    key="bar"
    horse={horseNumbered(1)}
    onAssignRider={() => {}}
    onListForSale={() => {}}
    refetch={() => {}}
  />
);

const sheetButton = (id = 1) =>
  screen.findByRole('button', {
    name: new RegExp(`^Train TestFixture-Comet${id} in Barrel Racing`),
  });
/** Long enough to read a new fee: the sheet takes no press sooner (useFreshPress). */
const readTheFee = () => new Promise((resolve) => setTimeout(resolve, 700));
const pressSheet = async () => {
  await waitFor(async () => expect(await sheetButton()).toBeEnabled());
  // Nor does it take one just as its buttons have come (useSettledPress).
  await readTheFee();
  await userEvent.click(await sheetButton());
};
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
  return { queryClient, show: (next: React.ReactNode) => view.rerender(wrap(next)) };
}

describe('a trainer read begun before the refusal (Equoria-6ylxn.3)', () => {
  /** A press at 200 while the trainer is read a second time; its refusal begins a third. */
  async function refusedDuringRead() {
    const sent = trainsAt500();
    const reads = holdTrainerReads();
    const { queryClient } = open(sheetOf(1));
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200));
    void queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
    await reads.begun(2);
    expect(await sheetButton()).toHaveTextContent('200');
    await pressSheet();
    expect(await screen.findByText(words)).toBeInTheDocument();
    await reads.begun(3);
    return { reads, sent };
  }

  it('cannot bring the old fee back when it answers after it', async () => {
    const { reads, sent } = await refusedDuringRead();
    expect(await sheetButton()).toHaveTextContent('500');

    await reads.answer(2, assignment('Alice Thornton', 200));
    expect(await sheetButton()).toHaveTextContent('500');

    await readTheFee();
    await pressSheet();
    await waitFor(() => expect(sent).toEqual([200, 500]));
  });

  it('is replaced by a read begun after it, whose fee is then shown', async () => {
    const { reads } = await refusedDuringRead();
    await reads.answer(3, assignment('Cora Finch', 300));
    expect(await sheetButton()).toHaveTextContent('300');
    await reads.answer(2, assignment('Alice Thornton', 200));
    expect(await sheetButton()).toHaveTextContent('300');
  });
});

describe('leaving while the trainer is read again (Equoria-6ylxn.3)', () => {
  async function refusedOnSheet() {
    const sent = trainsAt500();
    const reads = holdTrainerReads();
    const { show } = open(sheetOf(1));
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200), assignment('Dell Marsh', 220, 2));
    expect(await sheetButton()).toHaveTextContent('200');
    await pressSheet();
    await screen.findByText(words);
    await reads.begun(2);
    return { reads, sent, show };
  }

  it.each([
    ['another horse', sheetOf(2)],
    ['the page', null],
  ])('opening %s and coming back keeps the corrected fee, and the press trains', async (_, to) => {
    const { sent, show } = await refusedOnSheet();
    show(to);
    if (to) await sheetButton(2);
    show(sheetOf(1));
    expect(await sheetButton()).toHaveTextContent('500');

    await pressSheet();
    await waitFor(() => expect(sent).toEqual([200, 500]));
  });

  it('leaving the Training tab and coming back keeps the corrected fee', async () => {
    const sent = trainsAt500();
    const reads = holdTrainerReads();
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
    const { show } = await refusedOnSheet();
    show(actionBar);
    expect(await screen.findByTestId('action-train')).toHaveTextContent(/Train Horse\s*500/);
  });

  it('the action bar names the corrected fee when the old read found no trainer', async () => {
    let refuse = () => {};
    trainsAt500(new Promise<void>((resolve) => (refuse = resolve)));
    const reads = holdTrainerReads();
    const { queryClient, show } = open(sheetOf(1));
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200));
    await pressSheet();
    // The trainer is gone by the time the refusal comes.
    void queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
    await reads.begun(2);
    await reads.answer(2);
    refuse();
    await screen.findByText(words);
    show(actionBar);
    expect(await screen.findByTestId('action-train')).toHaveTextContent(/Train Horse\s*500/);
  });

  it('the Care Team never puts the corrected fee beside the old trainer', async () => {
    const { reads, show } = await refusedOnSheet();
    show(<CareTeamSection horseId={1} age={5} />);
    const row = within(await screen.findByTestId('care-team-trainer'));
    expect(row.getByText('Loading trainer…')).toBeInTheDocument();
    expect(row.queryByText('Alice Thornton')).not.toBeInTheDocument();

    await reads.answer(2, assignment('Bram Vale', 500));
    expect(await row.findByText('Bram Vale')).toBeInTheDocument();
    expect(row.getByText(/per session/)).toHaveTextContent('500');
  });

  it("another horse keeps its own trainer's fee", async () => {
    const { show } = await refusedOnSheet();
    show(sheetOf(2));
    expect(await sheetButton(2)).toHaveTextContent('220');
  });

  it('a read that answers while nothing shows the fee still ends the correction', async () => {
    const { reads, show } = await refusedOnSheet();
    show(null);
    await reads.answer(2, assignment('Cora Finch', 300));
    show(sheetOf(1));
    expect(await sheetButton()).toHaveTextContent('300');
  });
});

describe('the trainer is changed after the refusal (Equoria-6ylxn.3)', () => {
  it.each([
    ['assign other', [assignment('Cora Finch', 300)], /Train Horse\s*300/],
    ['dismiss', [], /^Assign Trainer$/],
  ])('%s: a read begun before the change cannot answer for it', async (button, after, shown) => {
    trainsAt500();
    const reads = holdTrainerReads();
    let changed = 0;
    const saved = () => {
      changed += 1;
      return HttpResponse.json({ success: true, data: { success: true } });
    };
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, saved),
      http.delete(`${base}/api/v1/trainers/:trainerId/dismiss`, saved)
    );
    const { show } = open(sheetOf(1));
    await reads.begun(1);
    await reads.answer(1, assignment('Alice Thornton', 200));
    await pressSheet();
    await screen.findByText(words);
    await reads.begun(2);

    show([actionBar, <StaffButtons key="staff" />]);
    await userEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(changed).toBe(1));
    await reads.answer(2, assignment('Bram Vale', 500));
    expect(screen.getByTestId('action-train')).not.toHaveTextContent(shown);
    await reads.answerFrom(3, ...after);
    expect(screen.getByTestId('action-train')).toHaveTextContent(shown);
  });
});
