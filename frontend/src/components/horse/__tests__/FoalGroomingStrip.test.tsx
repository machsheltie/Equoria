/**
 * The foal's 21-day grooming strip (Equoria-iwf1a; Q-DESK-862 A, Q-DESK-861 A).
 * Real FoalGroomingStrip, real useCareStatus, real apiClient; only the HTTP
 * boundary is stubbed with MSW, in the shape of GET /api/v1/grooms/care/:id.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import FoalGroomingStrip from '../FoalGroomingStrip';
import type { CareStatus } from '@/lib/api/groomCare';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horseId = 271;

const status = (foal: CareStatus['foal']): CareStatus => ({
  horseId,
  horseName: 'TestFixture-Starling',
  bond: 10,
  lastGroomedAt: null,
  groomedToday: false,
  canGroomToday: true,
  refusal: null,
  groom: { id: 7, name: 'Hazel Brook' },
  foal,
});

const foalOnDay = (day: number, groomedDays: number[]): CareStatus['foal'] => ({
  day,
  groomedDays,
  band: {
    id: 'socialEnvironment',
    label: 'Socialization and Environment',
    firstDay: 3,
    lastDay: 4,
  },
  activities: [{ id: 'leading', label: 'Leading' }],
  todaysActivity: null,
});

const serve = (data: CareStatus) =>
  server.use(
    http.get(`${base}/api/v1/grooms/care/${horseId}`, () =>
      HttpResponse.json({ success: true, data })
    )
  );

const renderStrip = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <FoalGroomingStrip horseId={horseId} />
    </QueryClientProvider>
  );

describe('FoalGroomingStrip', () => {
  it('shows Day N of 21 and one mark per day, groomed or missed from the records', async () => {
    serve(status(foalOnDay(6, [1, 2, 4])));
    renderStrip();
    expect(await screen.findByText('Day 6 of 21')).toBeInTheDocument();
    const marks = within(screen.getByRole('list', { name: 'Grooming, day by day' })).getAllByRole(
      'listitem'
    );
    expect(marks).toHaveLength(21);
    const by = (n: number) => marks[n - 1].getAttribute('data-mark');
    expect([1, 2, 4].map(by)).toEqual(['groomed', 'groomed', 'groomed']);
    expect([3, 5].map(by)).toEqual(['missed', 'missed']);
    expect(by(6)).toBe('today');
    expect([7, 21].map(by)).toEqual(['ahead', 'ahead']);
    expect(screen.getByLabelText('Day 3: missed')).toBeInTheDocument();
    expect(screen.getByLabelText('Day 4: groomed')).toBeInTheDocument();
  });

  it('counts today as groomed once today has a record', async () => {
    serve(status(foalOnDay(2, [1, 2])));
    renderStrip();
    expect(await screen.findByLabelText('Day 2: groomed')).toBeInTheDocument();
    expect(screen.queryByLabelText(/missed/)).toBeNull();
  });

  it('shows nothing for a grown horse', async () => {
    serve(status(null));
    const { container } = renderStrip();
    await new Promise((r) => setTimeout(r, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows no trait numbers, odds or code names', async () => {
    serve(status(foalOnDay(5, [1])));
    renderStrip();
    const strip = await screen.findByTestId('foal-grooming-strip');
    expect(strip.textContent).not.toMatch(/socialEnvironment|%|odds|trait/i);
  });
});
