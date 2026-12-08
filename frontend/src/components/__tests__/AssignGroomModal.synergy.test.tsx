/**
 * AssignGroomModal — the Assign Groom screen says nothing about fit
 * (Equoria-t8i6m).
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-517 B (2026-12-08): a groom's
 * personality is positive, neutral or negative for each horse temperament, and
 * each groom has hidden likes and dislikes for horses; the Assign Groom screen
 * shows nothing about fit, personality included, until the groom's stars reveal
 * it. How a revealed like or dislike should appear on this screen has no ruling
 * yet, so the screen shows none and asks the synergy route for nothing.
 *
 * Old contracts: a synergy badge per groom row for a horse with a temperament,
 * first '+25% bonding' / '-15% bonding' (Equoria-atb6), then 'Personalities
 * suit each other' / 'Personalities clash' (Equoria-tj2j9).
 *
 * Real GroomsPage, MyGroomsDashboard, AssignGroomModal and hooks; MSW serves the
 * default groom roster (one hired groom) and horse list (Midnight Dream #2 is
 * Willing). The synergy route is served here the way it used to answer, so a
 * screen that still asked for it, or still drew a fit chip, fails.
 */

import React from 'react';
import { act, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, expectTypeOf } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw/server';
import type { SynergyPreview } from '../../hooks/api/useGrooms';
import type { GroomProfile, groomsApi } from '../../lib/api-client';
import type { PoolGroom, PoolRider } from '../../lib/api/staffPoolTypes';
import type { GroomPersonality } from '../../types/groomPersonality';
import { MockAuthProvider } from '@/test/utils';
import GroomsPage from '../../pages/GroomsPage';
import type AssignGroomModal from '../AssignGroomModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

type SynergyResponse = Awaited<ReturnType<typeof groomsApi.getSynergy>>;

function renderAt(path: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <GroomsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('AssignGroomModal — nothing about fit (Q-DESK-517 B, Equoria-t8i6m)', () => {
  it('uses canonical personalities for available grooms', () => {
    type AvailableGrooms = NonNullable<
      React.ComponentProps<typeof AssignGroomModal>['availableGrooms']
    >;
    expectTypeOf<AvailableGrooms[number]['personality']>().toEqualTypeOf<GroomPersonality>();
  });

  it('types the synergy answer as revealed likes and dislikes in words only', () => {
    expectTypeOf<SynergyResponse>().toEqualTypeOf<{
      known: Array<{ heading: string; label: string; note: string }>;
    }>();
    expectTypeOf<SynergyPreview>().toEqualTypeOf<SynergyResponse>();
  });

  it('uses canonical personalities in groom growth responses', () => {
    expectTypeOf<
      NonNullable<GroomProfile['growth']>['personality']
    >().toEqualTypeOf<GroomPersonality>();
    expectTypeOf<
      NonNullable<PoolGroom['growth']>['personality']
    >().toEqualTypeOf<GroomPersonality>();
    expectTypeOf<NonNullable<PoolRider['growth']>['personality']>().toEqualTypeOf<string>();
  });

  it('shows no fit chip and asks for no fit for a horse with a temperament', async () => {
    let synergyRequests = 0;
    server.use(
      http.get(`${base}/api/v1/grooms/:groomId/horses/:horseId/synergy`, () => {
        synergyRequests += 1;
        return HttpResponse.json({
          success: true,
          data: {
            fit: 'positive',
            temperament: 'Willing',
            personality: 'gentle',
            synergyModifier: 0.25,
            message: '+25% bonding (Willing x gentle)',
            known: [{ heading: 'Temperaments', label: 'Willing', note: 'Strength' }],
          },
        });
      })
    );

    renderAt('/grooms?horseId=2');
    const dialog = await screen.findByTestId('assign-groom-modal');
    expect(within(dialog).getByText('Midnight Dream')).toBeInTheDocument();
    expect(within(dialog).getByText('Alice Thornton')).toBeInTheDocument();

    // Let any per-row request and render settle before checking for absence.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(synergyRequests).toBe(0);
    expect(within(dialog).queryByTestId('groom-row-synergy-badge')).not.toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(
      /suit|clash|personalit|gentle|bonding|strength|weakness|favorite|%/i
    );
  });
});
