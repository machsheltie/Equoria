import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { MemoryRouter } from '../../../test/utils';
import OverviewTab from '../OverviewTab';
import type { Horse } from '../HorseDetailPageTypes';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Equoria-40uae (owner ruling 2026-12-02): under each assigned person on the
 * Care Team, how well the horse knows them: the pair's familiarity out of 100,
 * the days assigned together, the day's gain and how it adds up (authored
 * labels only). Driven through the real hooks against HTTP-level MSW overrides
 * of the real endpoints.
 *
 * Owner ruling Q-DESK-505 (2026-12-07, Equoria-tj2j9) with q164 (words, not
 * numbers): the read's breakdown lines carry words only and the list shows them
 * without points. Old contract: each line carried points and the list read
 * 'Time together +2', 'Personalities suit each other +1' and so on.
 *
 * Owner ruling Q-DESK-546 A (2026-12-09, Equoria-07ymp): a groom's personality fit
 * shows only once the groom's stars reveal it, so the server sends a groom row with
 * no gain and only the lines that cannot reveal fit. Old contract: the groom row
 * carried gain 3 ('+3 today') and the 'Personalities suit each other' and 'Daily
 * limit' lines.
 */

const HORSE: Horse = {
  id: 7,
  name: 'TestFixture-Comet',
  breed: 'Thoroughbred',
  age: 5,
  gender: 'Mare',
  dateOfBirth: '2021-01-01T00:00:00Z',
  healthStatus: 'Excellent',
  stats: {} as Horse['stats'],
  disciplineScores: {},
  displayedHealth: 'Good',
  feedHealth: 'Fair',
};

const trainerAssignment = {
  id: 5,
  trainerId: 10,
  horseId: 7,
  horseName: 'TestFixture-Comet',
  trainerName: 'TestFixture-Alice Thornton',
  trainerPersonality: 'focused',
  trainerSessionRate: 250,
  startDate: '2026-02-01T00:00:00Z',
  isActive: true,
};

const riderAssignment = {
  id: 12,
  riderId: 30,
  horseId: 7,
  horseName: 'TestFixture-Comet',
  riderName: 'TestFixture-Maya Reyes',
  startDate: '2026-02-01T00:00:00Z',
  isActive: true,
};

const careStatus = {
  horseId: 7,
  horseName: 'TestFixture-Comet',
  bond: 10,
  lastGroomedAt: null,
  groomedToday: true,
  canGroomToday: false,
  refusal: null,
  groom: { id: 3, name: 'TestFixture-Rosa Bell' },
  foal: null,
};

const relationships = [
  {
    staffType: 'groom',
    staff: { id: 3, name: 'TestFixture-Rosa Bell' },
    isAssigned: true,
    score: 12,
    activeAssignmentDays: 6,
    firstAssignedAt: '2026-11-01T12:00:00.000Z',
    lastAssignedAt: '2026-11-01T12:00:00.000Z',
    today: {
      accrued: true,
      breakdown: [
        { key: 'timeTogether', label: 'Time together' },
        { key: 'insecureFirstDays', label: 'Insecure' },
        { key: 'affectionate', label: 'Affectionate' },
      ],
    },
  },
  {
    staffType: 'rider',
    staff: { id: 30, name: 'TestFixture-Maya Reyes' },
    isAssigned: true,
    score: 40,
    activeAssignmentDays: 1,
    firstAssignedAt: '2026-11-01T12:00:00.000Z',
    lastAssignedAt: '2026-11-01T12:00:00.000Z',
    today: {
      accrued: false,
      gain: 2,
      breakdown: [{ key: 'timeTogether', label: 'Time together' }],
    },
  },
  {
    // A trainer the horse remembers who is not assigned now: not on the Care Team.
    staffType: 'trainer',
    staff: { id: 99, name: 'TestFixture-Old Trainer' },
    isAssigned: false,
    score: 70,
    activeAssignmentDays: 40,
    firstAssignedAt: '2026-10-01T12:00:00.000Z',
    lastAssignedAt: '2026-10-01T12:00:00.000Z',
    today: null,
  },
];

const serve = (familiarity: () => Response) =>
  server.use(
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      HttpResponse.json({ success: true, data: [trainerAssignment] })
    ),
    http.get(`${base}/api/v1/grooms/care/:horseId`, () =>
      HttpResponse.json({ success: true, data: careStatus })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () =>
      HttpResponse.json({ success: true, data: [riderAssignment] })
    ),
    http.get(`${base}/api/v1/horses/:id/staff-familiarity`, familiarity)
  );

const renderTab = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OverviewTab horse={HORSE} />
      </QueryClientProvider>
    </MemoryRouter>
  );
};

