/**
 * Equoria-40uae: assigning or unassigning a rider or trainer refreshes the horse's
 * familiarity line at once, instead of waiting out the 30-second stale time.
 * Real hooks and a real QueryClient; the HTTP boundary is MSW.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAssignRider, useDeleteRiderAssignment } from '../useRiders';
import { useAssignTrainer, useDeleteTrainerAssignment } from '../useTrainers';
import { useHorseStaffFamiliarity } from '../useHorses';
import { server } from '../../../test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  let reads = 0;
  server.use(
    http.get(`${base}/api/v1/horses/7/staff-familiarity`, () => {
      reads += 1;
      return HttpResponse.json({ success: true, data: { horseId: 7, relationships: [] } });
    }),
    http.post(`${base}/api/v1/riders/assignments`, () =>
      HttpResponse.json({ success: true, data: {} })
    ),
    http.post(`${base}/api/v1/trainers/assignments`, () =>
      HttpResponse.json({ success: true, data: {} })
    ),
    http.delete(`${base}/api/v1/riders/assignments/:id`, () =>
      HttpResponse.json({ success: true, data: {} })
    ),
    http.delete(`${base}/api/v1/trainers/assignments/:id`, () =>
      HttpResponse.json({ success: true, data: {} })
    )
  );
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper, reads: () => reads };
}

const cases = [
  ['assigning a rider', () => useAssignRider(), { riderId: 1, horseId: 7 }],
  ['assigning a trainer', () => useAssignTrainer(), { trainerId: 1, horseId: 7 }],
  ['unassigning a rider', () => useDeleteRiderAssignment(), 3],
  ['unassigning a trainer', () => useDeleteTrainerAssignment(), 3],
] as const;

describe('familiarity line refreshes after a rider or trainer changes (Equoria-40uae)', () => {
  it.each(cases)(
    '%s refetches the horse familiarity query',
    async (_name, useMutationHook, vars) => {
      const { wrapper, reads } = setup();
      const { result } = renderHook(
        () => ({ familiarity: useHorseStaffFamiliarity(7), mutation: useMutationHook() }),
        { wrapper }
      );
      await waitFor(() => expect(result.current.familiarity.isSuccess).toBe(true));
      expect(reads()).toBe(1);

      await act(async () => {
        await (result.current.mutation.mutateAsync as (v: unknown) => Promise<unknown>)(vars);
      });
      await waitFor(() => expect(reads()).toBe(2));
    }
  );
});
