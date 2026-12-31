/**
 * Equoria-drx85: a player who finished the wizard in another tab, and presses its last
 * button here, is taken to the stable instead of being left on the wizard.
 *
 * Real OnboardingPage, AuthProvider, router and guards; only the network is stubbed
 * (MSW), with the server's refusal of a second starter horse.
 */

import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import type { User } from '@/hooks/useAuth';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { userMessageFor } from '@/lib/http/userMessage';
import { server } from '@/test/msw/server';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import OnboardingGuard from '@/components/auth/OnboardingGuard';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import OnboardingPage from '../OnboardingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const newPlayer: User = {
  id: 'u7',
  username: 'NewRider',
  email: 'newrider@equoria.local',
  money: 1000,
  level: 1,
  xp: 0,
  emailVerified: true,
  completedOnboarding: false,
  onboardingStep: 0,
};

/** What the profile read finds: the player as the server holds them now, or a failure. */
type ProfileRead = () => Response | Promise<Response>;

const profileOf = (changes: Partial<User>) =>
  HttpResponse.json({ status: 'success', data: { user: { ...newPlayer, ...changes } } });

const refusal = (status: number, message: string) =>
  HttpResponse.json({ success: false, status: 'error', message }, { status });

const alreadyChosen = () => refusal(409, 'Your starter horse has already been chosen.');

describe('the last wizard button after the wizard was finished in another tab (Equoria-drx85)', () => {
  let queryClient: QueryClient;
  let visited: string[];
  let profileReads: number;
  let advances: number;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    claimRosterPlace(newPlayer.id);
    sessionStorage.setItem('equoria-onboarding-step', 'ready');
    sessionStorage.setItem(
      'equoria-onboarding-horse',
      JSON.stringify({ breedId: 1, breedName: 'Thoroughbred', gender: 'Mare', horseName: 'Star' })
    );
    visited = [];
    profileReads = 0;
    advances = 0;
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: newPlayer.email,
      verifiedAt: null,
    });
    // This tab's profile is from before the other tab finished.
    queryClient.setQueryData(['profile'], { user: newPlayer });
  });

  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
    sessionStorage.clear();
  });

  function stubServer(read: ProfileRead, advance: () => Response = alreadyChosen) {
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () => {
        profileReads += 1;
        return read();
      }),
      http.post(`${base}/api/v1/auth/advance-onboarding`, () => {
        advances += 1;
        return advance();
      })
    );
  }

  function AddressLog() {
    const { pathname } = useLocation();
    useEffect(() => {
      visited.push(pathname);
    }, [pathname]);
    return null;
  }

  async function pressLastButton() {
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/onboarding']}>
            <AddressLog />
            <EmailVerificationGuard>
              <OnboardingGuard>
                <Routes>
                  <Route
                    path="/onboarding"
                    element={
                      <ProtectedRoute>
                        <OnboardingPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/login" element={<div>Login page</div>} />
                  <Route
                    path="/"
                    element={
                      <ProtectedRoute>
                        <div>Stable page</div>
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </OnboardingGuard>
            </EmailVerificationGuard>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
    await userEvent.click(await screen.findByTestId('onboarding-next'));
  }

  const mutationSettled = () =>
    waitFor(() => expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe('error'));

  async function expectStayedWithMessage(status: number) {
    expect(await screen.findByRole('alert')).toHaveTextContent(
      userMessageFor({ statusCode: status }).message
    );
    expect(visited).toEqual(['/onboarding']);
    expect(screen.getByTestId('onboarding-next')).toBeEnabled();
    expect(sessionStorage.getItem('equoria-onboarding-step')).toBe('ready');
    expect(sessionStorage.getItem('equoria-day1')).toBeNull();
  }

  async function expectInStable() {
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    // The address is noted just after the page is drawn.
    await waitFor(() => expect(visited).toEqual(['/onboarding', '/']));
    expect(sessionStorage.getItem('equoria-onboarding-step')).toBeNull();
    expect(sessionStorage.getItem('equoria-onboarding-horse')).toBeNull();
    // The horse is not asked for a second time.
    expect(advances).toBe(1);
  }

  it('opens the stable on the first day when the tour is still to come', async () => {
    stubServer(() => profileOf({ onboardingStep: 1 }));
    queryClient.setQueryData(['horses'], []);

    await pressLastButton();

    await expectInStable();
    expect(profileReads).toBe(1);
    expect(sessionStorage.getItem('equoria-day1')).toBe('1');
    expect(queryClient.getQueryState(['horses'])?.isInvalidated).toBe(true);
  });

  it('opens the stable, with no first day, when the tour has already ended', async () => {
    stubServer(() => profileOf({ onboardingStep: 10, completedOnboarding: true }));

    await pressLastButton();

    await expectInStable();
    expect(sessionStorage.getItem('equoria-day1')).toBeNull();
  });

  it('keeps the button busy while the profile is read', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    stubServer(async () => {
      await released;
      return profileOf({ onboardingStep: 1 });
    });

    await pressLastButton();
    try {
      await waitFor(() => expect(profileReads).toBe(1));
      expect(screen.getByTestId('onboarding-next')).toBeDisabled();
      expect(screen.getByTestId('onboarding-next')).toHaveTextContent('Starting your journey…');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      release();
    }
    await expectInStable();
  });

  it('shows the message and stays when the profile says the wizard is not finished', async () => {
    stubServer(() => profileOf({}));

    await pressLastButton();

    await expectStayedWithMessage(409);
    expect(profileReads).toBe(1);
  });

  it('shows the message and stays when the profile cannot be read', async () => {
    stubServer(() => refusal(500, 'No profile today'));

    await pressLastButton();

    await expectStayedWithMessage(409);
    expect(profileReads).toBe(1);
  });

  it.each([400, 500])('reads no profile after a %i', async (status) => {
    stubServer(
      () => profileOf({ onboardingStep: 1 }),
      () => refusal(status, 'Refused')
    );

    await pressLastButton();

    await expectStayedWithMessage(status);
    expect(profileReads).toBe(0);
  });

  it('moves nothing when another player signs in during the read', async () => {
    stubServer(() => profileOf({ id: 'u8', onboardingStep: 1 }));

    await pressLastButton();

    await mutationSettled();
    expect(profileReads).toBe(1);
    expect(visited).toEqual(['/onboarding']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('equoria-day1')).toBeNull();
  });
});
