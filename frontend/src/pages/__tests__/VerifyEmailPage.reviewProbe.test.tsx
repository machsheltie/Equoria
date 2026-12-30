/** Throwaway checks of the gjkrh review, round 3. Not for landing. */

import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { server } from '@/test/msw/server';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import OnboardingGuard from '@/components/auth/OnboardingGuard';
import { WelcomeDialog } from '@/components/onboarding/WelcomeDialog';
import { endSession } from '@/lib/sessionEnd';
import { noteSignedIn } from '@/lib/keptPage';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const link = '/verify-email?token=beas-letter';
const player = (id: string, change = {}) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
  completedOnboarding: true,
  onboardingStep: 10,
  welcomeSeen: true,
  ...change,
});

let queryClient: QueryClient;
let sends: number;
let reads: number;

const aMoment = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  sends = 0;
  reads = 0;
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  server.use(
    http.get(`${base}/api/v1/auth/verify-email`, async () => {
      sends += 1;
      const first = sends === 1;
      await delay(60);
      return first
        ? HttpResponse.json({ success: true, data: { verified: true, user: player('bea') } })
        : HttpResponse.json(
            { success: false, message: 'Verification token has already been used' },
            { status: 400 }
          );
    })
  );
});

afterEach(() => {
  queryClient.clear();
  localStorage.clear();
  sessionStorage.clear();
});

const inApp = (address: string, page: ReactNode) => (
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[address]}>
          <EmailVerificationGuard>
            <OnboardingGuard>{page}</OnboardingGuard>
          </EmailVerificationGuard>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>
);
const pages = (
  <Routes>
    <Route path="/verify-email" element={<VerifyEmailPage />} />
    <Route path="/onboarding" element={<div>The wizard</div>} />
    <Route path="/" element={<div>Stable page</div>} />
  </Routes>
);

describe('a link while a confirmed player is signed in', () => {
  it.each([0, 20, 150, 400])('her profile answers after %i ms', async (wait) => {
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        reads += 1;
        await delay(wait);
        return HttpResponse.json({ data: { user: player('ada') } });
      })
    );
    render(inApp(link, pages));
    expect(await screen.findByText('bea@example.com')).toBeInTheDocument();
    await act(() => aMoment(900));
    expect(screen.getByRole('heading', { name: 'Email Verified!' })).toBeInTheDocument();
    expect(sends).toBe(1);
    expect(reads).toBeLessThanOrEqual(2);
    await userEvent.click(screen.getByRole('button', { name: 'Enter the Realm' }));
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    expect(reads).toBeLessThanOrEqual(2);
  });
});

it('a link opened signed out is sent once and answered', async () => {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      reads += 1;
      return HttpResponse.json({ success: false, message: 'No token' }, { status: 401 });
    })
  );
  render(inApp(link, pages));
  expect(await screen.findByText('bea@example.com')).toBeInTheDocument();
  await act(() => aMoment(500));
  expect(screen.getByRole('heading', { name: 'Email Verified!' })).toBeInTheDocument();
  expect(sends).toBe(1);
  expect(reads).toBeLessThanOrEqual(4);
});

it('a late welcome answer never reaches the next player', async () => {
  let now = player('ada', { completedOnboarding: false, onboardingStep: 3, welcomeSeen: false });
  let release = () => {};
  let asked = false;
  const held = new Promise<void>((resolve) => (release = resolve));
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => HttpResponse.json({ data: { user: now } })),
    http.post(`${base}/api/v1/auth/welcome-seen`, async () => {
      asked = true;
      await held;
      return HttpResponse.json({
        success: true,
        data: { welcomeSeen: true, completedOnboarding: true, onboardingStep: 3 },
      });
    })
  );
  render(inApp('/', <WelcomeDialog />));
  await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(asked).toBe(true));

  now = player('bea', { completedOnboarding: false, onboardingStep: 1, welcomeSeen: false });
  await act(async () => {
    endSession(queryClient, 'signed-out-elsewhere');
    noteSignedIn('bea');
    queryClient.setQueryData(['profile'], { user: now });
    await aMoment(300);
  });
  await act(async () => {
    release();
    await aMoment(300);
  });
  expect(queryClient.getQueryData(['profile'])).toEqual({ user: now });
});
