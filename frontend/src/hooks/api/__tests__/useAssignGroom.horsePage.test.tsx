/**
 * Assigning a groom refreshes what the horse's page and the reminders read, so going
 * straight back never shows "No groom assigned" (Equoria-hxt2t).
 *
 * Real hooks and a real QueryClient; the HTTP boundary is MSW.
 */

import React from 'react';
import { it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { useAssignGroom } from '../useGrooms';
import { useCareStatus, useUngroomedToday } from '../useGroomCare';
import { useHorseStaffFamiliarity } from '../useHorses';
import { useNextActions } from '../useNextActions';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

it('the care status, familiarity, evening reminder and next actions are read again', async () => {
  const reads = { care: 0, familiarity: 0, otherHorse: 0, tonight: 0, next: 0 };
  const count = (key: keyof typeof reads, data: unknown) => () => {
    reads[key] += 1;
    return HttpResponse.json({ success: true, data });
  };
  server.use(
    http.get(`${base}/api/v1/grooms/care/ungroomed-today`, count('tonight', { horses: [] })),
    http.get(`${base}/api/v1/grooms/care/7`, count('care', { horseId: 7, groom: null })),
    http.get(
      `${base}/api/v1/horses/7/staff-familiarity`,
      count('familiarity', { horseId: 7, relationships: [] })
    ),
    // The groom may have been with this horse until now: their line changes too.
    http.get(
      `${base}/api/v1/horses/8/staff-familiarity`,
      count('otherHorse', { horseId: 8, relationships: [] })
    ),
    http.get(`${base}/api/v1/next-actions`, count('next', { actions: [] }))
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({
      care: useCareStatus(7),
      familiarity: useHorseStaffFamiliarity(7),
      otherHorse: useHorseStaffFamiliarity(8),
      tonight: useUngroomedToday(),
      next: useNextActions(),
      assign: useAssignGroom(),
    }),
    { wrapper }
  );
  const every = (n: number) => ({ care: n, familiarity: n, otherHorse: n, tonight: n, next: n });
  await waitFor(() => expect(reads).toEqual(every(1)));

  await act(async () => {
    await result.current.assign.mutateAsync({ groomId: 5, horseId: 7 });
  });
  await waitFor(() => expect(reads).toEqual(every(2)));
});
