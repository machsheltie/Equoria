/**
 * Staff marketplace refresh hooks — balance invalidation (Equoria-7rh8m, audit F2).
 *
 * A paid refresh of the groom or trainer offers spends coins server-side
 * (groom 100, trainer 50 in the paid case). The live balance lives under
 * ['profile'], so each refresh mutation must invalidate it on success, the way
 * useShoeHorse does (Equoria-z3yv3). A refused refresh spends nothing, so it must
 * not invalidate the balance.
 *
 * Test contract changed by owner ruling Q-DESK-873 (2026-12-18, Equoria-cs5sh.7): every
 * player sees one shared list of riders for hire. Old contract: riders had a paid
 * Refresh of private offers too, checked here. It is gone; what a rider hire does to the
 * balance is checked in RiderList.hireBalance and useHireRiderFromPool.
 *
 * Contract changed by Equoria-6ylxn.4. Old: the hooks took `true` for a paid refresh.
 * New: they take the fee the pressed button showed, and send it as `price`.
 *
 * Real hooks and api-client run; only the network is stubbed (MSW).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import React from 'react';
import { server } from '@/test/msw/server';
import { useRefreshMarketplace } from '../useGrooms';
import { useRefreshTrainerMarketplace } from '../useTrainers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const cases = [
  {
    name: 'groom',
    path: '/api/v1/groom-marketplace/refresh',
    useHook: useRefreshMarketplace,
    fee: 100,
    data: { grooms: [], refreshCost: 0, canRefreshFree: true, refreshCount: 1 },
  },
  {
    name: 'trainer',
    path: '/api/v1/trainers/marketplace/refresh',
    useHook: useRefreshTrainerMarketplace,
    fee: 50,
    data: { trainers: [], refreshCost: 0, canRefreshFree: true, refreshCount: 1 },
  },
] as const;

function wrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe.each(cases)('$name marketplace refresh — balance invalidation (Equoria-7rh8m)', (c) => {
  it('invalidates ["profile"] (the live balance) after a successful refresh', async () => {
    server.use(
      http.post(`${base}${c.path}`, () => HttpResponse.json({ success: true, data: c.data }))
    );
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => c.useHook(), { wrapper: wrapper(qc) });
    await act(async () => {
      result.current.mutate(c.fee);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const calledKeys = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey);
    expect(calledKeys).toContainEqual(['profile']);
  });

  it('does not invalidate ["profile"] when the refresh is refused', async () => {
    server.use(
      http.post(`${base}${c.path}`, () =>
        HttpResponse.json({ success: false, message: 'refused' }, { status: 400 })
      )
    );
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => c.useHook(), { wrapper: wrapper(qc) });
    await act(async () => {
      result.current.mutate(c.fee);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    const calledKeys = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey);
    expect(calledKeys).not.toContainEqual(['profile']);
  });
});
