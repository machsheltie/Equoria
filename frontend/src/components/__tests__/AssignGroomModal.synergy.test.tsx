/**
 * AssignGroomModal — Synergy preview tests (Equoria-atb6 / 31D-FE-2).
 *
 * Verifies:
 *   1. Synergy badge renders per groom row when horseTemperament is non-null
 *      AND the pairing's fit is positive or negative, in words only.
 *   2. Synergy badge is hidden when the fit is neutral (silence-is-golden — no
 *      clutter for non-matching pairs).
 *
 * Owner ruling Q-DESK-505 (2026-12-07, Equoria-tj2j9) with q164 (words, not
 * numbers): the route sends the fit as a word and the chip shows no number.
 * Old contract: the route sent synergyModifier (0.25 / -0.15) and the chip read
 * '+25% bonding' / '-15% bonding'. The chip's words are the existing familiarity
 * phrases ('Personalities suit each other' / 'Personalities clash') until Stacey
 * answers Equoria-qwuos.
 *   3. Synergy badges are NOT rendered for any groom when horseTemperament is
 *      null (legacy horse) — no fetches fire, no N+1 storm.
 *
 * Uses global.fetch stub to control the per-pair synergy endpoint response.
 * Matches the existing global.fetch pattern used in HorseDetailPage tests
 * (no vi.mock of api-client, per CLAUDE.md frontend testing philosophy).
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { expectTypeOf, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SynergyPreview } from '../../hooks/api/useGrooms';
import type { Groom, GroomProfile, groomsApi } from '../../lib/api-client';
import type { PoolGroom, PoolRider } from '../../lib/api/staffPoolTypes';
import type { GroomPersonality } from '../../types/groomPersonality';
import { BrowserRouter } from '../../test/utils';
import AssignGroomModal from '../AssignGroomModal';

const mockAvailableGrooms: Groom[] = [
  {
    id: 1,
    name: 'Sarah Johnson',
    personality: 'patient',
    experience: 8,
    sessionRate: 100,
    isActive: true,
    availableSlots: 2,
    currentAssignments: 2,
    maxAssignments: 4,
  },
  {
    id: 2,
    name: 'Mike Rodriguez',
    personality: 'strict',
    experience: 5,
    sessionRate: 75,
    isActive: true,
    availableSlots: 1,
    currentAssignments: 2,
    maxAssignments: 3,
  },
];

type SynergyResponse = Awaited<ReturnType<typeof groomsApi.getSynergy>>;

const originalFetch = global.fetch;

type Fit = SynergyResponse['fit'];

/**
 * Stub the synergy endpoint. Returns per-pair shapes keyed by groomId:
 *   groomId 1 (patient) — Nervous horse → positive
 *   groomId 2 (strict)  — Nervous horse → negative
 */
function makeSynergyFetch(fitByGroomId: Record<number, Fit>) {
  return vi.fn(((url: RequestInfo | URL) => {
    const urlStr = typeof url === 'string' ? url : url.toString();
    const match = urlStr.match(/\/api\/v1\/grooms\/(\d+)\/horses\/(\d+)\/synergy/);
    if (match) {
      const groomId = Number(match[1]);
      const fit = fitByGroomId[groomId] ?? 'neutral';
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              fit,
              temperament: 'Nervous',
              personality: groomId === 1 ? 'patient' : 'strict',
            } satisfies SynergyResponse,
          }),
      } as Response);
    }
    // Fallback for any other request the modal might issue
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ success: true, data: {} }),
    } as Response);
  }) as typeof fetch);
}