describe('Care Team familiarity (Equoria-40uae)', () => {
  beforeEach(() => {
    server.use(
      http.get(`${base}/api/v1/horses/:id/overview`, () =>
        HttpResponse.json({
          success: true,
          data: { lastShod: null, lastTrainedAt: null, lastGroomed: null },
        })
      )
    );
  });

  it("shows the groom's familiarity, days together and today's reasons, with no gain (Q-DESK-546 A)", async () => {
    serve(() => HttpResponse.json({ success: true, data: { horseId: 7, relationships } }));
    renderTab();

    const note = await screen.findByTestId('care-team-groom-familiarity');
    expect(note).toHaveTextContent('Familiarity 12 of 100 · 6 days together · groomed today');
    // Q-DESK-546 A: no day's number for a groom (it differs by personality fit).
    expect(note.textContent).not.toMatch(/[+-]\d/);
    expect(
      within(screen.getByTestId('care-team-groom')).getByTestId('care-team-groom-familiarity')
    ).toBe(note);

    await userEvent.click(within(note).getByText('How today adds up'));
    const lines = within(note)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(lines).toEqual(['Time together', 'Insecure', 'Affectionate']);
    // Q-DESK-505 + q164: no fit or bonding number beside any reason.
    for (const line of lines) {
      expect(line).not.toMatch(/\d/);
    }
    // Never a stored code name.
    expect(note.textContent).not.toMatch(/timeTogether|insecureFirstDays|personalityMatch/);
  });

  it("shows a rider's day still to come as overnight, and one day in the singular", async () => {
    serve(() => HttpResponse.json({ success: true, data: { horseId: 7, relationships } }));
    renderTab();
    const note = await screen.findByTestId('care-team-rider-familiarity');
    expect(note).toHaveTextContent('Familiarity 40 of 100 · 1 day together · +2 overnight');
  });

  it("names a groom's day still to come without a number (Q-DESK-546 A)", async () => {
    const coming = relationships.map((r) =>
      r.staffType === 'groom' ? { ...r, today: { ...r.today!, accrued: false } } : r
    );
    serve(() => HttpResponse.json({ success: true, data: { horseId: 7, relationships: coming } }));
    renderTab();
    const note = await screen.findByTestId('care-team-groom-familiarity');
    expect(note).toHaveTextContent(
      "Familiarity 12 of 100 · 6 days together · counts with today's grooming"
    );
    expect(note.textContent).not.toMatch(/[+-]\d|undefined|NaN/);
  });

  // Equoria-prcv0: with the Competitor job a day can be held at 5 and then at the top of the
  // scale. The server gives both lines the same key.
  it('lists both limits of one day, each as its own line', async () => {
    const breakdown = [
      { key: 'timeTogether', label: 'Time together' },
      { key: 'competitor', label: 'Competitor' },
      { key: 'dailyLimit', label: 'Daily limit' },
      { key: 'dailyLimit', label: 'Top of the scale' },
    ];
    const limited = relationships.map((r) =>
      r.staffType === 'rider' ? { ...r, today: { accrued: true, gain: 3, breakdown } } : r
    );
    serve(() => HttpResponse.json({ success: true, data: { horseId: 7, relationships: limited } }));
    const errors = vi.spyOn(console, 'error');
    renderTab();

    const note = await screen.findByTestId('care-team-rider-familiarity');
    await userEvent.click(within(note).getByText('How today adds up'));
    expect(
      within(note)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    ).toEqual(['Time together', 'Competitor', 'Daily limit', 'Top of the scale']);
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/same key/);
    errors.mockRestore();
  });

  it('shows nothing for a person with no record yet, and leaves a remembered past trainer off', async () => {
    serve(() => HttpResponse.json({ success: true, data: { horseId: 7, relationships } }));
    renderTab();
    await screen.findByTestId('care-team-groom-familiarity');
    // The assigned trainer (id 10) has no record: no note, not a made-up zero.
    expect(screen.queryByTestId('care-team-trainer-familiarity')).not.toBeInTheDocument();
    expect(screen.queryByText(/TestFixture-Old Trainer/)).not.toBeInTheDocument();
  });

  it('says so plainly when the familiarity read fails, and the staff lines stay', async () => {
    serve(() => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 }));
    renderTab();
    expect(await screen.findByTestId('care-team-groom-familiarity')).toHaveTextContent(
      'Familiarity could not be read just now.'
    );
    expect(screen.getByText('TestFixture-Rosa Bell')).toBeInTheDocument();
    expect(await screen.findByText('TestFixture-Maya Reyes')).toBeInTheDocument();
  });
});
