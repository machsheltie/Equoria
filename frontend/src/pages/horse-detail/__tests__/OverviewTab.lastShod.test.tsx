/**
 * OverviewTab: which horses Last Shod is marked on (Equoria-56o3q).
 *
 * A horse of 21 or over is not counted for shoes, in foal or not, as on its card
 * (lib/careMarks canBeShod). The page marks a younger horse when it was shod more
 * than a week ago, from the 8th Eastern day (owner ruling 2026-10-23). Driven against MSW overrides of the real /overview endpoint.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { gameDayIndex } from '@/lib/gameTime';
import { shodChipStatus } from '@/lib/utils/care-status-utils';
import OverviewTab from '../OverviewTab';
import type { Horse } from '../HorseDetailPageTypes';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const horseOf = (ageYears: number, inFoalSinceDate: string | null = null) =>
  ({
    id: 7,
    name: 'TestFixture-Comet',
    breed: 'Thoroughbred',
    age: ageYears,
    ageYears,
    inFoalSinceDate,
    gender: 'Mare',
    dateOfBirth: '2021-01-01T00:00:00Z',
    healthStatus: 'Excellent',
    stats: {},
    disciplineScores: {},
  }) as unknown as Horse;

// Noon UTC is the morning of the same date in New York, so the count of Eastern
// days holds at any hour of the run, clock changes included.
const daysAgoIso = (days: number) =>
  new Date((gameDayIndex(Date.now()) - days + 0.5) * 86_400_000).toISOString();

async function lastShodRow(horse: Horse, lastShod: string | null) {
  server.use(
    http.get(`${base}/api/v1/horses/:id/overview`, () =>
      HttpResponse.json({ success: true, data: { lastShod } })
    )
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OverviewTab horse={horse} />
      </QueryClientProvider>
    </MemoryRouter>
  );
  return screen.findByTestId('last-shod');
}

describe('OverviewTab Last Shod (Equoria-56o3q)', () => {
  it.each([
    ['never', null],
    ['30 days ago', daysAgoIso(30)],
  ])('marks a horse of 20 shod %s as due', async (_when, lastShod) => {
    const row = await lastShodRow(horseOf(20), lastShod);
    expect(row).toHaveAttribute('data-glow', 'overdue');
    expect(row).toHaveTextContent('(more than a week ago)');
  });

  it.each([
    [21, null],
    [21, daysAgoIso(30)],
    [27, null],
    [27, daysAgoIso(30)],
  ])('marks nothing on a horse of %i (shod %s)', async (ageYears, lastShod) => {
    const horse = horseOf(ageYears);
    expect(shodChipStatus(horse)).toBe('none');
    const row = await lastShodRow(horse, lastShod);
    expect(row).toHaveAttribute('data-glow', 'none');
    expect(row).not.toHaveTextContent('more than a week ago');
  });

  it('marks nothing on a retired mare in foal, whom the farrier does not list', async () => {
    const row = await lastShodRow(horseOf(22, daysAgoIso(2)), null);
    expect(row).toHaveAttribute('data-glow', 'none');
  });

  it('is marked from the 8th day, more than a week ago', async () => {
    const row = await lastShodRow(horseOf(5), daysAgoIso(8));
    expect(row).toHaveAttribute('data-glow', 'overdue');
  });

  it.each([6, 7])('is not marked on day %i', async (days) => {
    const row = await lastShodRow(horseOf(5), daysAgoIso(days));
    expect(row).toHaveAttribute('data-glow', 'none');
  });
});
