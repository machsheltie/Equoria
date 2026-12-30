/**
 * BreedingSpecialistPage & BridlewayClothiersPage — World destinations
 * (owner ruling 2026-12-07, BF-02-WORLD-DESTINATIONS; Equoria-rouwz).
 *
 * Both places are on the World menu but not open yet. Their pages must say so
 * truthfully and promise only what the owner has ruled:
 * - Breeding Specialist (Q-DESK-472..476): a job premium players will offer,
 *   giving a report on a chosen mare and stallion; services, prices and design
 *   are still pending (Equoria-omqzc / Equoria-7w8nw). No game-run consultation,
 *   no fees, no odds.
 * - Bridleway Clothiers (BF-01-11, Q-DESK-467): rider attire shop that opens
 *   after the avatar creator; single pieces (show jacket, shirt, breeches,
 *   boots, helmet, gloves). No items for sale yet, so no buy buttons.
 *   Since Equoria-e31ko.4 the page reads the shop's storefront and the avatar
 *   catalog, so it renders inside a QueryClientProvider and the Coming soon panel
 *   appears once those reads answer (the MSW defaults: nothing on sale, dressing
 *   room closed). The assertions are unchanged.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { existsSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BreedingSpecialistPage from '../BreedingSpecialistPage';
import BridlewayClothiersPage from '../BridlewayClothiersPage';
import WorldHubPage from '../WorldHubPage';
import { navRealms } from '../../components/layout/navItems';

// Words that would claim a mechanic, price or system the owner has not ruled for these
// places, plus the game-wide banned weather/stress vocabulary.
const unruledClaims =
  /consultation|readiness|lineage care|odds|foal preview|price|fee|coins|seasonal|seamstress|harness|weather|stress/i;

describe('BreedingSpecialistPage', () => {
  it('says truthfully that the office is not open yet and points to breeding in the Stable', () => {
    const { container } = render(
      <MemoryRouter>
        <BreedingSpecialistPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Breeding Specialist' })
    ).toBeInTheDocument();
    // Q-DESK-1197: the only trail is the one at the very top (oneTrail.test.tsx).
    expect(screen.queryByRole('link', { name: 'World' })).not.toBeInTheDocument();
    expect(screen.getByTestId('breeding-specialist-services')).toHaveTextContent(/not open yet/i);
    expect(screen.getByRole('link', { name: 'Vet Clinic' })).toHaveAttribute('href', '/vet');
    expect(screen.getByRole('link', { name: 'Stable' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Go to Stable' })).toBeInTheDocument();
    expect(container).not.toHaveTextContent(unruledClaims);
  });

  it('shows the approved Breeding Specialist interior painting, which exists on disk', () => {
    render(
      <MemoryRouter>
        <BreedingSpecialistPage />
      </MemoryRouter>
    );

    const interior = screen.getByRole('img', { name: /breeding specialist/i });
    expect(interior).toHaveAttribute('src', '/images/breedingspecialiststaff.webp');
    expect(existsSync(path.join(process.cwd(), 'public/images/breedingspecialiststaff.webp'))).toBe(
      true
    );
  });
});

describe('BridlewayClothiersPage', () => {
  it('says truthfully that the shop is coming soon, names only ruled pieces, and sells nothing yet', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <BridlewayClothiersPage />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByTestId('bridleway-clothiers-coming-soon');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Bridleway Clothiers' })
    ).toBeInTheDocument();
    // Q-DESK-1197: the only trail is the one at the very top (oneTrail.test.tsx).
    expect(screen.queryByRole('link', { name: 'World' })).not.toBeInTheDocument();
    expect(screen.getByTestId('bridleway-clothiers-coming-soon')).toHaveTextContent('Coming soon');
    expect(screen.getByTestId('bridleway-clothiers-coming-soon')).toHaveTextContent(/avatar/i);
    expect(screen.getByRole('link', { name: 'Tack Shop' })).toHaveAttribute('href', '/tack-shop');
    // Q-DESK-601 (2026-12-09): the approved Clothiers interior painting is on the page.
    expect(screen.getByRole('img', { name: /bridleway clothiers/i })).toHaveAttribute(
      'src',
      '/images/bridlewayclothiersclerk.webp'
    );
    expect(existsSync(path.join(process.cwd(), 'public/images/bridlewayclothiersclerk.webp'))).toBe(
      true
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/buy|purchase|checkout|subscribe/i)).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent(unruledClaims);
  });
});

describe('WorldHubPage — Breeding Specialist & Bridleway Clothiers destinations', () => {
  it('lists both new World locations, links to their routes, and describes them without unruled claims', () => {
    render(
      <MemoryRouter>
        <WorldHubPage />
      </MemoryRouter>
    );

    const specialist = screen.getByTestId('location-card-breeding-specialist');
    const clothiers = screen.getByTestId('location-card-bridleway-clothiers');
    expect(specialist).toHaveAttribute('href', '/breeding-specialist');
    expect(clothiers).toHaveAttribute('href', '/bridleway-clothiers');
    expect(specialist).not.toHaveTextContent(unruledClaims);
    expect(clothiers).not.toHaveTextContent(unruledClaims);
  });

  it('uses the approved storefront paintings on both cards, and the files exist on disk', () => {
    render(
      <MemoryRouter>
        <WorldHubPage />
      </MemoryRouter>
    );

    const cases = [
      ['location-card-breeding-specialist', '/images/breedingspecialist.webp'],
      ['location-card-bridleway-clothiers', '/images/bridlewayclothiers.webp'],
    ];
    for (const [testId, image] of cases) {
      const card = screen.getByTestId(testId);
      expect(card.querySelector(`[style*="${image}"]`)).not.toBeNull();
      expect(existsSync(path.join(process.cwd(), 'public', image))).toBe(true);
    }
  });

  it('uses the same storefronts as the World submenu thumbnails', () => {
    const world = navRealms.find((realm) => realm.id === 'world');
    const item = (href: string) => world?.items.find((entry) => entry.href === href);
    expect(item('/breeding-specialist')?.artwork).toBe('/images/breedingspecialist.webp');
    expect(item('/bridleway-clothiers')?.artwork).toBe('/images/bridlewayclothiers.webp');
  });
});
