/**
 * useHorses Hook Tests (Story 8.3: Horse Management Live)
 *
 * Tests that horse hooks fetch real data via MSW:
 * - useHorses: returns HorseListItemDto[] (the list wire shape) from GET /api/v1/horses
 * - useHorse: returns single HorseSummary (the detail wire shape) from GET /api/v1/horses/:id
 * - useHorse(999): surfaces 404 error
 * - horseQueryKeys: correct query key structure
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useHorses, useHorse, horseQueryKeys } from '../useHorses';

// ─── Test wrapper ─────────────────────────────────────────────────────────────

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

// ─── useHorses ────────────────────────────────────────────────────────────────

describe('useHorses', () => {
  it('returns an array of horses from MSW', async () => {
    const { result } = renderHook(() => useHorses(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(Array.isArray(result.current.data)).toBe(true);
    expect(result.current.data).toHaveLength(2);
  });

  it('returns horse with correct id and name', async () => {
    const { result } = renderHook(() => useHorses(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const first = result.current.data?.[0];
    expect(first?.id).toBe(1);
    expect(first?.name).toBe('Storm Runner');
  });

  // The list sends horseListSelect's row (Equoria-apik2, Equoria-uzgyc): `breed`
  // as {id,name}, `sex`, flat stat columns. It never sends `gender`, a nested
  // `stats` object or `disciplineScores`; those reads belong to useHorse.
  it('returns horse with breed {id,name} and sex, not gender', async () => {
    const { result } = renderHook(() => useHorses(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const first = result.current.data?.[0];
    expect(first?.breed).toEqual({ id: 1, name: 'Thoroughbred' });
    expect(first?.sex).toBe('Stallion');
    expect(first).not.toHaveProperty('gender');
  });

  it('returns horse with flat stat columns, not a nested stats object', async () => {
    const { result } = renderHook(() => useHorses(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const first = result.current.data?.[0];
    expect(first).not.toHaveProperty('stats');
    expect(first?.speed).toBe(75);
    expect(first?.stamina).toBe(70);
  });

  it('does not carry disciplineScores (a detail-read field)', async () => {
    const { result } = renderHook(() => useHorses(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const first = result.current.data?.[0];
    expect(first).not.toHaveProperty('disciplineScores');
  });
});

// ─── useHorse (single) ────────────────────────────────────────────────────────

describe('useHorse', () => {
  it('returns a single horse with correct id and name', async () => {
    const { result } = renderHook(() => useHorse(1), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.id).toBe(1);
    expect(result.current.data?.name).toBe('Storm Runner');
  });

  it('returns horse with healthStatus', async () => {
    const { result } = renderHook(() => useHorse(1), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.healthStatus).toBe('Good');
  });

  // The detail read sends the whole Horse row (Equoria-yzmos): the stats are
  // flat columns, `sex` not `gender`, `breed` the relation object. useHorse
  // returns that payload as sent (the page normalizes it later).
  it('returns horse with flat stat columns, not a nested stats object', async () => {
    const { result } = renderHook(() => useHorse(1), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.agility).toBe(65);
    expect(result.current.data?.strength).toBe(60);
    expect(result.current.data).not.toHaveProperty('stats');
  });

  it('returns horse with breed as the relation object and sex, not gender', async () => {
    const { result } = renderHook(() => useHorse(1), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.breed).toMatchObject({ id: 1, name: 'Thoroughbred' });
    expect(result.current.data?.sex).toBe('Stallion');
    expect(result.current.data).not.toHaveProperty('gender');
  });

  it('returns horse with disciplineScores', async () => {
    const { result } = renderHook(() => useHorse(1), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // The detail read sends the horse's disciplineScores JSON column; the list
    // does not (moved here from the useHorses block, Equoria-uzgyc).
    expect(result.current.data?.disciplineScores).toBeDefined();
    expect(result.current.data?.disciplineScores.dressage).toBe(45);
    expect(result.current.data?.disciplineScores.showJumping).toBe(55);
  });

  it('is disabled when horseId is 0 (falsy)', () => {
    const { result } = renderHook(() => useHorse(0), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe('idle');
  });
});

// ─── useHorse error (404) ─────────────────────────────────────────────────────

describe('useHorse 404 error', () => {
  it('surfaces an error for horse id 999 (not found)', async () => {
    const { result } = renderHook(() => useHorse(999), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeDefined();
  });

  it('does not return data on 404', async () => {
    const { result } = renderHook(() => useHorse(999), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

// ─── horseQueryKeys ────────────────────────────────────────────────────────────

describe('horseQueryKeys', () => {
  it('all key is ["horses"]', () => {
    expect(horseQueryKeys.all).toEqual(['horses']);
  });

  it('detail key includes horseId', () => {
    expect(horseQueryKeys.detail(42)).toEqual(['horses', 42]);
  });
});
