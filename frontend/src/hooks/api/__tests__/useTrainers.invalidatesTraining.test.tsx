/**
 * A trainer change changes who can train (Equoria-k219j).
 *
 * Old contract: hiring, assigning, removing and dismissing a trainer refreshed
 * the trainer lists only, so the cards kept the old "Can Train" answer.
 * New contract: each one also marks the training answers stale.
 *
 * Real hooks and API client; MSW only at the HTTP boundary.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import {
  useAssignTrainer,
  useDeleteTrainerAssignment,
  useDismissTrainer,
  useHireTrainer,
} from '../useTrainers';
import { trainingQueryKeys } from '../useTraining';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const ok = () => HttpResponse.json({ success: true, data: { success: true } });

const changes = [
  {
    what: 'hiring a trainer',
    useChange: useHireTrainer,
    input: { marketplaceId: 'offer-1', horseId: 7 },
  },
  { what: 'assigning a trainer', useChange: useAssignTrainer, input: { trainerId: 3, horseId: 7 } },
  { what: 'removing an assignment', useChange: useDeleteTrainerAssignment, input: 5 },
  { what: 'dismissing a trainer', useChange: useDismissTrainer, input: 3 },
] as const;

describe('trainer changes and the training answers (Equoria-k219j)', () => {
  it.each(changes)('$what marks them stale', async ({ useChange, input }) => {
    server.use(
      http.post(`${base}/api/v1/trainers/marketplace/hire`, ok),
      http.post(`${base}/api/v1/trainers/assignments`, ok),
      http.delete(`${base}/api/v1/trainers/assignments/:id`, ok),
      http.delete(`${base}/api/v1/trainers/:id/dismiss`, ok)
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const key = trainingQueryKeys.trainable('user-1');
    client.setQueryData(key, []);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useChange(), { wrapper });

    await act(async () => {
      // Four hooks, four argument shapes: each row passes its own.
      await (result.current.mutateAsync as (_input: unknown) => Promise<unknown>)(input);
    });

    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });
});
