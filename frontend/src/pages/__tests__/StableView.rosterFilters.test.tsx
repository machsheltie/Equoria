/**
 * StableView roster filters (Equoria-dt49y, Q-DESK-849 A / 847 A / 848 A).
 *
 * Breed, age, health and needs-care, temperament and assigned rider narrow the
 * roster, singly and combined. There is no discipline filter. Cards still only
 * open the horse page. Real StableView over MSW, no mocked Equoria code.
 */

import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const now = new Date().toISOString();
const careDone = {
  lastFedDate: now,
  lastShod: now,
  lastGroomed: now,
  lastVettedDate: now,
};

function horse(id: number, name: string, extra: Record<string, unknown>) {
  return {
    id,
    name,
    sex: 'Mare',
    ageYears: 6,
    age: 6,
    dateOfBirth: '2020-01-01T00:00:00Z',
    healthStatus: 'Good',
    breed: { id: 1, name: 'Thoroughbred' },
    breedId: 1,
    temperament: 'Calm',
    ...careDone,
    ...extra,
  };
}

const roster = [
  horse(1, 'Aster', {}),
  horse(2, 'Birch', {
    breed: { id: 2, name: 'Arabian' },
    temperament: 'Spirited',
    ageYears: 2,
    sex: 'Filly',
    lastFedDate: null,
  }),
  horse(3, 'Cedar', { healthStatus: 'Fair', ageYears: 22, hasChampionship: true }),
  horse(4, 'Dune', { breed: { id: 2, name: 'Arabian' }, temperament: 'Spirited' }),
];

const assignments = [
  { id: 1, riderId: 7, horseId: 1, horseName: 'Aster', riderName: 'Mira', isActive: true },
  { id: 2, riderId: 8, horseId: 4, horseName: 'Dune', riderName: 'Tobias', isActive: true },
  { id: 3, riderId: 8, horseId: 3, horseName: 'Cedar', riderName: 'Tobias', isActive: false },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <StableView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function open() {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Aster');
  await user.click(screen.getByText('Refine roster'));
  return user;
}

function shown() {
  return ['Aster', 'Birch', 'Cedar', 'Dune'].filter((n) => screen.queryByText(n));
}

describe('StableView roster filters (Equoria-dt49y)', () => {
  beforeEach(() => {
    localStorage.clear();
    server.use(
      http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: roster })),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json(assignments))
    );
  });

  it('offers exactly five filters and no discipline filter', async () => {
    await open();
    for (const label of ['Breed', 'Age', 'Health and care', 'Temperament', 'Rider']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText(/discipline/i)).not.toBeInTheDocument();
    expect(within(screen.getByTestId('roster-filters')).getAllByRole('combobox')).toHaveLength(5);
  });

  it('filters by breed', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Breed'), 'Arabian');
    expect(shown()).toEqual(['Birch', 'Dune']);
  });

  it('filters by age band', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Age'), 'Under 3');
    expect(shown()).toEqual(['Birch']);
    await user.selectOptions(screen.getByLabelText('Age'), '21 and older');
    expect(shown()).toEqual(['Cedar']);
  });

  it('filters by needs-care and by health status', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Health and care'), 'Needs care');
    expect(shown()).toEqual(['Birch']);
    await user.selectOptions(screen.getByLabelText('Health and care'), 'Health: Fair');
    expect(shown()).toEqual(['Cedar']);
  });

  it('filters by temperament', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Temperament'), 'Spirited');
    expect(shown()).toEqual(['Birch', 'Dune']);
  });

  it('filters by active assigned rider and by no rider', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Rider'), 'Tobias');
    expect(shown()).toEqual(['Dune']);
    await user.selectOptions(screen.getByLabelText('Rider'), 'No rider assigned');
    expect(shown()).toEqual(['Birch', 'Cedar']);
  });

  it('combines filters and clears them', async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText('Breed'), 'Arabian');
    await user.selectOptions(screen.getByLabelText('Temperament'), 'Spirited');
    await user.selectOptions(screen.getByLabelText('Rider'), 'Tobias');
    expect(shown()).toEqual(['Dune']);
    await user.selectOptions(screen.getByLabelText('Age'), 'Under 3');
    expect(await screen.findByText('No horses match these filters')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(shown()).toEqual(['Aster', 'Birch', 'Cedar', 'Dune']);
  });

  it('keeps the champion frame on filtered cards', async () => {
    await open();
    expect(screen.getByTestId('horse-card-champion-frame-3')).toBeInTheDocument();
    expect(screen.queryByTestId('horse-card-champion-frame-1')).not.toBeInTheDocument();
  });
});
