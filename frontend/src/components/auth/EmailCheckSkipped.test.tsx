/**
 * Equoria-8czo4 (owner ruling 2026-12-28): the server of the owner's local copy
 * answers `emailCheckSkipped: true`, and then no screen holds an unconfirmed player
 * back. Without that exact answer every screen behaves as before.
 *
 * Real AuthProvider, router, guards and pages; only the network is stubbed (MSW).
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { server } from '@/test/msw/server';
import LoginPage from '@/pages/LoginPage';
import { WhileYouWereGone } from '@/components/hub/WhileYouWereGone';
import { PublicInfoLayout } from '@/components/layout/PublicInfoLayout';
import EmailVerificationGuard from './EmailVerificationGuard';
import OnboardingGuard from './OnboardingGuard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const visitKey = 'equoria-last-visit:u1';

const unconfirmed = {
  id: 'u1',
  username: 'localplayer',
  email: 'local@example.com',
  emailVerified: false,
  completedOnboarding: true,
  onboardingStep: 10,
};
const newcomer = { completedOnboarding: false, onboardingStep: 0 };
const skipped = { emailCheckSkipped: true };

/** Everything but the server's exact `true` keeps the check. */
const notSkipped: Array<[string, Record<string, unknown>]> = [
  ['absent', {}],
  ['false', { emailCheckSkipped: false }],
  ['null', { emailCheckSkipped: null }],
  ['the word "true"', { emailCheckSkipped: 'true' }],
  ['the number 1', { emailCheckSkipped: 1 }],
];

describe('the local copy does not ask for a confirmed email (Equoria-8czo4)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
  });

  function stubPlayer(fields: Record<string, unknown>, { signedIn = true } = {}) {
    let open = signedIn;
    const user = { ...unconfirmed, ...fields };
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        open
          ? HttpResponse.json({ status: 'success', data: { user } })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        open = true;
        return HttpResponse.json({ status: 'success', data: { user, csrfToken: 'csrf-local' } });
      })
    );
  }

  function renderAt(path: string) {
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
            <EmailVerificationGuard>
              <OnboardingGuard>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/verify-email" element={<div data-testid="verify-page" />} />
                  <Route path="/onboarding" element={<div data-testid="onboarding-page" />} />
                  <Route
                    path="/"
                    element={
                      <div data-testid="stable-page">
                        <WhileYouWereGone />
                      </div>
                    }
                  />
                  <Route
                    path="/terms"
                    element={
                      <PublicInfoLayout
                        eyebrow="Rules"
                        title="Terms"
                        lead="Lead"
                        lastUpdated="Today"
                        testId="terms-page"
                      >
                        <p>Terms</p>
                      </PublicInfoLayout>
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

  async function signIn() {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/email address/i), 'local@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));
  }

  it('leaves her in her stable and records the visit', async () => {
    stubPlayer(skipped);
    renderAt('/');

    await waitFor(() => expect(localStorage.getItem(visitKey)).not.toBeNull());
    expect(screen.getByTestId('stable-page')).toBeInTheDocument();
    expect(screen.queryByTestId('verify-page')).not.toBeInTheDocument();
  });

  it('takes her from the sign-in page into the game', async () => {
    stubPlayer(skipped, { signedIn: false });
    renderAt('/login');
    await signIn();

    expect(await screen.findByTestId('stable-page')).toBeInTheDocument();
    expect(screen.queryByTestId('verify-page')).not.toBeInTheDocument();
  });

  it.each(['/', '/verify-email'])('takes a new player from %s to the wizard', async (path) => {
    stubPlayer({ ...skipped, ...newcomer });
    renderAt(path);

    expect(await screen.findByTestId('onboarding-page')).toBeInTheDocument();
  });

  it('offers the way back to the stable on a public page', async () => {
    stubPlayer(skipped);
    renderAt('/terms');

    // Signed out, the page shows no such link; waiting for it waits for the profile.
    expect(await screen.findByRole('link', { name: 'Back to Stable' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Verify Email' })).not.toBeInTheDocument();
  });

  describe.each(notSkipped)('when the answer is %s', (_name, fields) => {
    it('holds her on the verify page', async () => {
      stubPlayer({ ...fields, ...newcomer });
      renderAt('/');

      expect(await screen.findByTestId('verify-page')).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-page')).not.toBeInTheDocument();
      expect(localStorage.getItem(visitKey)).toBeNull();
    });

    it('sends her from the sign-in page to the verify page', async () => {
      stubPlayer(fields, { signedIn: false });
      renderAt('/login');
      await signIn();

      expect(await screen.findByTestId('verify-page')).toBeInTheDocument();
    });

    it('offers the verify page on a public page', async () => {
      stubPlayer(fields);
      renderAt('/terms');

      expect(await screen.findByRole('link', { name: 'Verify Email' })).toBeInTheDocument();
    });
  });
});
