/**
 * My Trainers and My Riders when a list that was read before cannot be read again
 * (Equoria-hxt2t). The full error panel is for lists that were never read: a saved list keeps
 * its cards, with the reason and Try Again above them. A saved list with nobody on it has
 * no cards to keep, and "none hired" may no longer be true: that is the error panel too.
 *
 * Real dashboards, hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import { ownRider, ownTrainer, serveStable } from '@/test/stableStaff';
import MyTrainersDashboard from '../trainer/MyTrainersDashboard';
import MyRidersDashboard from '../rider/MyRidersDashboard';

const trainers = {
  page: <MyTrainersDashboard userId="user-hxt2t" />,
  people: 'trainers',
  assignments: 'trainerAssignments',
  card: 'trainer-card-5',
  none: 'No Trainers Hired',
  notice: "The newest list of your trainers didn't load.",
  panel: "Couldn't load your trainers",
} as const;
const riders = {
  page: <MyRidersDashboard userId="user-hxt2t" onBrowseMarketplace={() => {}} />,
  people: 'riders',
  assignments: 'riderAssignments',
  card: 'rider-card-5',
  none: 'No Riders Hired',
  notice: "The newest list of your riders didn't load.",
  panel: "Couldn't load your riders",
} as const;

function open(qc: QueryClient, page: React.ReactElement) {
  return render(
    <QueryClientProvider client={qc}>
      <BrowserRouter>{page}</BrowserRouter>
    </QueryClientProvider>
  );
}

/** Read the lists once, leave, and come back when `lost` of them no longer answers. */
async function comeBack(
  staff: typeof trainers | typeof riders,
  lost: 'people' | 'assignments',
  hired = true
) {
  const state = serveStable();
  if (hired) {
    state.trainers = [ownTrainer(5, 'Bram Holt')];
    state.riders = [ownRider(5, 'Zoe Vale')];
  }
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const first = open(qc, staff.page);
  await (hired ? screen.findByTestId(staff.card) : screen.findByText(staff.none));
  first.unmount();

  state.failing[staff[lost]] = 500;
  await qc.invalidateQueries();
  open(qc, staff.page);
  return state;
}

describe.each([
  ['My Trainers', trainers],
  ['My Riders', riders],
])('%s: a saved list whose first re-read fails (Equoria-hxt2t)', (_name, staff) => {
  it.each(['people', 'assignments'] as const)(
    'keeps the cards when the %s read fails, says so, and Try Again recovers',
    async (lost) => {
      const state = await comeBack(staff, lost);
      const notice = await screen.findByText(staff.notice);
      expect(screen.getByTestId(staff.card)).toBeInTheDocument();
      expect(screen.queryByText(staff.panel)).not.toBeInTheDocument();
      expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();

      state.failing = {};
      await userEvent.setup().click(screen.getByRole('button', { name: 'Try Again' }));
      await waitFor(() => expect(notice).not.toBeInTheDocument());
      expect(screen.getByTestId(staff.card)).toBeInTheDocument();
      // Try Again is gone: the keyboard's place is not.
      expect(document.body).not.toHaveFocus();
    }
  );

  it('with nobody on the saved list it is the error panel, not a "none hired" that may be old', async () => {
    await comeBack(staff, 'people', false);
    expect(await screen.findByText(staff.panel)).toBeInTheDocument();
    expect(screen.queryByText(staff.none)).not.toBeInTheDocument();
  });
});
