/**
 * No web address is printed on any sign-up step (Equoria-uoxnv).
 * Players never see code names (owner ruling 2026-10-23).
 * Real page, real auth and query cache; only the network is faked with MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { emptyOwnAvatar, readyCatalog } from '@/components/avatar/__tests__/avatarFixture';
import OnboardingPage from '../OnboardingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** A word that starts with "/", as an address does; "and/or" is not one. */
const webAddress = /(^|\s)\/[a-z-]*(\s|$)/;

const newPlayer = {
  id: 7,
  username: 'NewRider',
  email: 'newrider@equoria.local',
  role: 'user',
  money: 5000,
  level: 1,
  xp: 0,
  completedOnboarding: false,
  onboardingStep: 0,
};

/** Every piece of text on the page, apart, so neighbors cannot run together. */
function pageWords(): string {
  return Array.from(document.body.querySelectorAll('*'))
    .flatMap((element) => Array.from(element.childNodes))
    .filter((node) => node.nodeName === '#text')
    .map((node) => node.textContent)
    .join(' ');
}

function renderStep(step: string) {
  sessionStorage.setItem('equoria-onboarding-step', step);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(['profile'], { user: newPlayer });
  queryClient.setQueryData(['verificationStatus'], {
    verified: true,
    email: newPlayer.email,
    verifiedAt: null,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/onboarding']}>
          <OnboardingPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('sign-up steps show no web addresses', () => {
  beforeEach(() => {
    sessionStorage.clear();
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, () =>
        HttpResponse.json({ success: true, message: 'ok', data: readyCatalog })
      ),
      http.get(`${base}/api/v1/avatar`, () =>
        HttpResponse.json({ success: true, message: 'ok', data: emptyOwnAvatar })
      ),
      http.get(`${base}/api/v1/breeds`, () =>
        HttpResponse.json({ success: true, data: [], count: 0 })
      )
    );
  });

  it.each([
    ['welcome', 'Welcome to Equoria'],
    ['avatar', 'Who Rides Into Equoria'],
    ['horse', 'Choose Your Horse'],
    ['ready', "You're Ready!"],
  ])('%s step', async (step, heading) => {
    renderStep(step);
    expect(
      await screen.findByRole('heading', { level: 1, name: new RegExp(heading) })
    ).toBeInTheDocument();
    expect(pageWords()).not.toMatch(webAddress);
  });

  it('names the three next steps in words', async () => {
    renderStep('ready');
    expect(await screen.findByText('View your horse in the stable')).toBeInTheDocument();
    expect(screen.getByText('Equip saddle & bridle')).toBeInTheDocument();
    expect(screen.getByText('Enter your first show')).toBeInTheDocument();
  });
});
