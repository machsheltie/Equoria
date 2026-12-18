/**
 * RiderList — a paid marketplace refresh updates the coin balance shown at the
 * top, without another action (Equoria-2xa5s, mirrors GroomList.refreshBalance;
 * the staff refresh fee story is Equoria-7rh8m).
 *
 * The balance is server state under ['profile'] (useProfile in hooks/useAuth).
 * useRefreshRiderMarketplace must invalidate ['profile'] after a paid refresh.
 *
 * Boundary-level: the real RiderList, useRefreshRiderMarketplace and useProfile
 * run; only the network is stubbed (MSW). The refresh fee is the one the backend
 * charges: riderMarketplaceConfig.premiumRefreshCost = 50
 * (backend/modules/riders/services/riderMarketplace.mjs), served as refreshCost.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { useProfile } from '@/hooks/useAuth';
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const MARKETPLACE = `${base}/api/v1/riders/marketplace`;
const REFRESH = `${base}/api/v1/riders/marketplace/refresh`;
const freeAgentsUrl = `${base}/api/v1/riders/free-agents`;
const PROFILE = `${base}/api/v1/auth/profile`;

/** Backend riderMarketplaceConfig.premiumRefreshCost (riderMarketplace.mjs). */
const paidRefreshCost = 50;

const marketplace = (paid: boolean) => ({
  riders: [
    {
      marketplaceId: 'mk-1',
      firstName: 'Ada',
      lastName: 'Vane',
      personality: 'methodical',
      experience: 300,
      weeklyRate: 100,
      bio: 'Steady in the saddle.',
    },
  ],
  lastRefresh: new Date().toISOString(),
  nextFreeRefresh: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  refreshCost: paid ? paidRefreshCost : 0,
  canRefreshFree: !paid,
});

/** Stands in for the coin count at the top of the page: the real ['profile'] query. */
function ShownBalance() {
  const { data } = useProfile();
  return <output data-testid="shown-balance">{data ? String(data.user.money) : 'loading'}</output>;
}

/**
 * The server holds the balance. The profile reads return whatever it holds; a
 * successful refresh debits the fee server-side. `refreshOutcome` decides whether
 * the refresh succeeds or is refused.
 */
function serve(refreshOutcome: 'success' | 'refused') {
  let money = 5000;
  const posts: unknown[] = [];
  server.use(
    http.get(PROFILE, () =>
      HttpResponse.json({
        data: { user: { id: 'u1', username: 'player', email: 'p@example.com', money } },
      })
    ),
    http.get(MARKETPLACE, () => HttpResponse.json({ success: true, data: marketplace(true) })),
    http.get(freeAgentsUrl, () =>
      HttpResponse.json({ success: true, data: { riders: [], total: 0 } })
    ),
    http.post(REFRESH, async ({ request }) => {
      posts.push(((await request.json()) as { force?: unknown }).force);
      if (refreshOutcome === 'refused') {
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT leak' },
          { status: 400 }
        );
      }
      money -= paidRefreshCost;
      return HttpResponse.json({ success: true, data: marketplace(true) });
    })
  );
  return { posts };
}

function renderList() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <ShownBalance />
        <RiderList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('RiderList — coin balance after a paid refresh (Equoria-2xa5s)', () => {
  it('the shown balance drops by the fee after a successful paid refresh, without another action', async () => {
    const { posts } = serve('success');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByTestId('refresh-marketplace-button'));

    await waitFor(() => expect(posts).toEqual([true]));
    await waitFor(() =>
      expect(screen.getByTestId('shown-balance')).toHaveTextContent(String(5000 - paidRefreshCost))
    );
  });

  it('a refused paid refresh leaves the shown balance unchanged', async () => {
    const { posts } = serve('refused');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByTestId('refresh-marketplace-button'));

    await waitFor(() => expect(posts).toEqual([true]));
    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });
});
