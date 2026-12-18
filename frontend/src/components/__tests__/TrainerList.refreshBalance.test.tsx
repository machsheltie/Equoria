/**
 * TrainerList — a paid marketplace refresh updates the coin balance shown at the
 * top, without another action (Equoria-2xa5s, mirrors GroomList.refreshBalance;
 * the staff refresh fee story is Equoria-7rh8m).
 *
 * The balance is server state under ['profile'] (useProfile in hooks/useAuth).
 * useRefreshTrainerMarketplace must invalidate ['profile'] after a paid refresh.
 *
 * Boundary-level: the real TrainerList, useRefreshTrainerMarketplace and
 * useProfile run; only the network is stubbed (MSW). The refresh fee is the one
 * the backend charges: trainerMarketplaceConfig.premiumRefreshCost = 50
 * (backend/modules/trainers/services/trainerMarketplace.mjs), served as refreshCost.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { useProfile } from '@/hooks/useAuth';
import TrainerList from '../trainer/TrainerList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const MARKETPLACE = `${base}/api/v1/trainers/marketplace`;
const REFRESH = `${base}/api/v1/trainers/marketplace/refresh`;
const PROFILE = `${base}/api/v1/auth/profile`;

/** Backend trainerMarketplaceConfig.premiumRefreshCost (trainerMarketplace.mjs). */
const paidRefreshCost = 50;

const marketplace = (paid: boolean) => ({
  trainers: [
    {
      marketplaceId: 'tr-1',
      firstName: 'Mara',
      lastName: 'Quill',
      starLevel: 'rookie',
      personality: 'patient',
      sessionRate: 40,
      bio: 'Quiet hands, long patience.',
      availability: true,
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
      <MemoryRouter>
        <MockAuthProvider userOverrides={{ money: 5000 }}>
          <ShownBalance />
          <TrainerList />
        </MockAuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('TrainerList — coin balance after a paid refresh (Equoria-2xa5s)', () => {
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
