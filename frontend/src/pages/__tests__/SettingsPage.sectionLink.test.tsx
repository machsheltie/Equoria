/**
 * Settings opens the section a link asks for (Equoria-10fyr, fix round 1, M-7).
 *
 * The forum's hidden-post note links to `/settings?section=blocked`, so a player
 * who wants to undo a mute or block lands on Muted & Blocked, not on Account. An
 * unknown section opens Account as before.
 *
 * Real AuthProvider, React Query, apiClient and SettingsPage; only the HTTP
 * transport is stubbed by MSW with the real response shapes.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import SettingsPage from '../SettingsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const player = {
  id: 7,
  username: 'MoonRider',
  email: 'moonrider@equoria.local',
  firstName: 'Moon',
  lastName: 'Rider',
  role: 'user',
  money: 5000,
  level: 1,
  xp: 0,
  welcomeSeen: true,
  completedOnboarding: true,
  onboardingStep: 10,
  preferences: { reducedMotion: false, highContrast: false, compactCards: false },
};

describe('Settings opens the section a link asks for', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['profile'], { user: player });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: player.email,
      verifiedAt: null,
    });
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player } })
      ),
      http.get(`${base}/api/v1/player-blocks`, () =>
        HttpResponse.json({
          players: [
            { userId: 'p-1', username: 'Willow', kind: 'mute', since: '2026-12-07T09:00:00Z' },
          ],
        })
      )
    );
  });

  function renderSettingsAt(entry: string) {
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[entry]}>
            <SettingsPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it('opens Muted & Blocked from the forum note link', async () => {
    renderSettingsAt('/settings?section=blocked');
    expect(await screen.findByTestId('settings-blocked')).toBeInTheDocument();
    expect(await screen.findByTestId('blocked-player-p-1')).toHaveTextContent('Willow');
    expect(screen.getByTestId('settings-nav-blocked')).toHaveAttribute('aria-current', 'true');
  });

  it('opens Account for an unknown section', async () => {
    renderSettingsAt('/settings?section=nowhere');
    expect(await screen.findByTestId('settings-nav-account')).toHaveAttribute(
      'aria-current',
      'true'
    );
    expect(screen.queryByTestId('settings-blocked')).toBeNull();
  });
});
