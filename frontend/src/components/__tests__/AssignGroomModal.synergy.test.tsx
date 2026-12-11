/**
 * AssignGroomModal — nothing about personality fit; only what the groom's stars
 * have revealed about this horse (Equoria-t8i6m, Equoria-07ymp).
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-517 B (2026-12-08): a groom's
 * personality is positive, neutral or negative for each horse temperament, and
 * each groom has hidden likes and dislikes for horses; the Assign Groom screen
 * shows nothing about fit, personality included, until the groom's stars reveal
 * it. Owner ruling Q-DESK-547 A (2026-12-09): under the groom's name, one short
 * line lists only the revealed likes and dislikes that apply to this horse, in the
 * profile's words; personality fit is never shown there.
 *
 * Old contracts: a synergy badge per groom row for a horse with a temperament,
 * first '+25% bonding' / '-15% bonding' (Equoria-atb6), then 'Personalities
 * suit each other' / 'Personalities clash' (Equoria-tj2j9); then (Equoria-t8i6m)
 * no line and no synergy request at all.
 *
 * Real GroomsPage, MyGroomsDashboard, AssignGroomModal and hooks; MSW serves the
 * default groom roster (one hired groom) and horse list (Midnight Dream #2 is
 * Willing). The synergy route is served here the way it used to answer, extra
 * fields included, so a screen that still drew a fit chip fails.
 */

import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
import type AssignGroomModal from '../groom/AssignGroomModal';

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

describe('AssignGroomModal — revealed likes and dislikes only, never fit (Q-DESK-517 B, Q-DESK-547 A)', () => {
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

  it("shows one line of the groom's revealed likes and dislikes for this horse, and no fit", async () => {
    let synergyRequests = 0;
    server.use(
      http.get(`${base}/api/v1/grooms/:groomId/horses/:horseId/synergy`, () => {
        synergyRequests += 1;
        return HttpResponse.json({
          success: true,
          data: {
            // A stale or wrong server must not make the screen draw a fit.
            fit: 'positive',
            temperament: 'Willing',
            personality: 'gentle',
            synergyModifier: 0.25,
            message: '+25% bonding (Willing x gentle)',
            known: [
              { heading: 'Temperaments', label: 'Willing', note: 'Strength' },
              { heading: 'Horse traits', label: 'Brave', note: 'Weakness' },
              { heading: 'Favorite breeds', label: 'Thoroughbred', note: 'Favorite' },
            ],
          },
        });
      })
    );

    renderAt('/grooms?horseId=2');
    const dialog = await screen.findByTestId('assign-groom-modal');
    expect(within(dialog).getByText('Midnight Dream')).toBeInTheDocument();
    expect(within(dialog).getByText('Alice Thornton')).toBeInTheDocument();

    const line = await within(dialog).findByTestId('groom-row-revealed');
    expect(line).toHaveTextContent('Willing (Strength), Brave (Weakness), Thoroughbred (Favorite)');
    expect(synergyRequests).toBe(1);
    expect(within(dialog).queryByTestId('groom-row-synergy-badge')).not.toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/suit|clash|personalit|gentle|bonding|%/i);
  });

  it('shows no line when nothing the groom has revealed applies to this horse', async () => {
    let synergyRequests = 0;
    server.use(
      http.get(`${base}/api/v1/grooms/:groomId/horses/:horseId/synergy`, () => {
        synergyRequests += 1;
        return HttpResponse.json({ success: true, data: { known: [] } });
      })
    );

    renderAt('/grooms?horseId=2');
    const dialog = await screen.findByTestId('assign-groom-modal');
    expect(within(dialog).getByText('Alice Thornton')).toBeInTheDocument();
    await waitFor(() => expect(synergyRequests).toBe(1));
    // Let the answer render before checking for absence.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(within(dialog).queryByTestId('groom-row-revealed')).not.toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(
      /suit|clash|personalit|gentle|bonding|strength|weakness|favorite|%/i
    );
  });

  it('keeps the screen working and says nothing when the read fails', async () => {
    let synergyRequests = 0;
    server.use(
      http.get(`${base}/api/v1/grooms/:groomId/horses/:horseId/synergy`, () => {
        synergyRequests += 1;
        return HttpResponse.json({ success: false, message: 'busy' }, { status: 500 });
      })
    );

    renderAt('/grooms?horseId=2');
    const dialog = await screen.findByTestId('assign-groom-modal');
    expect(within(dialog).getByText('Alice Thornton')).toBeInTheDocument();
    // The screen did ask, and the failure is what it is showing nothing for.
    await waitFor(() => expect(synergyRequests).toBeGreaterThanOrEqual(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(within(dialog).queryByTestId('groom-row-revealed')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Alice Thornton')).toBeInTheDocument();
  });
});
