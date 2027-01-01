/**
 * Taking a groom off a horse refreshes what the horse's page and the next actions read, so
 * neither still names the groom (Equoria-1uuih). A refused or unanswered one reads none of
 * them again (Equoria-oiwo1).
 *
 * Real hooks and a real QueryClient; the HTTP boundary is MSW.
 */

import React from 'react';
import { it, expect } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { useDeleteAssignment } from '../useGrooms';
import { useCareStatus } from '../useGroomCare';
import { useHorseStaffFamiliarity } from '../useHorses';
import { useNextActions } from '../useNextActions';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

it.each([
  ['done', () => HttpResponse.json({ success: true }), 2],
  ['refused', () => HttpResponse.json({ success: false, message: 'no' }, { status: 400 }), 1],
  ['unanswered', () => HttpResponse.error(), 1],
])('after a %s unassign the horse page reads are as expected', async (_name, answer, times) => {
  const reads = { care: 0, familiarity: 0, next: 0 };
  const count = (key: keyof typeof reads, data: unknown) => () => {
    reads[key] += 1;
    return HttpResponse.json({ success: true, data });
  };
  server.use(
    http.get(`${base}/api/v1/grooms/care/7`, count('care', { horseId: 7, groom: null })),
    http.get(
      `${base}/api/v1/horses/7/staff-familiarity`,
      count('familiarity', { horseId: 7, relationships: [] })
    ),
    http.get(`${base}/api/v1/next-actions`, count('next', { actions: [] })),
    http.delete(`${base}/api/v1/groom-assignments/3`, answer)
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
      next: useNextActions(),
      unassign: useDeleteAssignment(),
    }),
    { wrapper }
  );
  const every = (n: number) => ({ care: n, familiarity: n, next: n });
  await waitFor(() => expect(reads).toEqual(every(1)));

  await act(async () => {
    await result.current.unassign.mutateAsync(3).catch(() => undefined);
  });
  await new Promise((resolve) => setTimeout(resolve, 250));
  await waitFor(() => expect(reads).toEqual(every(times)));
});
