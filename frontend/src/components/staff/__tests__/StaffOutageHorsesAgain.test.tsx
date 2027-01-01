/**
 * StaffOutage: what the preview says of horses a time-back takes back below 21
 * (Equoria-vzc92). Those that turned 21 during the outage have one sentence; those
 * that are 21 or older for another reason have their own. The real hooks over the
 * real apiClient; MSW stubs the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StaffOutage from '../StaffOutage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STAFF = `${base}/api/v1/staff`;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/** The preview the page shows for `all` horses back below 21, `otherwise` of them for another reason. */
async function previewText(all: number, otherwise: number) {
  server.use(
    http.get(`${STAFF}/jobs/hold`, () =>
      ok({ held: true, heldAt: null, heldById: null, reason: null })
    ),
    http.get(`${STAFF}/time-back`, () => ok([])),
    http.get(`${STAFF}/time-back/preview`, () =>
      ok({
        windowStart: '2026-11-15T14:00:00.000Z',
        windowEnd: '2026-11-17T14:00:00.000Z',
        pauseSeconds: 172_800,
        pauseDays: 2,
        fields: { 'Horse.dateOfBirth': 9 },
        horsesUnretired: all,
        horsesUnretiredOtherwise: otherwise,
        jobRuns: [],
        unruledFields: [],
        unprovableCounters: [],
        overlapsTimeBackId: null,
      })
    )
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <StaffOutage onCheckinRequired={() => undefined} />
    </QueryClientProvider>
  );
  fireEvent.change(screen.getByLabelText('Outage began (Eastern)'), {
    target: { value: '2026-11-15T09:00' },
  });
  fireEvent.change(screen.getByLabelText('Outage ended (Eastern)'), {
    target: { value: '2026-11-17T09:00' },
  });
  await userEvent.setup().click(screen.getByRole('button', { name: 'Show what moves' }));
  return (await screen.findByLabelText('What would move')).textContent ?? '';
}

describe('StaffOutage horses back below 21', () => {
  it('gives each kind its own sentence, the two counts adding up to the total', async () => {
    const text = await previewText(5, 3);

    expect(text).toContain('2 horses that turned 21 during the outage go back below 21.');
    expect(text).toContain(
      '3 horses that are 21 or older now go back below 21 and are no longer retired. Staff they let go do not come back.'
    );
    expect(text).not.toContain('5 horses');
  });

  it('says one horse in the singular and leaves out the sentence with none', async () => {
    const text = await previewText(1, 1);

    expect(text).toContain(
      '1 horse that is 21 or older now goes back below 21 and is no longer retired. Staff it let go do not come back.'
    );
    expect(text).not.toContain('turned 21');
  });

  it('says nothing of other horses when all turned 21 during the outage', async () => {
    const text = await previewText(1, 0);

    expect(text).toContain('1 horse that turned 21 during the outage goes back below 21.');
    expect(text).not.toContain('21 or older');
  });

  it('says nothing of either when no horse goes back below 21', async () => {
    const text = await previewText(0, 0);

    expect(text).not.toContain('turned 21');
    expect(text).not.toContain('21 or older');
  });
});
