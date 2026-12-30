/**
 * Equoria-gjkrh: the welcome note and the end of the tour are told what the server
 * recorded, so the page does not read the whole profile again to learn it.
 */

import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { useMarkWelcomeSeen } from '@/hooks/api/useOnboarding';
import OnboardingSpotlight from '../OnboardingSpotlight';
import { WelcomeDialog } from '../WelcomeDialog';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let queryClient: QueryClient;
let reads: number;

beforeEach(() => {
  reads = 0;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      reads += 1;
      return HttpResponse.json({
        data: {
          user: {
            id: 'u-1',
            username: 'Moonflower',
            email: 'rider@example.com',
            emailVerified: true,
            completedOnboarding: false,
            onboardingStep: 1,
            welcomeSeen: false,
          },
        },
      });
    }),
    http.post(`${base}/api/v1/auth/welcome-seen`, () =>
      HttpResponse.json({ success: true, data: { welcomeSeen: true } })
    ),
    http.post(`${base}/api/v1/auth/complete-onboarding`, () =>
      HttpResponse.json({ success: true, data: { completedOnboarding: true } })
    )
  );
});

afterEach(() => queryClient.clear());

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('what the answer already says (Equoria-gjkrh)', () => {
  it('reads the profile once through the welcome note and skipping the tour', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/stable']}>
            <OnboardingSpotlight />
            <WelcomeDialog />
            <Routes>
              <Route path="/stable" element={<div>Stable Home</div>} />
              <Route path="/news" element={<div>News Page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('News Page')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument()
    );
    await aMoment();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(reads).toBe(1);
  });

  it('shows no tour that was ended in another tab while the note was up', async () => {
    server.use(
      http.post(`${base}/api/v1/auth/welcome-seen`, () =>
        HttpResponse.json({
          success: true,
          data: { welcomeSeen: true, completedOnboarding: true, onboardingStep: 1 },
        })
      )
    );
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/stable']}>
            <OnboardingSpotlight />
            <WelcomeDialog />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await aMoment();

    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(reads).toBe(1);
  });

  it('reads again when a profile read from before the answer is still on its way', async () => {
    let seen = false;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    queryClient.setQueryData(['profile'], { user: { welcomeSeen: false } });
    const { result } = renderHook(
      () => ({
        profile: useQuery({
          queryKey: ['profile'],
          queryFn: async () => {
            const welcomeSeen = seen;
            await delay(150);
            return { user: { welcomeSeen } };
          },
        }),
        mark: useMarkWelcomeSeen(),
      }),
      { wrapper }
    );

    await act(async () => {
      void result.current.profile.refetch();
      seen = true;
      await result.current.mark.mutateAsync();
    });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 400)));

    expect(result.current.profile.data).toEqual({ user: { welcomeSeen: true } });
  });
});
