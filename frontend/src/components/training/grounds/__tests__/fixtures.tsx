/** Shared by the Training Grounds part tests: a sheet, its trainer, and a render with a client. */

import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { expect, vi } from 'vitest';
import { server } from '../../../../test/msw/server';
import { MemoryRouter } from '../../../../test/utils';
import type { TrainingSheetData, TrainingShow } from '@/lib/api/trainingGrounds';

export const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * The page reads this time until vi.useRealTimers. It stands still, so a press is never older
 * than the button under it; timers and the frames' clock stay real.
 */
export function clockAt(instant: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
}

/** The 23 disciplines of a breed that is not gaited, as the server lists them. */
export const disciplineNames = [
  'Barrel Racing',
  'Combined Driving',
  'Cross Country',
  'Cutting',
  'Dressage',
  'Endurance',
  'Eventing',
  'Fine Harness',
  'Gymkhana',
  'Harness Racing',
  'Hunter',
  'Pleasure Driving',
  'Polo',
  'Racing',
  'Reining',
  'Rodeo',
  'Roping',
  'Saddleseat',
  'Show Jumping',
  'Steeplechase',
  'Team Penning',
  'Vaulting',
  'Western Pleasure',
];

export const show = (over: Partial<TrainingShow> = {}): TrainingShow => ({
  discipline: 'Saddleseat',
  count: 3,
  levelMin: 3,
  levelMax: 3,
  nextRunDay: '2031-03-04',
  standing: 147,
  level: 3,
  standingAfter: 152,
  levelAfter: 4,
  standingAfterHighest: 152,
  levelAfterHighest: 4,
  staysInLevel: true,
  ...over,
});

export const sheet = (over: Partial<TrainingSheetData> = {}): TrainingSheetData => ({
  horse: {
    id: 1,
    name: 'Elegant Beauty',
    breed: 'American Saddlebred',
    ageYears: 15,
    imageUrl: null,
  },
  group: 'ready',
  reason: null,
  reasonKind: null,
  nextEligibleAt: null,
  trainer: { name: 'Owen Hale' },
  gain: 5,
  care: { fedToday: true, shodThisWeek: false, hasTack: false },
  shows: [
    show(),
    show({
      discipline: 'Fine Harness',
      count: 2,
      nextRunDay: '2031-03-05',
      standing: 113,
      standingAfter: 118,
      levelAfter: 3,
      standingAfterHighest: 118,
      levelAfterHighest: 3,
      staysInLevel: false,
    }),
  ],
  disciplines: disciplineNames.map((name) => ({
    name,
    standing: name === 'Saddleseat' ? 147 : name === 'Fine Harness' ? 113 : 15,
    level: name === 'Saddleseat' || name === 'Fine Harness' ? 3 : 1,
  })),
  ...over,
});

export const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/** The sheet read (answers `read()` each time), the horse's trainer and the player's money. */
export function serveSheet(read: () => TrainingSheetData, { money = 5000, fee = 400 } = {}) {
  server.use(
    http.get(`${base}/api/v1/training-grounds/1`, () => ok(read())),
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      ok([
        {
          id: 7,
          trainerId: 31,
          horseId: 1,
          horseName: 'Elegant Beauty',
          trainerName: 'Owen Hale',
          trainerPersonality: 'patient',
          trainerSessionRate: fee,
          startDate: '2030-10-01T00:00:00Z',
          isActive: true,
        },
      ])
    ),
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: '1', money } } })
    )
  );
}

export function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
  return { ...view, client };
}

/**
 * Presses a Train button as a player does who has seen it: one that has only just come takes no
 * press (useSettledPress). TrainingSheet.press.test.tsx has the presses that come sooner.
 */
export async function pressOnceSeen(find: () => Promise<HTMLElement>, press = userEvent.click) {
  await waitFor(async () => expect(await find()).toBeEnabled());
  await act(() => delay(600));
  await press(await find());
}
