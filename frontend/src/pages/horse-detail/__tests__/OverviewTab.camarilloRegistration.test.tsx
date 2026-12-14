/**
 * OverviewTab — Camarillo White Horse non-white descendant registration status
 * (Equoria-5n9gq, owner ruling Q-DESK-753).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import OverviewTab from '../OverviewTab';
import { HorseVisitContext } from '../horseVisitContext';
import type { HorseVisit } from '@/lib/api/studs';
import type { Horse } from '../HorseDetailPageTypes';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const baseHorse: Horse = {
  id: 19,
  name: 'Camarillo Echo',
  breed: 'Camarillo White Horse',
  breedId: 12,
  age: 4,
  gender: 'Mare',
  dateOfBirth: '2022-01-01T00:00:00Z',
  healthStatus: 'Good',
  stats: {} as Horse['stats'],
  disciplineScores: {},
  displayedHealth: 'Good',
  feedHealth: 'Good',
  phenotype: { colorName: 'Bay' },
};

const renderOverview = (horse: Horse, visit: HorseVisit | null = null) => {
  if (!visit) {
    server.use(
      http.get(`${base}/api/v1/horses/:id/overview`, () =>
        HttpResponse.json({
          success: true,
          data: { lastShod: null, lastTrainedAt: null, lastGroomed: null },
        })
      )
    );
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <HorseVisitContext.Provider value={visit}>
          <OverviewTab horse={horse} />
        </HorseVisitContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
};

describe('OverviewTab Camarillo registration eligibility (Equoria-5n9gq)', () => {
  it('keeps breed ancestry and inherited coat while marking ineligible non-white descendants', () => {
    renderOverview({
      ...baseHorse,
      phenotype: { colorName: 'Seal Brown' },
      breedRegistrationStatus: 'ineligible',
    });

    expect(screen.getByTestId('horse-detail-breed')).toHaveTextContent(/^Camarillo White Horse$/);
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Seal Brown$/);
    expect(screen.getByTestId('horse-breed-registration')).toHaveTextContent(
      /Ineligible for automatic Camarillo White registration/i
    );
  });

  it('does not show the ineligibility warning for eligible W4 Camarillo horses or other breeds', () => {
    const { rerender } = renderOverview({
      ...baseHorse,
      phenotype: { colorName: 'Dominant White' },
      breedRegistrationStatus: 'eligible',
    });
    expect(screen.getByTestId('horse-detail-breed')).toHaveTextContent(/^Camarillo White Horse$/);
    expect(screen.queryByTestId('horse-breed-registration')).not.toBeInTheDocument();

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <HorseVisitContext.Provider value={null}>
            <OverviewTab
              horse={{
                ...baseHorse,
                breed: 'Thoroughbred',
                breedRegistrationStatus: null,
              }}
            />
          </HorseVisitContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('horse-breed-registration')).not.toBeInTheDocument();
  });

  it('renders the ineligibility status in visitor mode as well', () => {
    const visit: HorseVisit = {
      id: 19,
      name: 'Camarillo Echo',
      breed: 'Camarillo White Horse',
      breedId: 12,
      sex: 'Mare',
      age: 4,
      colorName: 'Bay',
      imageUrl: null,
      stats: {},
      revealedTraits: { positive: [], negative: [] },
      displayedHealth: 'Good',
      sire: null,
      dam: null,
      owner: { username: 'PlayerOne' },
      isOwn: false,
      stud: null,
      forSale: false,
      salePrice: null,
      breedRegistrationStatus: 'ineligible',
    };

    renderOverview({ ...baseHorse, breedRegistrationStatus: 'ineligible' }, visit);

    expect(screen.getByTestId('horse-detail-breed')).toHaveTextContent(/^Camarillo White Horse$/);
    expect(screen.getByTestId('horse-breed-registration')).toHaveTextContent(
      /Ineligible for automatic Camarillo White registration/i
    );
  });
});
