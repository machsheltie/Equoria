/**
 * Equoria-are38: a refused verification link, or a refused request for another
 * verification email, answers in Equoria's own words. The server's text never
 * reaches the player.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const serverText = 'serverInternalMarker prisma.emailVerificationToken';
const cannotReach = "Can't reach the stable. Check your connection and try again.";

const refuse = (status: number) => () =>
  status === 0
    ? HttpResponse.error()
    : HttpResponse.json({ success: false, status: 'error', message: serverText }, { status });

function signIn() {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        status: 'success',
        data: {
          user: {
            id: 'u-1',
            username: 'moonrider',
            email: 'moonrider@example.com',
            emailVerified: false,
          },
        },
      })
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      HttpResponse.json({
        status: 'success',
        data: { verified: false, email: 'moonrider@example.com', verifiedAt: null },
      })
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, () =>
      HttpResponse.json({ status: 'success', data: {} })
    )
  );
}

describe('VerifyEmailPage refusals (Equoria-are38)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
    signIn();
  });

  afterEach(() => {
    queryClient.clear();
  });

  const renderAt = (address: string) =>
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[address]}>
            <VerifyEmailPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

  it.each([
    [400, 'This link is no good or has run out. A verification link lasts 24 hours.'],
    [429, 'Too many tries. Wait a few minutes, then open the link again.'],
    [500, 'Something went wrong on our end. Try the link again in a moment.'],
    [503, 'Something went wrong on our end. Try the link again in a moment.'],
    [0, cannotReach],
  ])('a link refused with %i is explained in authored words', async (status, words) => {
    server.use(http.get(`${base}/api/v1/auth/verify-email`, refuse(status)));
    renderAt('/verify-email?token=letter-key');

    expect(await screen.findByText('Verification Failed')).toBeInTheDocument();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('serverInternalMarker');
  });

  const resendRefusals: Array<[number, string]> = [
    [429, 'Please wait a few minutes before asking for another email.'],
    [400, 'Several emails are already waiting for you. Use the newest one, or try again tomorrow.'],
    [401, 'Your session expired. Log in again.'],
    [500, "We couldn't send the email. Try again in a moment."],
    [404, "We couldn't send the email. Try again in a moment."],
    [0, cannotReach],
  ];

  describe.each([
    ['on the waiting screen', '/verify-email'],
    ['under a failed link', '/verify-email?token=letter-key'],
  ])('asking for another email %s', (_place, address) => {
    it.each(resendRefusals)(
      'a refusal of %i is explained in authored words',
      async (status, words) => {
        server.use(
          http.get(`${base}/api/v1/auth/verify-email`, refuse(400)),
          http.post(`${base}/api/v1/auth/resend-verification`, refuse(status))
        );
        renderAt(address);

        await userEvent.click(
          await screen.findByRole('button', { name: 'Resend Verification Email' })
        );

        expect(await screen.findByText(words)).toBeInTheDocument();
        expect(document.body).not.toHaveTextContent('serverInternalMarker');
      }
    );
  });
});
