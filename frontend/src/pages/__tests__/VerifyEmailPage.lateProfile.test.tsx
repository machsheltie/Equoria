/**
 * Equoria-8czo4: the emailed link asks for the profile and confirms the email at the same
 * time. A profile answer from before the confirmation must not send the player back to
 * the verify-email screen when she enters the game.
 *
 * Real VerifyEmailPage, AuthProvider, router and guard; only the network is stubbed (MSW).
 */

import { useEffect } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { server } from '@/test/msw/server';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'u7', username: 'NewRider', email: 'newrider@equoria.local' };

let queryClient: QueryClient;
let visited: string[];
let releaseFirstRead = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  visited = [];
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

afterEach(() => {
  releaseFirstRead();
  queryClient.clear();
  localStorage.clear();
  sessionStorage.clear();
});

function AddressLog() {
  const { pathname } = useLocation();
  useEffect(() => {
    visited.push(pathname);
  }, [pathname]);
  return null;
}

it('enters the game although the first profile answer is from before the confirmation', async () => {
  let verified = false;
  /** Whether the email was confirmed on the server when each profile read was asked. */
  const reads: boolean[] = [];
  const released = new Promise<void>((resolve) => (releaseFirstRead = resolve));
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      const verifiedWhenAsked = verified;
      reads.push(verifiedWhenAsked);
      if (reads.length === 1) await released;
      return HttpResponse.json({
        status: 'success',
        data: { user: { ...player, emailVerified: verifiedWhenAsked } },
      });
    }),
    http.get(`${base}/api/v1/auth/verify-email`, async () => {
      await waitFor(() => expect(reads).toHaveLength(1));
      verified = true;
      return HttpResponse.json({ success: true, data: { verified: true, user: player } });
    }),
    http.get(`${base}/api/v1/auth/verification-status`, () =>
      HttpResponse.json({ success: true, data: { verified, email: player.email } })
    )
  );
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/verify-email?token=abc']}>
          <AddressLog />
          <EmailVerificationGuard>
            <Routes>
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/" element={<div>Stable page</div>} />
            </Routes>
          </EmailVerificationGuard>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );

  await userEvent.click(
    await screen.findByRole('button', { name: /enter the realm|continue to home/i })
  );
  releaseFirstRead();

  await waitFor(() => expect(visited).toContain('/'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(visited).toEqual(['/verify-email', '/']);
  expect(screen.getByText('Stable page')).toBeInTheDocument();
  expect(reads[0]).toBe(false);
});
