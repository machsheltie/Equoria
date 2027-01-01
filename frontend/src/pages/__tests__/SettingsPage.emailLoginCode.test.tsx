import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import SettingsPage from '../SettingsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = {
  id: 'player-7',
  username: 'MoonRider',
  email: 'moonrider@equoria.local',
  firstName: 'Moon',
  lastName: 'Rider',
  role: 'user' as const,
  money: 5000,
  level: 1,
  xp: 0,
  welcomeSeen: true,
  completedOnboarding: true,
  onboardingStep: 10,
  emailVerified: true,
  emailLoginCodeEnabled: false,
  preferences: { reducedMotion: false, highContrast: false },
};

describe('SettingsPage email sign-in codes', () => {
  let queryClient: QueryClient;
  let enabled: boolean;

  beforeEach(() => {
    enabled = false;
    authSessionState.clear();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['profile'], {
      user: { ...player, emailLoginCodeEnabled: enabled },
    });
    queryClient.setQueryData(['verificationStatus'], {
      verified: true,
      email: player.email,
      verifiedAt: null,
    });
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          success: true,
          data: { user: { ...player, emailLoginCodeEnabled: enabled } },
        })
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        HttpResponse.json({
          success: true,
          data: { verified: true, email: player.email, verifiedAt: null },
        })
      ),
      http.get(`${base}/api/v1/auth/email-change/status`, () =>
        HttpResponse.json({
          success: true,
          data: { email: player.email, emailVerified: true, pending: null },
        })
      ),
      http.get(`${base}/api/v1/auth/csrf-token`, () =>
        HttpResponse.json({ csrfToken: 'csrf-email-login-code' })
      )
    );
  });

  afterEach(() => {
    queryClient.clear();
    authSessionState.clear();
  });

  const renderSettings = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/settings']}>
            <SettingsPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

  it.each([false, true])(
    'represents the current %s setting on an accessible switch',
    async (current) => {
      enabled = current;
      queryClient.setQueryData(['profile'], {
        user: { ...player, emailLoginCodeEnabled: current },
      });
      renderSettings();

      const emailCodesSwitch = await screen.findByRole('switch', {
        name: /email sign-in codes/i,
      });
      expect(emailCodesSwitch).toHaveAttribute('aria-checked', String(current));
    }
  );

  it('says a code is asked for at every sign-in', async () => {
    renderSettings();

    expect(await screen.findByTestId('settings-email-login-code')).toHaveTextContent(
      /every time you sign in/i
    );
  });

  it.each(['moderator', 'admin', 'owner'])(
    'does not offer the setting to a %s, whose sign-in it cannot change',
    async (role) => {
      const staff = { ...player, role };
      queryClient.setQueryData(['profile'], { user: staff });
      server.use(
        http.get(`${base}/api/v1/auth/profile`, () =>
          HttpResponse.json({ success: true, data: { user: staff } })
        )
      );
      renderSettings();

      expect(await screen.findByTestId('settings-show-password-form')).toBeInTheDocument();
      expect(screen.queryByTestId('settings-email-login-code')).not.toBeInTheDocument();
    }
  );

  it('sends the selected boolean with the CSRF header', async () => {
    const user = userEvent.setup();
    let requestBody: unknown;
    let csrfHeader: string | null = null;
    server.use(
      http.patch(`${base}/api/v1/auth/security/email-login-code`, async ({ request }) => {
        requestBody = await request.json();
        csrfHeader = request.headers.get('X-CSRF-Token');
        enabled = true;
        return HttpResponse.json({
          success: true,
          data: { emailLoginCodeEnabled: true },
        });
      })
    );
    renderSettings();

    await user.click(await screen.findByRole('switch', { name: /email sign-in codes/i }));

    await waitFor(() => expect(requestBody).toEqual({ enabled: true }));
    expect(csrfHeader).toBe('csrf-email-login-code');
  });

  it('disables the switch and shows visible saving feedback while the mutation is pending', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${base}/api/v1/auth/security/email-login-code`, async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: { emailLoginCodeEnabled: true } });
      })
    );
    renderSettings();

    const emailCodesSwitch = await screen.findByRole('switch', { name: /email sign-in codes/i });
    await user.click(emailCodesSwitch);

    await waitFor(() => expect(emailCodesSwitch).toBeDisabled());
    expect(screen.getByText(/saving email sign-in codes/i)).toBeInTheDocument();
  });

  it('updates the visible setting and shows contextual success feedback after saving', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${base}/api/v1/auth/security/email-login-code`, () => {
        enabled = true;
        return HttpResponse.json({
          success: true,
          data: { emailLoginCodeEnabled: true },
        });
      })
    );
    renderSettings();

    const emailCodesSwitch = await screen.findByRole('switch', { name: /email sign-in codes/i });
    await user.click(emailCodesSwitch);

    await waitFor(() => expect(emailCodesSwitch).toHaveAttribute('aria-checked', 'true'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/email sign-in codes are now enabled/i)
    );
  });

  it('shows authored refusal feedback, preserves the setting, and omits backend wording', async () => {
    const user = userEvent.setup();
    const backendMessage = 'Email must be verified before enabling email login codes';
    server.use(
      http.patch(`${base}/api/v1/auth/security/email-login-code`, () =>
        HttpResponse.json(
          { success: false, message: backendMessage, data: { code: 'emailNotVerified' } },
          { status: 409 }
        )
      )
    );
    renderSettings();

    const emailCodesSwitch = await screen.findByRole('switch', { name: /email sign-in codes/i });
    await user.click(emailCodesSwitch);

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent(/verify your email before enabling sign-in codes/i);
    expect(error).not.toHaveTextContent(backendMessage);
    expect(emailCodesSwitch).toHaveAttribute('aria-checked', 'false');
  });
});
