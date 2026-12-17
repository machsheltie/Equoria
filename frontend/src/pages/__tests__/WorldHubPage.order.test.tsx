/**
 * World places appear in one fixed order (owner ruling Q-DESK-842 A, 2026-12-17):
 * Town, Vet, Feed Shop, Tack Shop, Clothiers, Training, Breeding Specialist,
 * Farrier, Leathersmith, Premium Shop.
 * The World menu and the Town page both read WORLD_PLACE_HREFS. Real router, real pages.
 */

import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from '../../test/utils';
import WorldHubPage from '../WorldHubPage';
import { navRealms } from '../../components/layout/navItems';

const expectedOrder = [
  'Equoria Town',
  'Vet Clinic',
  'Feed Shop',
  'Tack Shop',
  'Bridleway Clothiers',
  'Training Center',
  'Breeding Specialist',
  'Farrier',
  'Leathersmith',
  'Premium Shop',
];

describe('World places: one fixed order (Q-DESK-842 A)', () => {
  it('the World menu lists all ten places in the ruled order', () => {
    const world = navRealms.find((realm) => realm.id === 'world');
    const names = ['Equoria Town', ...(world?.items.map((item) => item.name) ?? [])];
    expect(names).toEqual(expectedOrder);
  });

  it('the Town page lists the nine places after Town in the same order', () => {
    render(
      <MemoryRouter>
        <WorldHubPage />
      </MemoryRouter>
    );
    const section = screen.getByRole('region', { name: 'Equoria Town locations' });
    const names = within(section)
      .getAllByRole('link')
      .map((link) => link.getAttribute('aria-label')?.replace(/^Visit /, ''));
    // The Town page card keeps its own label, "Leathersmith Workshop"; only the order is ruled.
    expect(['Equoria Town', ...names]).toEqual(
      expectedOrder.map((name) => (name === 'Leathersmith' ? 'Leathersmith Workshop' : name))
    );
  });
});
