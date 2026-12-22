/**
 * WhileYouWereGone Component Tests
 *
 * Boundary-level tests (Equoria-fefh2.12): the component renders against the
 * REAL `useWhileYouWereGone` hook (real React Query + real `apiClient`) with
 * the network boundary stubbed by MSW (`server.use(...)`) — NOT a
 * `vi.mock('@/hooks/api/useWhileYouWereGone')`. This exercises the real
 * query-key construction, the `enabled` gating, the `{ success, data }`
 * envelope unwrap, and the loading→data transition end-to-end. Auth state is
 * provided through the REAL `AuthContext` via `MockAuthProvider` (a real
 * provider, not a module mock). localStorage drives the 4-hour absence gate.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { WhileYouWereGone } from '../WhileYouWereGone';
import type { WYAGItem } from '@/hooks/api/useWhileYouWereGone';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const wyagPath = `${base}/api/v1/while-you-were-gone`;

const lastVisitKey = 'equoria-last-visit';
const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

const mockItems: WYAGItem[] = [
  {
    type: 'competition-result' as const,
    priority: 1,
    title: 'Thunder won 1st place!',
    description: 'Dressage Grand Prix',
    timestamp: new Date().toISOString(),
    actionUrl: '/competitions/1',
  },
  {
    type: 'foal-milestone' as const,
    priority: 2,
    title: 'Luna reached weanling stage',
    description: '',
    timestamp: new Date().toISOString(),
  },
];

/**
 * Stub the WYAG network boundary with a given items payload. The hook unwraps
 * the `{ success, data }` envelope, so the test mirrors the real wire shape.
 */
function stubWyag(items: WYAGItem[], opts: { hasMore?: boolean } = {}) {
  server.use(
    http.get(wyagPath, () =>
      HttpResponse.json({
        success: true,
        data: { items, since: fiveHoursAgo, hasMore: opts.hasMore ?? false },
      })
    )
  );
}

function renderWYAG(opts: { completedOnboarding?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ completedOnboarding: opts.completedOnboarding ?? true }}>
        <BrowserRouter>
          <WhileYouWereGone />
        </BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('WhileYouWereGone', () => {
  beforeEach(() => {
    localStorage.clear();
    stubWyag(mockItems);
  });

  afterEach(() => {
    localStorage.clear();
    // "Okay" navigates the real BrowserRouter; put the address back.
    window.history.replaceState({}, '', '/');
  });

  it('does not show when user has not been away long enough', () => {
    // Set last visit to 1 hour ago (under 4h threshold)
    localStorage.setItem(lastVisitKey, new Date(Date.now() - 60 * 60 * 1000).toISOString());
    renderWYAG();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not show for users who have not completed onboarding', () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG({ completedOnboarding: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows overlay when user has been away for 4+ hours', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('While You Were Away')).toBeInTheDocument();
  });

  it('renders in a portal (document.body)', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    await screen.findByRole('dialog');
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeInTheDocument();
  });

  it('displays WYAG items fetched from the network boundary', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    expect(await screen.findByText('Thunder won 1st place!')).toBeInTheDocument();
    expect(screen.getByText('Luna reached weanling stage')).toBeInTheDocument();
  });

  // Equoria-oey96.29: the backend now emits the three previously-missing event
  // types (club-activity / training-complete / market-sale). The component
  // already declares icons for all six types (TYPE_ICONS) and renders each item
  // generically, so these render through the same WYAGRow path. This arm proves
  // it against the real hook + MSW boundary (mirroring the backend's item shape).
  it('renders the three new event types (club-activity, training-complete, market-sale)', async () => {
    stubWyag([
      {
        type: 'club-activity' as const,
        priority: 4,
        title: 'RiderJane joined Dressage Masters',
        description: 'New club member',
        timestamp: new Date().toISOString(),
        actionUrl: '/clubs',
      },
      {
        type: 'training-complete' as const,
        priority: 5,
        title: 'Thunder is ready to train again',
        description: 'Training cooldown has expired',
        timestamp: new Date().toISOString(),
        actionUrl: '/training',
      },
      {
        type: 'market-sale' as const,
        priority: 6,
        title: 'Star sold for 1,200 EQ',
        description: 'Purchased by buyerBob',
        timestamp: new Date().toISOString(),
        actionUrl: '/marketplace',
      },
    ]);
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    expect(await screen.findByText('RiderJane joined Dressage Masters')).toBeInTheDocument();
    expect(screen.getByText('Thunder is ready to train again')).toBeInTheDocument();
    // market-sale specifically (plan step 4).
    expect(screen.getByText('Star sold for 1,200 EQ')).toBeInTheDocument();
  });

  // Owner ruling 2026-10-23 (Equoria-wbt8l) changed this contract. Old: a
  // "Continue to Stable" button and an X both closed the overlay in place.
  // New: one button, "Okay", which takes the player to News.
  it('"Okay" closes the overlay and takes the player to News', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    fireEvent.click(await screen.findByRole('button', { name: 'Okay' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/news');
  });

  it('dismisses on Escape key press', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has one button, "Okay", and no separate close button (Equoria-wbt8l)', async () => {
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    const dialog = await screen.findByRole('dialog');
    await screen.findByText('Thunder won 1st place!');
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual(['Okay']);
    expect(screen.queryByLabelText('Dismiss')).not.toBeInTheDocument();
  });

  it('shows loading skeletons while the boundary request is in flight', async () => {
    // Delay the network response so the loading state is observable.
    server.use(
      http.get(wyagPath, async () => {
        await delay(100);
        return HttpResponse.json({
          success: true,
          data: { items: mockItems, since: fiveHoursAgo, hasMore: false },
        });
      })
    );
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    const { container } = renderWYAG();
    // Dialog is shown immediately on long-absence; skeletons render while loading.
    await screen.findByRole('dialog');
    expect(container.ownerDocument.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
    // After the boundary resolves, real items replace the skeletons.
    await waitFor(() => expect(screen.getByText('Thunder won 1st place!')).toBeInTheDocument());
  });

  it('shows empty message when the boundary returns no items', async () => {
    stubWyag([]);
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();
    expect(await screen.findByText(/resting peacefully/)).toBeInTheDocument();
  });

  // Old behaviour: when the server reported more activity than the overlay
  // shows, a "+ more activity — explore your stable" line closed the list.
  // Owner ruling 2026-10-23 (Equoria-oey96.53): keep the title "While You Were
  // Away" and remove that line.
  it('keeps its title and shows no "+ more activity" line when there is more activity', async () => {
    stubWyag(mockItems, { hasMore: true });
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
    renderWYAG();

    expect(await screen.findByText('Thunder won 1st place!')).toBeInTheDocument();
    expect(screen.getByText('While You Were Away')).toBeInTheDocument();
    expect(screen.queryByText(/more activity/i)).not.toBeInTheDocument();
  });
});
