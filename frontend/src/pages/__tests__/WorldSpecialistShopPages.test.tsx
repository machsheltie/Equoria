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
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import React from 'react';
import BreedingSpecialistPage from '../BreedingSpecialistPage';
import BridlewayClothiersPage from '../BridlewayClothiersPage';
import WorldHubPage from '../WorldHubPage';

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
    expect(screen.getByRole('link', { name: 'World' })).toHaveAttribute('href', '/world');
    expect(screen.getByTestId('breeding-specialist-services')).toHaveTextContent(/not open yet/i);
    expect(screen.getByRole('link', { name: 'Vet Clinic' })).toHaveAttribute('href', '/vet');
    expect(screen.getByRole('link', { name: 'Stable' })).toHaveAttribute('href', '/stable');
    expect(screen.getByRole('button', { name: 'Go to Stable' })).toBeInTheDocument();
    expect(container).not.toHaveTextContent(unruledClaims);
  });
});

describe('BridlewayClothiersPage', () => {
  it('says truthfully that the shop is coming soon, names only ruled pieces, and sells nothing yet', () => {
    const { container } = render(
      <MemoryRouter>
        <BridlewayClothiersPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Bridleway Clothiers' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'World' })).toHaveAttribute('href', '/world');
    expect(screen.getByTestId('bridleway-clothiers-coming-soon')).toHaveTextContent('Coming soon');
    expect(screen.getByTestId('bridleway-clothiers-coming-soon')).toHaveTextContent(/avatar/i);
    expect(screen.getByRole('link', { name: 'Tack Shop' })).toHaveAttribute('href', '/tack-shop');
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
});
