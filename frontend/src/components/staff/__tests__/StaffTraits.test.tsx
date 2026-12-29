/**
 * StaffTraits: the Owner's trait list with rarities, the trait-reveal totals and
 * "run tonight's trait pass now" in the Steward's Office (Equoria-p7g0n, owner
 * ruling Q-DESK-509 A, 2026-12-07).
 *
 * The real staff hooks over the real apiClient; MSW stubs the HTTP boundary.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StaffTraits from '../StaffTraits';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ADMIN = `${base}/api/v1/admin`;

const roster = [
  {
    name: 'brave',
    label: 'Brave',
    type: 'positive',
    rarity: 'common',
    description: null,
    category: 'epigenetic',
  },
  {
    name: 'eagerLearner',
    label: 'Eager Learner',
    type: 'positive',
    rarity: 'uncommon',
    description: 'Shows enthusiasm for learning new skills and training.',
    category: 'epigenetic',
  },
  {
    name: 'heart',
    label: 'Heart',
    type: 'positive',
    rarity: 'legendary',
    description: null,
    category: 'epigenetic',
  },
  {
    name: 'fearful',
    label: 'Fearful',
    type: 'negative',
    rarity: 'common',
    description: null,
    category: 'epigenetic',
  },
  {
    name: 'competitive',
    label: 'Competitive',
    type: 'positive',
    rarity: 'ultraRare',
    description: null,
    category: 'epigenetic',
  },
];

const totals = {
  total: 12,
  byTraitName: { eagerLearner: 5, brave: 3, fearful: 2, intelligent: 2 },
  byCategory: { positive: 8, negative: 2, unknown: 2 },
  byDate: {},
  dateRange: { startDate: null, endDate: null },
  sourceType: null,
};

const json = (body: unknown, status = 200) => HttpResponse.json(body as object, { status });

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('StaffTraits', () => {
  let passCalls: number;
  let totalsReads: number;

  beforeEach(() => {
    passCalls = 0;
    totalsReads = 0;
    server.use(
      http.get(`${ADMIN}/traits/definitions`, () => json({ success: true, data: roster })),
      http.get(`${ADMIN}/traits/analytics`, () => {
        totalsReads += 1;
        return json({ success: true, data: totals });
      }),
      http.post(`${ADMIN}/traits/evaluate`, () => {
        passCalls += 1;
        return json({
          success: true,
          message: 'fixture',
          data: { skipped: null, horsesEvaluated: 14, changes: 3, errors: 0 },
        });
      })
    );
  });

  it('lists every trait by its authored name, with its leaning, rarity and times revealed', async () => {
    renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);

    const table = await screen.findByRole('table', { name: 'Every trait a horse can carry' });
    // On a narrow screen the table scrolls in its own box, which every browser's keyboard must reach.
    const box = screen.getByRole('region', { name: 'Every trait a horse can carry' });
    expect(box).toContainElement(table);
    expect(box).toHaveAttribute('tabindex', '0');
    const rows = within(table).getAllByRole('row').slice(1);
    const cells = rows.map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    );
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      'Brave',
      'Eager Learner',
      'Heart',
      'Fearful',
      'Competitive',
    ]);
    expect(cells).toEqual([
      ['Positive', 'Common', '3'],
      ['Positive', 'Uncommon', '5'],
      ['Positive', 'Legendary', '0'],
      ['Negative', 'Common', '2'],
      ['Positive', 'Ultra rare', '0'],
    ]);
  });

  it('gives the totals in words, counting traits no longer on the list apart', async () => {
    renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);

    expect(
      await screen.findByText(
        '12 traits revealed in all: 8 positive, 2 negative, and 2 from traits no longer on the list.'
      )
    ).toBeInTheDocument();
  });

  it('never shows a stored code name', async () => {
    const { container } = renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);

    await screen.findByRole('table', { name: 'Every trait a horse can carry' });
    const text = container.textContent ?? '';
    for (const code of [
      'eagerLearner',
      'ultraRare',
      'intelligent',
      'epigenetic',
      'settingsPendingOwner',
    ]) {
      expect(text).not.toContain(code);
    }
  });

  it('runs tonight’s trait pass now, says what it did and reads the totals again', async () => {
    const user = userEvent.setup();
    renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);
    await screen.findByRole('table', { name: 'Every trait a horse can carry' });
    const readsBefore = totalsReads;

    await user.click(screen.getByRole('button', { name: 'Run tonight’s trait pass now' }));

    expect(await screen.findByText('14 horses checked, 3 traits revealed.')).toBeInTheDocument();
    expect(passCalls).toBe(1);
    expect(totalsReads).toBeGreaterThan(readsBefore);
  });

  it('says plainly when the pass waits on the trait settings', async () => {
    server.use(
      http.post(`${ADMIN}/traits/evaluate`, () =>
        json({
          success: true,
          message: 'fixture',
          data: { skipped: 'settingsPendingOwner', horsesEvaluated: 0, changes: 0, errors: 0 },
        })
      )
    );
    const user = userEvent.setup();
    renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);
    await screen.findByRole('table', { name: 'Every trait a horse can carry' });

    await user.click(screen.getByRole('button', { name: 'Run tonight’s trait pass now' }));

    expect(
      await screen.findByText(
        'Nothing was revealed: the trait reveal settings are not finished yet.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/settingsPendingOwner/)).not.toBeInTheDocument();
  });

  it('explains a held or running pass', async () => {
    server.use(
      http.post(`${ADMIN}/traits/evaluate`, () =>
        json({ success: false, code: 'jobsHeld', message: 'held' }, 409)
      )
    );
    const user = userEvent.setup();
    renderWithClient(<StaffTraits onCheckinRequired={() => undefined} />);
    await screen.findByRole('table', { name: 'Every trait a horse can carry' });

    await user.click(screen.getByRole('button', { name: 'Run tonight’s trait pass now' }));

    expect(
      await screen.findByText(
        'The nightly jobs are held, or they are running now. Release them or wait, then try again.'
      )
    ).toBeInTheDocument();
  });

  it('returns to check-in when the browser’s check-in has run out', async () => {
    server.use(
      http.get(`${ADMIN}/traits/definitions`, () =>
        json({ success: false, code: 'staffCheckinRequired', message: 'check in' }, 403)
      )
    );
    let lapsed = 0;
    renderWithClient(<StaffTraits onCheckinRequired={() => (lapsed += 1)} />);

    await vi.waitFor(() => expect(lapsed).toBeGreaterThan(0));
  });
});
