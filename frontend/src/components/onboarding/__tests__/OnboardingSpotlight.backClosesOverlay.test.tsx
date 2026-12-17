/**
 * OnboardingSpotlight — Back takes the Escape path (skip the tour) and the page
 * stays put (Equoria-j37s6, owner ruling Q-DESK-843 A). Same arrangement as
 * OnboardingSpotlight.finalCard.test.tsx: real providers, MSW transport only.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import OnboardingSpotlight from '@/components/onboarding/OnboardingSpotlight';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const player = {
  id: 7,
  username: 'TourRider',
  email: 'tourrider@equoria.local',
  firstName: 'Tour',
  lastName: 'Rider',
  role: 'user',
  money: 5000,
  level: 1,
  xp: 0,
  welcomeSeen: true,
  completedOnboarding: false,
  onboardingStep: 3,
};

describe('OnboardingSpotlight — Back skips the tour first', () => {
  it('Back takes the Escape path once while the spotlight shows, and the page stays put', async () => {
    window.history.replaceState(null, '', '/farrier?x=1');
    let completeCalls = 0;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['profile'], { user: player });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: player.email,
      verifiedAt: null,
    });
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player } })
      ),
      http.post(`${base}/api/v1/auth/complete-onboarding`, () => {
        completeCalls += 1;
        return HttpResponse.json({ success: true, message: 'ok', data: { completed: true } });
      })
    );
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <button data-onboarding-target="farrier-book-button">Book</button>
            <OnboardingSpotlight />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry)
      ).toBe(true)
    );

    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });

    await waitFor(() => expect(completeCalls).toBe(1));
    expect(window.location.pathname + window.location.search).toBe('/farrier?x=1');
  });
});
