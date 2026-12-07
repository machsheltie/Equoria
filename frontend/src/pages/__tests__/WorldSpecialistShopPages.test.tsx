/**
 * BreedingSpecialistPage & BridlewayClothiersPage — World destinations
 * (owner ruling 2026-12-07, BF-02-WORLD-DESTINATIONS; Equoria-rouwz).
 *
 * Breeding Specialist mirrors VeterinarianPage (PageHero + World breadcrumb +
 * service panel + About aside linking to /vet and /stable). Bridleway Clothiers
 * mirrors TackShopPage & PremiumShopPage (golden PageHero + World breadcrumb +
 * Coming soon panel + About aside linking to /tack-shop). Zero invented fees,
 * fake items, or placeholder checkout buttons.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import React from 'react';
import BreedingSpecialistPage from '../BreedingSpecialistPage';
import BridlewayClothiersPage from '../BridlewayClothiersPage';
import WorldHubPage from '../WorldHubPage';

describe('BreedingSpecialistPage', () => {
  it('renders the Vet-style hero, World breadcrumb, honest Coming soon panel, and Stable/Vet guidance', () => {
    render(
      <MemoryRouter>
        <BreedingSpecialistPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Breeding Specialist' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'World' })).toHaveAttribute('href', '/world');
    expect(screen.getByTestId('breeding-specialist-services')).toHaveTextContent(/coming soon/i);
    expect(screen.getByRole('link', { name: 'Vet Clinic' })).toHaveAttribute('href', '/vet');
    expect(screen.getByRole('link', { name: 'Stable' })).toHaveAttribute('href', '/stable');
    expect(screen.getByRole('button', { name: 'Go to Stable' })).toBeInTheDocument();
  });
});

describe('BridlewayClothiersPage', () => {
  it('renders the Tack-Shop-style hero, World breadcrumb, Coming soon panel, and Tack Shop cross-link', () => {
    render(
      <MemoryRouter>
        <BridlewayClothiersPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Bridleway Clothiers' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'World' })).toHaveAttribute('href', '/world');
    expect(screen.getByTestId('bridleway-clothiers-coming-soon')).toHaveTextContent('Coming soon');
    expect(screen.getByRole('link', { name: 'Tack Shop' })).toHaveAttribute('href', '/tack-shop');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/buy|purchase|checkout|subscribe/i)).not.toBeInTheDocument();
  });
});

describe('WorldHubPage — Breeding Specialist & Bridleway Clothiers destinations', () => {
  it('lists both new World locations and links to their live routes', () => {
    render(
      <MemoryRouter>
        <WorldHubPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('location-card-breeding-specialist')).toHaveAttribute(
      'href',
      '/breeding-specialist'
    );
    expect(screen.getByTestId('location-card-bridleway-clothiers')).toHaveAttribute(
      'href',
      '/bridleway-clothiers'
    );
  });
});
