/**
 * Equoria-8czo4: a profile read that began before the player finished the wizard, and
 * answers after it, must not send her back into the wizard.
 *
 * Real OnboardingPage, AuthProvider, router and guards; only the network is stubbed
 * (MSW), with the shape of the server's answers.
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

describe('finishing the wizard while a profile read is under way (Equoria-8czo4)', () => {
  let queryClient: QueryClient;
  let visited: string[];
  /** The onboarding step each profile read found on the server when it was asked. */
  let reads: number[];
  let releaseFirstRead: () => void;
  let firstReadAnswered: Promise<void>;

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
    reads = [];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: newPlayer.email,
      verifiedAt: null,
    });
    stubServer();
  });

  afterEach(() => {
    releaseFirstRead();
    queryClient.clear();
    localStorage.clear();
    sessionStorage.clear();
  });

  /** The first profile read is answered only when it is released. */
  function stubServer() {
    let step = 0;
    const released = new Promise<void>((resolve) => (releaseFirstRead = resolve));
    let noteAnswered = () => {};
    firstReadAnswered = new Promise<void>((resolve) => (noteAnswered = resolve));
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        const stepWhenAsked = step;
        reads.push(stepWhenAsked);
        if (reads.length === 1) {
          await released;
          noteAnswered();
        }
        return HttpResponse.json({
          status: 'success',
          data: { user: { ...newPlayer, onboardingStep: stepWhenAsked, stableName: 'Hill Farm' } },
        });
      }),
      http.post(`${base}/api/v1/auth/advance-onboarding`, () => {
        step = 1;
        return HttpResponse.json({ success: true, data: { step: 1, completed: false } });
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

  function openWizard() {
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
  }

  const cachedUser = () => queryClient.getQueryData<{ user: User }>(['profile'])?.user;

  it('keeps her in the stable when the old answer arrives, and reads her profile again', async () => {
    // Old enough to be asked for again as soon as the page opens, as after sign-up.
    queryClient.setQueryData(['profile'], { user: newPlayer }, { updatedAt: 1 });
    openWizard();
    await waitFor(() => expect(reads).toEqual([0]));

    await userEvent.click(await screen.findByTestId('onboarding-next'));
    expect(await screen.findByText('Stable page')).toBeInTheDocument();

    releaseFirstRead();
    await firstReadAnswered;
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(visited).toEqual(['/onboarding', '/']);
    expect(screen.getByText('Stable page')).toBeInTheDocument();
    expect(cachedUser()?.onboardingStep).toBe(1);
    // The read that was given up is made up for: it brings what sign-up did not.
    expect(reads).toEqual([0, 1]);
    expect(cachedUser()?.stableName).toBe('Hill Farm');
  });

  it('goes straight to the stable when no profile read is under way', async () => {
    queryClient.setQueryData(['profile'], { user: newPlayer });
    openWizard();

    await userEvent.click(await screen.findByTestId('onboarding-next'));
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(visited).toEqual(['/onboarding', '/']);
    expect(reads).toEqual([]);
  });
});
