/**
 * Settings Display switches work; Notifications switches are gone
 * (Equoria-apfwp, ACC-04).
 *
 * Owner ruling 2026-10-28 (q247): "Make the display switches work and remove
 * the notification switches." Old behaviour: Reduced Motion, High Contrast and
 * Compact Cards saved a preference that nothing read, and the six
 * Notifications switches saved preferences the notification service never
 * consulted.
 *
 * Real AuthProvider, real React Query, real apiClient, real SettingsPage and
 * the real DisplayPreferencesApplier mounted as in App; only the HTTP transport
 * is stubbed by MSW with the real response shapes.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { DisplayPreferencesApplier } from '@/components/layout/DisplayPreferencesApplier';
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
  preferences: { reducedMotion: false, highContrast: false },
};

const root = () => document.documentElement;

describe('Settings Display switches (Equoria-apfwp)', () => {
  let queryClient: QueryClient;
  let saved: Record<string, boolean>;

  beforeEach(() => {
    saved = {};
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
        HttpResponse.json({
          success: true,
          data: { user: { ...player, preferences: { ...player.preferences, ...saved } } },
        })
      ),
      http.patch(`${base}/api/v1/auth/profile/preferences`, async ({ request }) => {
        Object.assign(saved, (await request.json()) as Record<string, boolean>);
        return HttpResponse.json({
          success: true,
          data: { preferences: { ...player.preferences, ...saved } },
        });
      })
    );
  });

  afterEach(() => {
    delete root().dataset.reducedMotion;
    delete root().dataset.highContrast;
  });

  function renderSettings() {
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/settings']}>
            <DisplayPreferencesApplier />
            <SettingsPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it('has no Notifications section', async () => {
    renderSettings();
    const nav = await screen.findByTestId('settings-nav');
    expect(within(nav).queryByText('Notifications')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-nav-notifications')).not.toBeInTheDocument();
    expect(within(nav).getByText('Display')).toBeInTheDocument();
  });

  it.each([
    ['display-reduced-motion', 'reducedMotion', 'reducedMotion'],
    ['display-high-contrast', 'highContrast', 'highContrast'],
  ] as const)(
    'flipping %s on applies it to the page and saves it',
    async (testId, key, datasetKey) => {
      const user = userEvent.setup();
      renderSettings();
      await user.click(await screen.findByTestId('settings-nav-display'));
      expect(root().dataset[datasetKey]).toBeUndefined();

      await user.click(within(screen.getByTestId(testId)).getByRole('switch'));

      await waitFor(() => expect(root().dataset[datasetKey]).toBe('true'));
      await waitFor(() => expect(saved[key]).toBe(true));

      await user.click(within(screen.getByTestId(testId)).getByRole('switch'));
      await waitFor(() => expect(root().dataset[datasetKey]).toBeUndefined());
    }
  );

  // Compact Cards left Settings (Q-DESK-1094 A); a player may still have it saved.
  it('offers two switches, and one with Compact Cards saved changes High Contrast alone', async () => {
    saved = { compactCards: true };
    const sent: unknown[] = [];
    server.use(
      http.patch(`${base}/api/v1/auth/profile/preferences`, async ({ request }) => {
        const body = (await request.json()) as Record<string, boolean>;
        sent.push(body);
        Object.assign(saved, body);
        return HttpResponse.json({
          success: true,
          data: { preferences: { ...player.preferences, ...saved } },
        });
      })
    );
    const user = userEvent.setup();
    queryClient.setQueryData(['profile'], {
      user: { ...player, preferences: { ...player.preferences, ...saved } },
    });
    renderSettings();
    await user.click(await screen.findByTestId('settings-nav-display'));
    const display = within(screen.getByTestId('settings-display'));
    expect(display.getAllByRole('switch')).toHaveLength(2);
    expect(display.queryByText('Compact Cards')).not.toBeInTheDocument();
    expect(root().dataset.compactCards).toBeUndefined();

    await user.click(within(screen.getByTestId('display-high-contrast')).getByRole('switch'));
    await waitFor(() => expect(root().dataset.highContrast).toBe('true'));
    await waitFor(() => expect(sent).toEqual([{ highContrast: true }]));
  });

  it('a saved switch is applied on arrival, before Settings is opened', async () => {
    queryClient.setQueryData(['profile'], {
      user: { ...player, preferences: { ...player.preferences, highContrast: true } },
    });
    saved = { highContrast: true };
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <DisplayPreferencesApplier />
        </AuthProvider>
      </QueryClientProvider>
    );
    await waitFor(() => expect(root().dataset.highContrast).toBe('true'));
    expect(root().dataset.reducedMotion).toBeUndefined();
  });
});
