/**
 * GroomDetailPanel Component Tests (Equoria-cbkw, Equoria-car5d.2, Equoria-iuh5v)
 *
 * Assignment history and revealed Staff Growth discoveries are still rendered
 * when the retired talent tree is no longer available. Stored traitsShaped
 * entries (raw trait code names) never reach the screen.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import GroomDetailPanel from '../GroomDetailPanel';
import * as useGroomsModule from '../../../hooks/api/useGrooms';

type Q<T> = {
  data: T | undefined;
  isLoading: boolean;
  error: unknown;
};

function profileResult(over: Partial<Q<unknown>>): any {
  return { data: undefined, isLoading: false, error: null, ...over };
}

afterEach(() => {
  vi.restoreAllMocks();
});

function spyHooks(
  logs: Q<unknown>,
  // Equoria-xlw03: the panel also reads the groom's profile for its discoveries.
  profile: Q<unknown> = profileResult({ isLoading: true })
) {
  vi.spyOn(useGroomsModule, 'useGroomProfile').mockReturnValue(profile as never);
  vi.spyOn(useGroomsModule, 'useGroomAssignmentLogs').mockReturnValue(logs as never);
}

function renderPanel() {
  return render(<GroomDetailPanel groomId={7} enabled />);
}

describe('GroomDetailPanel (Equoria-cbkw)', () => {
  // Q-3A: Staff Growth replaces the old talent tree as the groom progression system.
  it('shows discoveries and assignment history without the retired talent tree', () => {
    spyHooks(profileResult({ data: [] }));
    renderPanel();

    expect(screen.getByTestId('groom-assignment-log-section-7')).toBeInTheDocument();
    expect(screen.getByTestId('groom-discovery-section-7')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Talents' })).not.toBeInTheDocument();
  });

  // Owner ruling 2026-10-21 (Equoria-dea06): grooms are fixed NPCs and never
  // gain XP. Old contract: each log row showed "XP gained: n". New: no XP row.
  // Equoria-iuh5v, owner rulings 2026-10-23 (players never see code names) and
  // 2026-10-19 (hidden trait names are private). Old contract: each row showed its
  // stored traitsShaped entries as raw chips ('brave', 'calm'). New: no chips.
  it('renders assignment-log rows with milestones, no XP and no stored trait names', () => {
    const logs = [
      {
        id: 11,
        groomId: 7,
        horseId: 3,
        horse: { id: 3, name: 'Comet' },
        assignedAt: '2026-05-01T00:00:00.000Z',
        unassignedAt: '2026-05-10T00:00:00.000Z',
        milestonesCompleted: 4,
        xpGained: 120,
        traitsShaped: ['brave', 'calm'],
      },
    ];
    spyHooks(profileResult({ data: logs }));
    renderPanel();

    const row = screen.getByTestId('groom-log-11');
    expect(within(row).getByText('Comet')).toBeInTheDocument();
    expect(within(row).getByTestId('groom-log-milestones-11')).toHaveTextContent('4');
    expect(within(row).queryByTestId('groom-log-xp-11')).not.toBeInTheDocument();
    expect(within(row).queryByText(/XP/)).not.toBeInTheDocument();
    expect(within(row).queryByTestId('groom-log-traits-11')).not.toBeInTheDocument();
    expect(within(row).queryByText('brave')).not.toBeInTheDocument();
    expect(within(row).queryByText('calm')).not.toBeInTheDocument();
  });

  it('shows the empty assignment-history state (no list) when logs are empty', () => {
    spyHooks(profileResult({ data: [] }));
    renderPanel();
    expect(screen.getByTestId('groom-logs-empty-7')).toBeInTheDocument();
    expect(screen.queryByTestId('groom-logs-list-7')).not.toBeInTheDocument();
  });

  it('shows the assignment-history loading placeholder while the query is loading', () => {
    spyHooks(profileResult({ isLoading: true }));
    renderPanel();
    expect(screen.getByTestId('groom-logs-loading-7')).toBeInTheDocument();
  });

  it('shows the assignment-history error placeholder when the query errors', () => {
    spyHooks(profileResult({ error: new Error('boom') }));
    renderPanel();
    expect(screen.getByTestId('groom-logs-error-7')).toBeInTheDocument();
  });
});

// Owner rulings 2026-10-28 (q160, Equoria-xlw03): the panel shows what the groom has
// revealed of its hidden items, with the rest as undiscovered slots.
describe('GroomDetailPanel — discoveries (Equoria-xlw03)', () => {
  it('shows only the revealed items, by kind, and the rest as undiscovered', () => {
    const growth = {
      starLevel: 'novice',
      stars: 2,
      levelLabel: 'Novice',
      personality: 'gentle',
      totalItems: 12,
      revealedCount: 3,
      categories: [
        {
          label: 'Horse traits',
          total: 4,
          revealed: [{ label: 'Brave', sign: 'positive', note: 'Strength' }],
        },
        {
          label: 'Disciplines',
          total: 4,
          revealed: [{ label: 'Dressage', sign: 'negative', note: 'Weakness' }],
        },
        { label: 'Temperaments', total: 2, revealed: [] },
        {
          label: 'Favorite breeds',
          total: 2,
          revealed: [{ label: 'Arabian', sign: 'positive', note: 'Favorite' }],
        },
      ],
    };
    spyHooks(profileResult({ data: [] }), profileResult({ data: { growth } }));
    renderPanel();

    const panel = screen.getByTestId('groom-discovery-panel');
    expect(within(panel).getByText('3 / 12 revealed')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('discovery-category-0')).getByText('Brave')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('discovery-category-0')).getAllByText('Not yet discovered')
    ).toHaveLength(3);
    expect(
      within(screen.getByTestId('discovery-category-1')).getByText('Weakness')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('discovery-category-2')).getAllByText('Not yet discovered')
    ).toHaveLength(2);
    expect(
      within(screen.getByTestId('discovery-category-3')).getByText('Favorite')
    ).toBeInTheDocument();
    expect(screen.queryByText(/more competition/i)).not.toBeInTheDocument();
  });

  it('says so when the discoveries cannot be loaded', () => {
    spyHooks(profileResult({ data: [] }), profileResult({ error: new Error('boom') }));
    renderPanel();
    expect(screen.getByTestId('groom-discovery-error-7')).toBeInTheDocument();
  });
});

// Equoria-iuh5v — owner rulings 2026-10-23 (players never see code names) and
// 2026-10-19 (hidden trait names are private): a stored traitsShaped entry is a raw,
// possibly hidden, trait code name, so the panel never prints it. Real component,
// real hooks, real apiClient; MSW stubs only the two groom reads.
describe('GroomDetailPanel — stored trait names stay off screen (Equoria-iuh5v)', () => {
  const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

  it('shows the assignment but no raw trait name from an old traitsShaped row', async () => {
    server.use(
      http.get(`${base}/api/v1/grooms/7/assignment-logs`, () =>
        HttpResponse.json({
          success: true,
          logs: [
            {
              id: 11,
              groomId: 7,
              horseId: 3,
              horse: { id: 3, name: 'Comet' },
              assignedAt: '2026-05-01T00:00:00.000Z',
              unassignedAt: '2026-05-10T00:00:00.000Z',
              milestonesCompleted: 4,
              xpGained: 0,
              traitsShaped: ['brave'],
            },
          ],
        })
      ),
      http.get(`${base}/api/v1/grooms/7/profile`, () =>
        HttpResponse.json({
          success: true,
          groom: {
            id: 7,
            growth: {
              starLevel: 'novice',
              stars: 1,
              levelLabel: 'Novice',
              personality: 'gentle',
              totalItems: 0,
              revealedCount: 0,
              categories: [],
            },
          },
        })
      )
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GroomDetailPanel groomId={7} enabled />
      </QueryClientProvider>
    );

    const row = await screen.findByTestId('groom-log-11');
    expect(within(row).getByText('Comet')).toBeInTheDocument();
    expect(within(row).getByTestId('groom-log-milestones-11')).toHaveTextContent('4');
    await screen.findByTestId('groom-discovery-panel');

    expect(screen.queryByTestId('groom-log-traits-11')).not.toBeInTheDocument();
    expect(screen.getByTestId('groom-detail-panel-7')).not.toHaveTextContent(/brave/i);
  });
});
