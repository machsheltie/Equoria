/**
 * Email-verified login gate tests (Equoria-ymshj / BF-01).
 *
 * Verifies that:
 * - Logging in with an unverified account (`emailVerified: false`) routes
 *   straight to `/verify-email` with `fromLogin` notice (never entering `/`
 *   or a saved gameplay `from` route), and lets the player resend verification.
 * - Logging in with a verified account (`emailVerified: true`) enters gameplay
 *   normally.
 * - A 403 `emailNotVerified` refusal renders authored copy without leaking raw
 *   server wording or navigating.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import LoginPage from '../LoginPage';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

describe('LoginPage & VerifyEmailPage — email-verified login gate (Equoria-ymshj)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  function renderAuthFlow(initialEntries: Array<string | { pathname: string; state?: unknown }>) {
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={initialEntries}>
            <EmailVerificationGuard>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/" element={<div data-testid="home-gameplay">Home Gameplay</div>} />
                <Route
                  path="/stable"
                  element={<div data-testid="stable-gameplay">Stable Gameplay</div>}
                />
              </Routes>
            </EmailVerificationGuard>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it('routes an unverified login directly to /verify-email and supports resend', async () => {
    let signedIn = false;
    let resendCalls = 0;

    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        signedIn
          ? HttpResponse.json({
              status: 'success',
              data: {
                user: {
                  id: 'u-unverified',
                  username: 'unverifiedplayer',
                  email: 'unverified@example.com',
                  emailVerified: false,
                },
              },
            })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        signedIn
          ? HttpResponse.json({
              status: 'success',
              data: {
                verified: false,
                email: 'unverified@example.com',
                verifiedAt: null,
              },
            })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        signedIn = true;
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
            csrfToken: 'csrf-unverified',
          },
        });
      }),
      http.post(`${base}/api/v1/auth/resend-verification`, () => {
        resendCalls += 1;
        return HttpResponse.json({
          status: 'success',
          data: {
            emailSent: true,
            expiresAt: '2026-12-06T12:00:00.000Z',
          },
        });
      })
    );

    renderAuthFlow([{ pathname: '/login', state: { from: '/stable' } }]);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'unverified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    expect(await screen.findByTestId('verify-email-login-gate')).toHaveTextContent(
      /email address must be verified before you can enter equoria/i
    );
    expect(screen.queryByTestId('stable-gameplay')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-gameplay')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /resend verification email/i }));
    await waitFor(() => expect(resendCalls).toBe(1));
    expect(await screen.findByText(/new verification email has been sent/i)).toBeInTheDocument();
  });

  it('lets a verified account log in directly into gameplay', async () => {
    let signedIn = false;

    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        signedIn
          ? HttpResponse.json({
              status: 'success',
              data: {
                user: {
                  id: 'u-verified',
                  username: 'verifiedplayer',
                  email: 'verified@example.com',
                  emailVerified: true,
                },
              },
            })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        signedIn
          ? HttpResponse.json({
              status: 'success',
              data: {
                verified: true,
                email: 'verified@example.com',
                verifiedAt: '2026-12-05T10:00:00.000Z',
              },
            })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        signedIn = true;
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-verified',
              username: 'verifiedplayer',
              email: 'verified@example.com',
              emailVerified: true,
            },
            csrfToken: 'csrf-verified',
          },
        });
      })
    );

    renderAuthFlow(['/login']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'verified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    expect(await screen.findByTestId('home-gameplay')).toBeInTheDocument();
    expect(screen.queryByTestId('verify-email-login-gate')).not.toBeInTheDocument();
  });

  it('renders authored copy without leaking raw server text on 403 emailNotVerified', async () => {
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () =>
        HttpResponse.json(
          {
            success: false,
            status: 'error',
            code: 'emailNotVerified',
            message: 'internal raw server detail',
          },
          { status: 403 }
        )
      )
    );

    renderAuthFlow(['/login']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'unverified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    expect(
      await screen.findByText(/please verify your email address before entering equoria/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/internal raw server detail/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-gameplay')).not.toBeInTheDocument();
  });

  it('clears stale verified session truth when switching to an unverified account in the same tab', async () => {
    let activeAccount: 'verified' | 'unverified' = 'verified';

    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: {
            user:
              activeAccount === 'verified'
                ? {
                    id: 'u-verified',
                    username: 'verifiedplayer',
                    email: 'verified@example.com',
                    emailVerified: true,
                  }
                : {
                    id: 'u-unverified',
                    username: 'unverifiedplayer',
                    email: 'unverified@example.com',
                    emailVerified: false,
                  },
          },
        })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({
          status: 'success',
          data:
            activeAccount === 'verified'
              ? {
                  verified: true,
                  email: 'verified@example.com',
                  verifiedAt: '2026-12-05T10:00:00.000Z',
                }
              : {
                  verified: false,
                  email: 'unverified@example.com',
                  verifiedAt: null,
                },
        })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        activeAccount = 'unverified';
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
            csrfToken: 'csrf-unverified-2',
          },
        });
      })
    );

    renderAuthFlow(['/login']);
    // Wait until verified User A's profile & verificationStatus are cached in AuthProvider.
    await waitFor(() => {
      expect(queryClient.getQueryData(['verificationStatus'])).toMatchObject({ verified: true });
    });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email address/i), 'unverified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    expect(await screen.findByTestId('verify-email-login-gate')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend verification email/i })).toBeInTheDocument();
    expect(screen.queryByText(/already verified/i)).not.toBeInTheDocument();
  });

  it('clears stale unverified profile when switching to a verified account in the same tab', async () => {
    let activeAccount: 'unverified' | 'verified' = 'unverified';

    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: {
            user:
              activeAccount === 'unverified'
                ? {
                    id: 'u-unverified',
                    username: 'unverifiedplayer',
                    email: 'unverified@example.com',
                    emailVerified: false,
                  }
                : {
                    id: 'u-verified',
                    username: 'verifiedplayer',
                    email: 'verified@example.com',
                    emailVerified: true,
                  },
          },
        })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({
          status: 'success',
          data:
            activeAccount === 'unverified'
              ? {
                  verified: false,
                  email: 'unverified@example.com',
                  verifiedAt: null,
                }
              : {
                  verified: true,
                  email: 'verified@example.com',
                  verifiedAt: '2026-12-05T10:00:00.000Z',
                },
        })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        activeAccount = 'verified';
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-verified',
              username: 'verifiedplayer',
              email: 'verified@example.com',
              emailVerified: true,
            },
            csrfToken: 'csrf-verified-2',
          },
        });
      })
    );

    renderAuthFlow([{ pathname: '/login', state: { from: '/stable' } }]);
    // Wait until unverified User A's profile is cached in AuthProvider.
    await waitFor(() => {
      expect(queryClient.getQueryData(['profile'])).toMatchObject({
        user: { emailVerified: false },
      });
    });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email address/i), 'verified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    expect(await screen.findByTestId('stable-gameplay')).toBeInTheDocument();
    expect(screen.queryByTestId('verify-email-login-gate')).not.toBeInTheDocument();
  });

  it('shows the fromLogin gate notice instead of signed-out fallback while post-login profile is loading', async () => {
    let signedIn = false;
    let resolveProfile: (() => void) | null = null;
    const postLoginProfileGate = new Promise<void>((resolve) => {
      resolveProfile = resolve;
    });

    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        if (!signedIn) {
          return HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 });
        }
        await postLoginProfileGate;
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
          },
        });
      }),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        signedIn
          ? HttpResponse.json({
              status: 'success',
              data: { verified: false, email: 'unverified@example.com', verifiedAt: null },
            })
          : HttpResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () => {
        signedIn = true;
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
            csrfToken: 'csrf-pending-profile',
          },
        });
      })
    );

    renderAuthFlow(['/login']);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email address/i), 'unverified@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'GateTestPass123!');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    // Even while GET /api/v1/auth/profile is still in flight, VerifyEmailPage
    // must keep the fromLogin gate notice visible and NEVER flash the
    // signed-out "Go to Login" fallback.
    expect(await screen.findByTestId('verify-email-login-gate')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /go to login/i })).not.toBeInTheDocument();

    resolveProfile?.();
    expect(
      await screen.findByRole('button', { name: /resend verification email/i })
    ).toBeInTheDocument();
  });

  it('does not loop verify-email requests when an unverified user visits with an already-used token', async () => {
    let verifyCalls = 0;

    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
          },
        })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({
          status: 'success',
          data: { verified: false, email: 'unverified@example.com', verifiedAt: null },
        })
      ),
      http.get(`${base}/api/v1/auth/verify-email`, () => {
        verifyCalls += 1;
        return HttpResponse.json(
          { status: 'error', message: 'Verification token has already been used' },
          { status: 400 }
        );
      })
    );

    renderAuthFlow(['/verify-email?token=already-used-token']);

    expect(await screen.findByRole('heading', { name: /already verified/i })).toBeInTheDocument();
    // Give any rogue effect re-trigger a chance to fire; must stay at 1.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(verifyCalls).toBe(1);
  });

  it('shows verify-email-loading instead of signed-out fallback during a cold load with pending profile', async () => {
    let resolveProfile: (() => void) | null = null;
    const coldProfileGate = new Promise<void>((resolve) => {
      resolveProfile = resolve;
    });

    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        await coldProfileGate;
        return HttpResponse.json({
          status: 'success',
          data: {
            user: {
              id: 'u-unverified',
              username: 'unverifiedplayer',
              email: 'unverified@example.com',
              emailVerified: false,
            },
          },
        });
      }),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({
          status: 'success',
          data: { verified: false, email: 'unverified@example.com', verifiedAt: null },
        })
      )
    );

    renderAuthFlow(['/verify-email']);

    expect(await screen.findByTestId('verify-email-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /go to login/i })).not.toBeInTheDocument();

    resolveProfile?.();
    expect(
      await screen.findByRole('button', { name: /resend verification email/i })
    ).toBeInTheDocument();
  });
});
