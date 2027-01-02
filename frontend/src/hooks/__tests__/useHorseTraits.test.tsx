/**
 * Unit Tests: useHorseTraits hooks + pure mappers
 *
 * Covers the horse trait classification and the data feeding the detail modal.
 *
 * Network boundary stubbed with MSW per-test `server.use(...)` overrides —
 * NOT vi.mock of the api-client. This exercises the real api-client fetch +
 * `{ success, data }` unwrap and the hook mappers against the ACTUAL backend
 * GET /traits/horse/:horseId JSON shape.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import {
  useHorseTraits,
  useMarkTraitsSeen,
  mapHorseTraits,
  humanizeTraitKey,
  type RawHorseTraits,
} from '../useHorseTraits';
import { server } from '../../test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/* Real backend-shaped payloads (post `{ success, data }` unwrap = data). */
const realHorseTraits: RawHorseTraits = {
  horseId: 42,
  horseName: 'TestFixture-Trait-Horse',
  bondScore: 50,
  age: 4,
  traits: {
    positive: [
      {
        name: 'resilient',
        definition: {
          type: 'positive',
          rarity: 'common',
          description: 'Takes challenges in stride.',
          category: 'epigenetic',
        },
      },
    ],
    negative: [
      {
        name: 'nervous',
        definition: {
          type: 'negative',
          rarity: 'common',
          description: 'Easily startled by new situations.',
          category: 'epigenetic',
        },
      },
    ],
    // Equoria-6dace: the backend sends a COUNT of hidden traits, never names.
    hiddenCount: 2,
  },
  summary: { totalTraits: 4, visibleTraits: 2, hiddenTraits: 2 },
};

describe('useHorseTraits — pure mappers', () => {
  describe('mapHorseTraits', () => {
    it('classifies positive and negative traits authoritatively from the backend buckets', () => {
      const view = mapHorseTraits(realHorseTraits);
      // Sentinel-positive: a known positive and a known negative render distinctly.
      expect(view.positive).toHaveLength(1);
      expect(view.positive[0]).toMatchObject({
        key: 'resilient',
        name: 'Resilient',
        valence: 'positive',
      });
      expect(view.positive[0].description).toBe('Takes challenges in stride.');
      expect(view.negative).toHaveLength(1);
      expect(view.negative[0]).toMatchObject({
        key: 'nervous',
        name: 'Nervous',
        valence: 'negative',
      });
      // hidden names are NOT revealed — only counted.
      expect(view.hiddenCount).toBe(2);
      expect(view.totalTraits).toBe(4);
    });

    it('shows the authored label and never carries the rarity (owner rulings 2026-10-23, 2026-10-27 q112)', () => {
      const view = mapHorseTraits({
        traits: {
          positive: [
            {
              name: 'peopleTrusting',
              definition: {
                label: 'People Trusting',
                type: null,
                rarity: 'rare',
                category: 'epigenetic',
              },
            },
          ],
          negative: [],
          hiddenCount: 0,
        },
      });
      expect(view.positive[0].name).toBe('People Trusting');
      expect(view.positive[0]).not.toHaveProperty('rarity');
    });

    it('is total/defensive on missing/null shapes', () => {
      expect(mapHorseTraits(null)).toEqual({
        positive: [],
        negative: [],
        // Dormant traits are shown since owner ruling q213 (2026-10-28).
        dormant: [],
        hiddenCount: 0,
        totalTraits: 0,
      });
      expect(mapHorseTraits({})).toEqual({
        positive: [],
        negative: [],
        // Dormant traits are shown since owner ruling q213 (2026-10-28).
        dormant: [],
        hiddenCount: 0,
        totalTraits: 0,
      });
      expect(mapHorseTraits({ traits: { positive: [{ name: '' }, {}] } }).positive).toHaveLength(0);
    });
  });

  describe('humanizeTraitKey', () => {
    it('title-cases snake and camel keys', () => {
      expect(humanizeTraitKey('resilient')).toBe('Resilient');
      expect(humanizeTraitKey('show_calm')).toBe('Show Calm');
      expect(humanizeTraitKey('crowdReady')).toBe('Crowd Ready');
      expect(humanizeTraitKey('')).toBe('Unknown Trait');
    });
  });
});

describe('useHorseTraits hooks', () => {
  let queryClient: QueryClient;
  let wrapper: ({ children }: { children: ReactNode }) => ReactElement;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  });

  it('useHorseTraits fetches /traits/horse/:id and maps the classification', async () => {
    server.use(
      http.get(`${base}/api/v1/traits/horse/42`, () =>
        HttpResponse.json({ success: true, data: realHorseTraits })
      )
    );
    const { result } = renderHook(() => useHorseTraits(42), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.positive[0].name).toBe('Resilient');
    expect(result.current.data?.negative[0].valence).toBe('negative');
    expect(result.current.data?.hiddenCount).toBe(2);
  });

  it('does not fetch when horseId is 0', async () => {
    const { result } = renderHook(() => useHorseTraits(0), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('a read begun before the traits were seen does not bring the glow back', async () => {
    let seen = false;
    let reads = 0;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(`${base}/api/v1/traits/horse/42`, async () => {
        // What the server held when the read was asked.
        const isNew = !seen;
        reads += 1;
        if (reads === 2) await held;
        return HttpResponse.json({
          success: true,
          data: { traits: { positive: [{ name: 'resilient', isNew }] } },
        });
      }),
      http.post(`${base}/api/v1/traits/horse/42/seen`, () => {
        seen = true;
        return HttpResponse.json({ success: true, data: {} });
      })
    );
    const { result } = renderHook(
      () => ({ read: useHorseTraits(42), markSeen: useMarkTraitsSeen(42) }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.read.data?.positive[0].isNew).toBe(true));

    act(() => {
      void result.current.read.refetch();
    });
    await waitFor(() => expect(reads).toBe(2));
    await act(() => result.current.markSeen.mutateAsync());
    release();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    // Let the late answer arrive before looking.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(queryClient.getQueryData(['horse', 42, 'traits'])).toMatchObject({
      positive: [{ key: 'resilient', isNew: false }],
    });
  });
});
