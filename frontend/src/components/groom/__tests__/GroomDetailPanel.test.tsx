/**
 * GroomDetailPanel Component Tests (Equoria-cbkw, Equoria-car5d.2)
 *
 * Assignment history and revealed Staff Growth discoveries are still rendered
 * when the retired talent tree is no longer available.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom';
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
  it('renders assignment-log rows with milestones and trait chips, and no XP', () => {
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
    const traits = within(row).getByTestId('groom-log-traits-11');
    expect(within(traits).getByText('brave')).toBeInTheDocument();
    expect(within(traits).getByText('calm')).toBeInTheDocument();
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
