/**
 * Equoria-8czo4 (owner ruling 2026-12-28): after sign-up on the local copy, whose
 * server answers `emailCheckSkipped: true`, the player goes to the wizard and is
 * never shown the verify-email screen. Without that exact answer she still is.
 *
 * Real RegisterPage, AuthProvider, router and guards; only the network is stubbed
 * (MSW), with the shape of the server's register and profile answers.
 */

import { useLayoutEffect } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { server } from '@/test/msw/server';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import OnboardingGuard from '@/components/auth/OnboardingGuard';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import RegisterPage from '../RegisterPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const newAccount = {
  id: 'u1',
  username: 'johndoe',
  email: 'john@example.com',
  money: 1000,
  level: 1,
  xp: 0,
  emailVerified: false,
};

/** Everything but the server's exact `true` keeps the check. */
const notSkipped: Array<[string, Record<string, unknown>]> = [
  ['absent', {}],
  ['false', { emailCheckSkipped: false }],
  ['the word "true"', { emailCheckSkipped: 'true' }],
  ['the number 1', { emailCheckSkipped: 1 }],
];

describe('where sign-up takes a new player (Equoria-8czo4)', () => {
  let queryClient: QueryClient;
  let visited: string[];

  beforeEach(() => {
    localStorage.clear();
    visited = [];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
  });

  function stubServer(fields: Record<string, unknown>, { profileAnswersAfterSignUp = true } = {}) {
    let registered = false;
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        if (!registered) {
          return HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 });
        }
        if (!profileAnswersAfterSignUp) await delay('infinite');
        return HttpResponse.json({
          status: 'success',
          data: {
            user: { ...newAccount, ...fields, completedOnboarding: false, onboardingStep: 0 },
          },
        });
      }),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({ success: true, data: { verified: false, email: newAccount.email } })
      ),
      http.post(`${base}/api/v1/auth/register`, () => {
        registered = true;
        return HttpResponse.json(
          {
            success: true,
            message: 'User registered successfully.',
            data: {
              user: { ...newAccount, ...fields, isNewUser: true },
              csrfToken: 'csrf-new',
              sessionIssued: true,
              emailVerificationSent: true,
            },
          },
          { status: 201 }
        );
      })
    );
  }

  // Every address that reaches the screen. A layout effect runs in the same step as the page
  // is drawn, so the log is complete once the page can be found. A passive effect may still be
  // waiting then (Equoria-hk1me).
  function AddressLog() {
    const { pathname } = useLocation();
    useLayoutEffect(() => {
      visited.push(pathname);
    }, [pathname]);
    return null;
  }

  async function signUp() {
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/register']}>
            <AddressLog />
            <EmailVerificationGuard>
              <OnboardingGuard>
                <Routes>
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/verify-email" element={<div data-testid="verify-page" />} />
                  <Route
                    path="/onboarding"
                    element={
                      <ProtectedRoute>
                        <div data-testid="onboarding-page" />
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
    const user = userEvent.setup();
    const adult = new Date();
    adult.setUTCFullYear(adult.getUTCFullYear() - 20);
    await user.type(await screen.findByLabelText(/first name/i), 'John');
    await user.type(screen.getByLabelText(/last name/i), 'Doe');
    await user.type(screen.getByLabelText(/username/i), 'johndoe');
    await user.type(screen.getByLabelText(/email/i), 'john@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'SecurePass123@');
    await user.type(screen.getByLabelText(/confirm password/i), 'SecurePass123@');
    await user.type(screen.getByLabelText(/date of birth/i), adult.toISOString().slice(0, 10));
    await user.click(screen.getByRole('button', { name: /begin your journey/i }));
  }

  it.each([
    ['answers', true],
    ['has not answered yet', false],
  ])(
    'on the local copy goes straight to the wizard when the profile %s',
    async (_name, profileAnswersAfterSignUp) => {
      stubServer({ emailCheckSkipped: true }, { profileAnswersAfterSignUp });
      await signUp();

      expect(await screen.findByTestId('onboarding-page')).toBeInTheDocument();
      expect(visited).toEqual(['/register', '/onboarding']);
    }
  );

  it.each(notSkipped)(
    'goes to the verify-email screen when the skip answer is %s',
    async (_name, fields) => {
      stubServer(fields);
      await signUp();

      expect(await screen.findByTestId('verify-page')).toBeInTheDocument();
      expect(visited).toEqual(['/register', '/verify-email']);
    }
  );
});