function renderModal(props: { horseTemperament?: string | null; fetchImpl?: typeof fetch }) {
  if (props.fetchImpl) global.fetch = props.fetchImpl;
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AssignGroomModal
          isOpen={true}
          onClose={() => {}}
          horseId={42}
          horseName="Nervous Nelly"
          availableGrooms={mockAvailableGrooms}
          horseTemperament={props.horseTemperament ?? null}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

describe('AssignGroomModal — Synergy Preview (Equoria-atb6)', () => {
  test('uses canonical personalities for available grooms', () => {
    type AvailableGrooms = NonNullable<
      React.ComponentProps<typeof AssignGroomModal>['availableGrooms']
    >;
    expectTypeOf<AvailableGrooms[number]['personality']>().toEqualTypeOf<GroomPersonality>();
  });

  test('uses canonical personalities in the synergy client and query', () => {
    expectTypeOf<SynergyResponse['personality']>().toEqualTypeOf<GroomPersonality | null>();
    expectTypeOf<SynergyPreview>().toEqualTypeOf<SynergyResponse>();
  });

  test('uses canonical personalities in groom growth responses', () => {
    expectTypeOf<
      NonNullable<GroomProfile['growth']>['personality']
    >().toEqualTypeOf<GroomPersonality>();
    expectTypeOf<
      NonNullable<PoolGroom['growth']>['personality']
    >().toEqualTypeOf<GroomPersonality>();
    expectTypeOf<NonNullable<PoolRider['growth']>['personality']>().toEqualTypeOf<string>();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  test('renders positive synergy badge in words when temperament present + matching personality', async () => {
    renderModal({
      horseTemperament: 'Nervous',
      fetchImpl: makeSynergyFetch({ 1: 'positive', 2: 'neutral' }),
    });

    // Wait for the patient groom's badge to render
    const badges = await screen.findAllByTestId('groom-row-synergy-badge');
    expect(badges.length).toBe(1);
    expect(badges[0]).toHaveAttribute('data-synergy-sign', 'positive');
    expect(badges[0]).toHaveTextContent('Personalities suit each other');
    // Q-DESK-505 + q164: no number, percentage or tooltip behind the words.
    expect(badges[0].textContent).not.toMatch(/\d|%/);
    expect(badges[0]).not.toHaveAttribute('title');
  });

  test('renders negative synergy badge in words when the fit is negative', async () => {
    renderModal({
      horseTemperament: 'Nervous',
      fetchImpl: makeSynergyFetch({ 1: 'neutral', 2: 'negative' }),
    });

    const badges = await screen.findAllByTestId('groom-row-synergy-badge');
    expect(badges.length).toBe(1);
    expect(badges[0]).toHaveAttribute('data-synergy-sign', 'negative');
    expect(badges[0]).toHaveTextContent('Personalities clash');
    expect(badges[0].textContent).not.toMatch(/\d|%/);
    expect(badges[0]).not.toHaveAttribute('title');
  });

  test('hides synergy badge entirely when the fit is neutral (silence-is-golden)', async () => {
    renderModal({
      horseTemperament: 'Nervous',
      fetchImpl: makeSynergyFetch({ 1: 'neutral', 2: 'neutral' }),
    });

    // Wait for the modal + grooms to render
    await screen.findByText('Sarah Johnson');
    // Give the fetch a beat to resolve
    await waitFor(() => {
      expect(screen.queryAllByTestId('groom-row-synergy-badge').length).toBe(0);
    });
  });

  test('does NOT fire synergy fetches when horseTemperament is null', async () => {
    const fetchSpy = makeSynergyFetch({ 1: 'positive', 2: 'positive' });
    renderModal({ horseTemperament: null, fetchImpl: fetchSpy });

    await screen.findByText('Sarah Johnson');
    // No synergy badges anywhere — the conditional gate prevents the hook from
    // mounting at all when temperament is null.
    expect(screen.queryAllByTestId('groom-row-synergy-badge').length).toBe(0);

    // Sentinel: confirm no synergy URL was ever requested.
    const synergyCalls = (fetchSpy as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c) => {
        const url = c[0];
        const urlStr = typeof url === 'string' ? url : (url as URL).toString();
        return urlStr.includes('/synergy');
      }
    );
    expect(synergyCalls.length).toBe(0);
  });
});
