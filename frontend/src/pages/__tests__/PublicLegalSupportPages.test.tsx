/**
 * Public Legal, Terms of Service, Privacy Policy & Support route tests (Equoria-gg8nb / BF-10)
 *
 * Uses the real AuthProvider, EmailVerificationGuard, OnboardingGuard, React Router,
 * DashboardLayout, and page components; only the HTTP boundary is stubbed with MSW.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import OnboardingGuard from '@/components/auth/OnboardingGuard';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { ContextualBottomActions } from '@/components/layout/ContextualBottomActions';
import { GameTooltipProvider } from '@/components/ui/game';
import { server } from '@/test/msw/server';
import { betaScope } from '@/config/betaRouteScope';
import LegalPage from '../LegalPage';
import TermsOfServicePage from '../TermsOfServicePage';
import PrivacyPolicyPage from '../PrivacyPolicyPage';
import SupportPage from '../SupportPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function stubLoggedOut() {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    )
  );
}

function stubLoggedIn(overrides: Record<string, unknown> = {}) {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        data: {
          user: {
            id: 'player-1',
            username: 'SilverBit',
            email: 'silver@example.com',
            emailVerified: true,
            completedOnboarding: true,
            onboardingStep: 10,
            money: 1500,
            ...overrides,
          },
        },
      })
    ),
    http.get(`${base}/api/v1/messages/unread-count`, () =>
      HttpResponse.json({ success: true, data: { count: 0 } })
    ),
    http.get(`${base}/api/v1/notifications`, () =>
      HttpResponse.json({ success: true, data: { notifications: [], unreadCount: 0 } })
    )
  );
}

describe('Public Legal, Terms, Privacy & Support routes (Equoria-gg8nb)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  function renderPublicRoutes(initialPath: string) {
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <EmailVerificationGuard>
              <OnboardingGuard>
                <Routes>
                  <Route path="/legal" element={<LegalPage />} />
                  <Route path="/terms" element={<TermsOfServicePage />} />
                  <Route path="/privacy" element={<PrivacyPolicyPage />} />
                  <Route path="/support" element={<SupportPage />} />
                  <Route path="/login" element={<div data-testid="login-page">Login</div>} />
                  <Route
                    path="/verify-email"
                    element={<div data-testid="verify-page">Verify</div>}
                  />
                  <Route
                    path="/onboarding"
                    element={<div data-testid="onboarding-page">Onboarding</div>}
                  />
                </Routes>
              </OnboardingGuard>
            </EmailVerificationGuard>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it.each([
    ['/legal', 'legal-page', 'Legal Notice', 'Legal'],
    ['/terms', 'terms-page', 'Terms of Service', 'Terms of Service'],
    ['/privacy', 'privacy-page', 'Privacy Policy', 'Privacy Policy'],
    ['/support', 'support-page', 'Support', 'Support'],
  ] as const)(
    'renders %s cleanly without auth blocking and marks %s active',
    async (path, testId, heading, navLabel) => {
      stubLoggedOut();
      renderPublicRoutes(path);

      expect(await screen.findByTestId(testId)).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
      expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();

      const subnav = screen.getByRole('navigation', { name: 'Platform policies and support' });
      const activeLink = within(subnav).getByRole('link', { name: navLabel });
      expect(activeLink).toHaveAttribute('aria-current', 'page');

      // Signed-out visitors see Sign In and Join Equoria actions.
      expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login');
      expect(screen.getByRole('link', { name: 'Join Equoria' })).toHaveAttribute(
        'href',
        '/register'
      );
    }
  );

  it('keeps the word auction out of the Terms of Service text (Equoria-wopzo)', async () => {
    stubLoggedOut();
    renderPublicRoutes('/terms');

    const termsPage = await screen.findByTestId('terms-page');
    expect(termsPage.textContent ?? '').not.toMatch(/auction/i);
  });

  it('names the politics and religion ban in the conduct rules (Equoria-qpt5q, Q-DESK-909)', async () => {
    renderPublicRoutes('/terms');

    const termsPage = await screen.findByTestId('terms-page');
    expect(termsPage).toHaveTextContent(
      'Politics and religion are not allowed anywhere in Equoria.'
    );
  });

  it('allows SPA navigation across Legal, Terms, Privacy, and Support while logged out', async () => {
    stubLoggedOut();
    const user = userEvent.setup();
    renderPublicRoutes('/legal');

    expect(await screen.findByTestId('legal-page')).toBeInTheDocument();

    const getSubnav = () =>
      screen.getByRole('navigation', { name: 'Platform policies and support' });

    await user.click(within(getSubnav()).getByRole('link', { name: 'Terms of Service' }));
    expect(await screen.findByTestId('terms-page')).toBeInTheDocument();

    await user.click(within(getSubnav()).getByRole('link', { name: 'Privacy Policy' }));
    expect(await screen.findByTestId('privacy-page')).toBeInTheDocument();

    await user.click(within(getSubnav()).getByRole('link', { name: 'Support' }));
    expect(await screen.findByTestId('support-page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Need Help?' })).toHaveAttribute('href', '/help');
    expect(screen.getByRole('link', { name: 'Forgot Password' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    expect(screen.getByRole('link', { name: 'Verify Email' })).toHaveAttribute(
      'href',
      '/verify-email'
    );
  });

  it('names friends and friend requests among the records kept (Equoria-korit.2)', async () => {
    stubLoggedOut();
    renderPublicRoutes('/privacy');

    expect(await screen.findByTestId('privacy-page')).toHaveTextContent(
      'club memberships, friends and friend requests, forum posts'
    );
  });

  it('shows Back to Stable header link for an authenticated player visiting /privacy', async () => {
    stubLoggedIn();
    renderPublicRoutes('/privacy');

    expect(await screen.findByTestId('privacy-page')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Back to Stable' })).toHaveAttribute(
      'href',
      '/'
    );
  });

  it('normalizes trailing slashes for active nav highlight and shows state-aware CTA for unverified/step-0 users', async () => {
    stubLoggedIn({ emailVerified: false, completedOnboarding: false, onboardingStep: 0 });
    renderPublicRoutes('/privacy/');

    expect(await screen.findByTestId('privacy-page')).toBeInTheDocument();
    const subnav = screen.getByRole('navigation', { name: 'Platform policies and support' });
    expect(within(subnav).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(await screen.findByRole('link', { name: 'Verify Email' })).toHaveAttribute(
      'href',
      '/verify-email'
    );
  });

  it('shows Continue Setup CTA for a verified step-0 player on /terms', async () => {
    stubLoggedIn({ emailVerified: true, completedOnboarding: false, onboardingStep: 0 });
    renderPublicRoutes('/terms');

    expect(await screen.findByTestId('terms-page')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Continue Setup' })).toHaveAttribute(
      'href',
      '/onboarding'
    );
  });

  it('links Legal, Terms of Service, Privacy Policy, and Support from the authenticated DashboardLayout footer and clears ContextualBottomActions', async () => {
    stubLoggedIn();
    const HorseWithActions = () => (
      <div>
        <div>Horse Body</div>
        <ContextualBottomActions>
          <button type="button">Feed Horse</button>
        </ContextualBottomActions>
      </div>
    );

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <GameTooltipProvider>
            <MemoryRouter initialEntries={['/horses/42']}>
              <Routes>
                <Route element={<DashboardLayout />}>
                  <Route path="/horses/:id" element={<HorseWithActions />} />
                </Route>
              </Routes>
            </MemoryRouter>
          </GameTooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    );

    const footer = await screen.findByRole('contentinfo', { name: 'Game footer' });
    expect(footer.className).toContain('pb-[var(--content-bottom-reserve)]');
    expect(within(footer).getByRole('link', { name: 'Legal' })).toHaveAttribute('href', '/legal');
    expect(within(footer).getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms'
    );
    expect(within(footer).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(within(footer).getByRole('link', { name: 'Support' })).toHaveAttribute(
      'href',
      '/support'
    );
  });

  it('explicitly registers all four platform routes as beta-live in betaScope', () => {
    expect(betaScope['/legal']).toBe('beta-live');
    expect(betaScope['/terms']).toBe('beta-live');
    expect(betaScope['/privacy']).toBe('beta-live');
    expect(betaScope['/support']).toBe('beta-live');
  });
});
