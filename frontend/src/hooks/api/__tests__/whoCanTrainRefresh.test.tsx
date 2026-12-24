/**
 * Whatever changes who can train refreshes the answer (Equoria-k219j).
 *
 * Old contract: these changes refreshed the horse or trainer lists only, so a
 * card kept "Can't Train" after the vet, or "Can Train" after the trainer left.
 * New contract: each one also marks the training answers and Next Actions stale.
 *
 * Real hooks and API client; MSW only at the HTTP boundary.
 *
 * Equoria-6ylxn.1 (old contract: a vet booking sent no price): it now sends `price`, the
 * fee its button shows. Only that input changed.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { HorseCard } from '@/components/horse/HorseCard';
import type { HorseCardData } from '@/lib/api-client';
import {
  useAssignTrainer,
  useDeleteTrainerAssignment,
  useDismissTrainer,
  useHireTrainer,
} from '../useTrainers';
import {
  trainingQueryKeys,
  useReadyToTrainCount,
  useTrainableRows,
  useTrainHorse,
} from '../useTraining';
import { nextActionsKeys } from '../useNextActions';
import { useBookVetAppointment } from '../useVet';
import { useFeedHorse } from '../useFeedHorse';
import { useBuyHorse } from '../useMarketplace';
import { useBuyStoreHorse } from '../useHorseTrader';
import { useAgeEveryHorse, useSetHorseAge } from '../useStaff';
import { useApplyTimeBack, useDeliverOverdueFoals, useUndoTimeBack } from '../useStaffTimeBack';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const outage = { start: '2026-12-01T00:00', end: '2026-12-02T00:00' };

const changes = [
  {
    what: 'hiring a trainer',
    useChange: useHireTrainer,
    input: { marketplaceId: 'offer-1', horseId: 7 },
  },
  { what: 'assigning a trainer', useChange: useAssignTrainer, input: { trainerId: 3, horseId: 7 } },
  { what: 'removing an assignment', useChange: useDeleteTrainerAssignment, input: 5 },
  { what: 'dismissing a trainer', useChange: useDismissTrainer, input: 3 },
  {
    what: 'a vet visit',
    useChange: useBookVetAppointment,
    input: { horseId: 7, serviceId: 'checkup', price: 100 },
  },
  { what: 'feeding', useChange: () => useFeedHorse(7), input: undefined },
  { what: 'buying a horse', useChange: useBuyHorse, input: { horseId: 7, price: 500 } },
  {
    what: 'buying a horse from the Horse Trader',
    useChange: useBuyStoreHorse,
    input: { breedId: 1, sex: 'Mare' },
  },
  {
    what: 'training',
    useChange: () => useTrainHorse('user-1'),
    input: { horseId: 7, discipline: 'Dressage' },
  },
  {
    what: 'the owner setting an age',
    useChange: useSetHorseAge,
    input: { horseId: 7, gameAge: 3 },
  },
  { what: 'the owner aging every horse', useChange: useAgeEveryHorse, input: undefined },
  { what: 'outage time-back', useChange: useApplyTimeBack, input: { outage, code: '123456' } },
  { what: 'undoing time-back', useChange: useUndoTimeBack, input: { id: 1, code: '123456' } },
  { what: 'delivering overdue foals', useChange: useDeliverOverdueFoals, input: undefined },
];

function setUp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('changes to who can train (Equoria-k219j)', () => {
  it.each(changes)('$what refreshes the answers and Next Actions', async ({ useChange, input }) => {
    // One reply that every one of these hooks can read.
    const done = () =>
      HttpResponse.json({
        success: true,
        data: { success: true, newBalance: 100, horse: { id: 7, name: 'Blaze' } },
      });
    server.use(http.post(`${base}/api/v1/*`, done), http.delete(`${base}/api/v1/*`, done));
    const { client, wrapper } = setUp();
    const answers = trainingQueryKeys.trainable('user-1');
    client.setQueryData(answers, []);
    client.setQueryData(nextActionsKeys.all, []);
    const { result } = renderHook(() => useChange(), { wrapper });

    await act(async () => {
      // Each row passes its own hook's argument shape.
      await (result.current.mutateAsync as (_input: unknown) => Promise<unknown>)(input);
    });

    expect(client.getQueryState(answers)?.isInvalidated).toBe(true);
    expect(client.getQueryState(nextActionsKeys.all)?.isInvalidated).toBe(true);
  });

  const blaze = {
    id: 7,
    name: 'Blaze',
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Thoroughbred' },
    displayedHealth: 'Excellent',
  } as HorseCardData;

  function BlazeCard() {
    const book = useBookVetAppointment();
    const trainableOf = useTrainableRows('user-1');
    const ready = useReadyToTrainCount('user-1');
    return (
      <>
        <HorseCard horse={blaze} trainable={trainableOf(7)} onClick={() => {}} />
        <p>Ready: {ready ?? 'unknown'}</p>
        <button onClick={() => book.mutate({ horseId: 7, serviceId: 'checkup', price: 100 })}>
          Vet
        </button>
      </>
    );
  }

  it("a card's Can't Train is gone after the vet", async () => {
    let healthy = false;
    server.use(
      http.get(`${base}/api/v1/training/trainable/:userId`, () =>
        HttpResponse.json({
          success: true,
          data: [
            healthy
              ? { id: 7, canTrain: true, age: 6 }
              : { id: 7, canTrain: false, age: 6, ineligibleReason: 'Blaze is in Bad health' },
          ],
        })
      ),
      http.post(`${base}/api/v1/vet/book-appointment`, () => {
        healthy = true;
        return HttpResponse.json({ success: true, data: {} });
      })
    );
    const { wrapper } = setUp();
    render(<BlazeCard />, { wrapper });
    expect(await screen.findByText("✗ Can't Train")).toBeInTheDocument();

    act(() => screen.getByRole('button', { name: 'Vet' }).click());

    expect(await screen.findByText('✓ Can Train')).toBeInTheDocument();
    expect(screen.getByText('Ready: 1')).toBeInTheDocument();
  });

  it('a failed re-read leaves no Can Train and no count behind', async () => {
    let fails = false;
    server.use(
      http.get(`${base}/api/v1/training/trainable/:userId`, () =>
        fails
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : HttpResponse.json({ success: true, data: [{ id: 7, canTrain: true, age: 6 }] })
      )
    );
    const { client, wrapper } = setUp();
    render(<BlazeCard />, { wrapper });
    expect(await screen.findByText('✓ Can Train')).toBeInTheDocument();

    fails = true;
    await act(() => client.refetchQueries({ queryKey: trainingQueryKeys.all }));

    await waitFor(() => expect(screen.getByText('Ready: unknown')).toBeInTheDocument());
    expect(screen.queryByText(/can train/i)).not.toBeInTheDocument();
  });
});
