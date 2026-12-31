/**
 * The tour's ring follows its target when a box inside the page is scrolled, not the window
 * (Equoria-dcpyc.12: the Training Grounds scrolls inside each side). A scroll inside a box
 * does not reach the window as it rises, so it has to be heard on the way down.
 *
 * Real AuthProvider, React Query and OnboardingSpotlight. jsdom lays nothing out, so where
 * the target stands is said here.
 */

import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import OnboardingSpotlight from '@/components/onboarding/OnboardingSpotlight';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const player = {
  id: 7,
  username: 'TourRider',
  email: 'tourrider@equoria.local',
  role: 'user',
  money: 5000,
  welcomeSeen: true,
  completedOnboarding: false,
  onboardingStep: 8,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the tour’s ring', () => {
  it('follows its target when a box inside the page is scrolled', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['profile'], { user: player });
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player } })
      )
    );
    let top = 400;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top, left: 40, width: 100, height: 40, bottom: top + 40 }) as DOMRect
    );
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/training']}>
            <OnboardingSpotlight />
            <div data-testid="box">
              <button type="button" data-onboarding-target="training-start-button">
                Train
              </button>
            </div>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
    await screen.findByRole('dialog', { name: 'Onboarding step 8 of 10' });
    const ring = () => document.querySelector<HTMLElement>('[style*="onboarding-ring-pulse"]');
    expect(ring()!.style.top).toBe('394px');

    top = 200;
    fireEvent.scroll(screen.getByTestId('box'));
    await waitFor(() => expect(ring()!.style.top).toBe('194px'));
  });
});
