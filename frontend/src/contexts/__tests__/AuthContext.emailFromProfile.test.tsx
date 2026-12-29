/**
 * Equoria-gjkrh: the profile answer already says whether the player's email is
 * confirmed and what it is, so a page load asks for no verification status.
 */

import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import VerifyEmailPage from '@/pages/VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let queryClient: QueryClient;
let profile: { email: string; emailVerified: boolean };
let statusAsks: number;

beforeEach(() => {
  profile = { email: 'first@example.com', emailVerified: true };
  statusAsks = 0;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ data: { user: { id: 'u-1', username: 'moonrider', ...profile } } })
    ),
    http.get(`${base}/api/v1/auth/verification-status`, () => {
      statusAsks += 1;
      return HttpResponse.json({ data: { verified: true, email: 'first@example.com' } });
    })
  );
});

afterEach(() => queryClient.clear());

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 60));

function Confirmation() {
  const { user, isEmailVerified, refetchProfile } = useAuth();
  if (!user) return <p>reading</p>;
  return (
    <>
      <p>{isEmailVerified ? 'confirmed' : 'unconfirmed'}</p>
      <button type="button" onClick={() => void refetchProfile()}>
        read again
      </button>
    </>
  );
}

function renderWith(children: ReactNode) {
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/verify-email']}>{children}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('whether the email is confirmed comes with the profile (Equoria-gjkrh)', () => {
  it('asks for no verification status', async () => {
    renderWith(<Confirmation />);
    expect(await screen.findByText('confirmed')).toBeInTheDocument();
    await aMoment();
    expect(statusAsks).toBe(0);
  });

  it('shows a changed, unconfirmed email as unconfirmed as soon as the profile says so', async () => {
    renderWith(<Confirmation />);
    await screen.findByText('confirmed');

    profile = { email: 'second@example.com', emailVerified: false };
    await userEvent.click(screen.getByRole('button', { name: 'read again' }));

    await waitFor(() => expect(screen.getByText('unconfirmed')).toBeInTheDocument());
    expect(statusAsks).toBe(0);
  });

  it('names the confirmed address on the verification page without asking again', async () => {
    renderWith(<VerifyEmailPage />);
    expect(await screen.findByText('first@example.com')).toBeInTheDocument();
    await aMoment();
    expect(statusAsks).toBe(0);
  });
});
