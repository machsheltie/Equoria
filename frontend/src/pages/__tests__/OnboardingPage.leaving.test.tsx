/**
 * Equoria-uemqx: "Let's Go!" stays busy until the page has changed.
 *
 * The router changes page in a transition, so the wizard stays up while the stable page's
 * code is loading. Its button must not wake up in that time: a second press would ask for a
 * second starter horse and show a refusal.
 *
 * Real OnboardingPage, AuthProvider, router, lazy page and error boundary; only the network
 * is stubbed (MSW).
 */

import { lazy, Suspense, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import AppCrashFallback from '@/components/layout/AppCrashFallback';
import ErrorBoundary from '@/components/layout/ErrorBoundary';
import { AuthProvider } from '@/contexts/AuthContext';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import OnboardingPage from '../OnboardingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const newPlayer = {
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

type LazyModule = { default: () => ReactNode };

const finished = () => HttpResponse.json({ success: true, data: { step: 1, completed: false } });
const refused = (status: number) =>
  HttpResponse.json({ success: false, status: 'error', message: 'Refused' }, { status });

describe('the last wizard button while the stable page is loading (Equoria-uemqx)', () => {
  let queryClient: QueryClient;
  let advances: number;

  beforeEach(() => {
    sessionStorage.clear();
    claimRosterPlace(newPlayer.id);
    sessionStorage.setItem('equoria-onboarding-step', 'ready');
    sessionStorage.setItem(
      'equoria-onboarding-horse',
      JSON.stringify({ breedId: 1, breedName: 'Thoroughbred', gender: 'Mare', horseName: 'Star' })
    );
    advances = 0;
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['profile'], { user: newPlayer });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: newPlayer.email,
      verifiedAt: null,
    });
  });

  afterEach(() => {
    queryClient.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  function stubAdvance(answer: () => Response) {
    server.use(
      http.post(`${base}/api/v1/auth/advance-onboarding`, () => {
        advances += 1;
        return answer();
      })
    );
  }

  /** A stable page whose code arrives only when the test says so, or never does. */
  function heldPage() {
    let arrive!: (page: LazyModule) => void;
    let fail!: (reason: Error) => void;
    const load = vi.fn(
      () =>
        new Promise<LazyModule>((resolve, reject) => {
          arrive = resolve;
          fail = reject;
        })
    );
    const Page = lazy(load);
    return {
      element: <Page />,
      load,
      arrive: () => act(async () => arrive({ default: () => <div>Stable page</div> })),
      fail: (reason: Error) => act(async () => fail(reason)),
    };
  }

  function renderWizard(stable: ReactNode) {
    render(
      <ErrorBoundary
        fallback={({ reset, error }) => <AppCrashFallback onRetry={reset} error={error} />}
      >
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={['/onboarding']}>
              <Suspense fallback={<div>Loading page</div>}>
                <Routes>
                  <Route path="/onboarding" element={<OnboardingPage />} />
                  <Route path="/" element={stable} />
                </Routes>
              </Suspense>
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    );
  }

  const button = () => screen.getByTestId('onboarding-next');
  const mutationStatus = () => queryClient.getMutationCache().getAll()[0]?.state.status;

  /** Press, then wait until the save is over and the router is asking for the stable page. */
  async function leave(load: () => unknown) {
    await userEvent.click(await screen.findByTestId('onboarding-next'));
    await waitFor(() => expect(load).toHaveBeenCalled());
    await waitFor(() => expect(mutationStatus()).not.toBe('pending'));
    // The page hears of the ended save on a timer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }

  async function expectStillBusy() {
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent('Starting your journey…');
    await userEvent.click(button());
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(advances).toBe(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  }

  it('stays busy after the save until the stable page has arrived', async () => {
    stubAdvance(() => (advances > 1 ? refused(409) : finished()));
    const stable = heldPage();
    renderWizard(stable.element);

    await leave(stable.load);
    await expectStillBusy();

    await stable.arrive();
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-next')).not.toBeInTheDocument();
  });

  it('stays busy the same way when another tab had already finished the wizard', async () => {
    stubAdvance(() => refused(409));
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: { user: { ...newPlayer, onboardingStep: 1 } },
        })
      )
    );
    const stable = heldPage();
    renderWizard(stable.element);

    await leave(stable.load);
    await expectStillBusy();

    await stable.arrive();
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
  });

  it('sends one request for two presses in the same tick', async () => {
    stubAdvance(finished);
    renderWizard(<div>Stable page</div>);
    const last = await screen.findByTestId('onboarding-next');

    act(() => {
      fireEvent.click(last);
      fireEvent.click(last);
    });

    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    expect(advances).toBe(1);
  });

  it('gives the button back after a failed save, and the next press sends again', async () => {
    stubAdvance(() => (advances === 1 ? refused(500) : finished()));
    renderWizard(<div>Stable page</div>);

    await userEvent.click(await screen.findByTestId('onboarding-next'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await waitFor(() => expect(button()).toBeEnabled());
    expect(button()).toHaveTextContent("Let's Go!");

    await userEvent.click(button());
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    expect(advances).toBe(2);
  });

  it('does not keep the button busy when the answer is not written for this player', async () => {
    stubAdvance(() => {
      // Another document claims the tab while the save is under way.
      sessionStorage.setItem('equoria:rosterOwner', 'u8');
      return finished();
    });
    renderWizard(<div>Stable page</div>);

    await userEvent.click(await screen.findByTestId('onboarding-next'));

    await waitFor(() => expect(mutationStatus()).toBe('success'));
    await waitFor(() => expect(button()).toBeEnabled());
    expect(screen.queryByText('Stable page')).not.toBeInTheDocument();
  });

  it('gives a way on, not a busy button, when the stable page cannot be loaded', async () => {
    // React reports the caught error to the console.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubAdvance(finished);
    const stable = heldPage();
    renderWizard(stable.element);
    await leave(stable.load);

    await stable.fail(new Error('The page did not load'));

    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /home/i })).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-next')).not.toBeInTheDocument();
  });
});
