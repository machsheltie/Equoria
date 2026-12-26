import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider, onlineManager, type QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { delay, http, HttpResponse } from 'msw';
import { AuthProvider } from '@/contexts/AuthContext';
import { createAppQueryClient } from '@/lib/queryClient';
import VerifyEmailPage from '@/pages/VerifyEmailPage';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const auth = `${base}/api/v1/auth`;
const player = { id: 'rider-1', username: 'Mara', email: 'mara@example.com', role: 'user' };

describe('verification while the sign-in cannot be read (Equoria-9rwq7)', () => {
  let client: QueryClient;
  let profileStatus: number;
  let profileCalls: number;

  beforeEach(() => {
    client = createAppQueryClient();
    profileStatus = 503;
    profileCalls = 0;
    server.use(
      http.get(`${auth}/profile`, async () => {
        profileCalls += 1;
        const status = profileStatus;
        await delay(30);
        return status === 200
          ? HttpResponse.json({ data: { user: player } })
          : HttpResponse.json({ status: 'error' }, { status });
      }),
      http.get(`${auth}/verification-status`, () =>
        HttpResponse.json({ data: { verified: false, email: player.email } })
      ),
      http.post(`${auth}/refresh-token`, () =>
        HttpResponse.json({ status: 'error' }, { status: 401 })
      )
    );
  });

  afterEach(() => {
    cleanup();
    client.clear();
    vi.restoreAllMocks();
    onlineManager.setOnline(true);
  });

  function openVerification(address = '/verify-email') {
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={[address]}>
            <VerifyEmailPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it('keeps the card during an online retry and recovers to the resend page', async () => {
    openVerification();
    const button = await screen.findByRole('button', { name: 'Try Again' });
    expect(screen.queryByRole('button', { name: 'Go to Login' })).not.toBeInTheDocument();
    const card = screen.getByRole('alert');

    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Trying Again...' })).toBe(button);
    expect(screen.getByRole('alert')).toBe(card);
    expect(await screen.findByRole('button', { name: 'Try Again' })).toBe(button);

    profileStatus = 200;
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Resend Verification Email' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('answers each offline press without a profile request and opens the page on reconnect', async () => {
    openVerification();
    const button = await screen.findByRole('button', { name: 'Try Again' });
    const callsBefore = profileCalls;
    act(() => onlineManager.setOnline(false));

    expect(screen.getByRole('heading', { name: "You're Offline" })).toBeVisible();
    expect(
      screen.getByText(
        'This device has lost its connection. Your page will open by itself when it comes back.'
      )
    ).toBeVisible();
    button.focus();
    for (let press = 0; press < 2; press += 1) {
      fireEvent.click(button);
      expect(screen.getByRole('button', { name: 'Trying Again...' })).toBe(button);
      expect(
        await screen.findByText(
          'Still offline. Check your Wi-Fi or mobile data. Your page will open by itself when the connection comes back.',
          {},
          { timeout: 2000 }
        )
      ).toBeVisible();
      expect(screen.getByRole('button', { name: 'Try Again' })).toBe(button);
      expect(button).toHaveFocus();
    }
    expect(profileCalls).toBe(callsBefore);

    profileStatus = 200;
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByRole('button', { name: 'Resend Verification Email' })).toBeVisible();
    expect(profileCalls).toBe(callsBefore + 1);
  });

  it('can confirm an emailed link while the profile still returns 503', async () => {
    server.use(
      http.get(`${auth}/verify-email`, async () => {
        await delay(80);
        return HttpResponse.json({ data: { verified: true, user: player } });
      })
    );
    openVerification('/verify-email?token=letter-key');
    expect(await screen.findByRole('heading', { name: 'Email Verified!' })).toBeVisible();
  });

  it('answers an offline press and retries when the connection was lost before startup', async () => {
    const browserOnline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    openVerification();

    expect(await screen.findByRole('heading', { name: "You're Offline" })).toBeVisible();
    const callsBefore = profileCalls;
    const retry = screen.getByRole('button', { name: 'Try Again', exact: true });
    fireEvent.click(retry);
    expect(screen.getByRole('button', { name: 'Trying Again...' })).toBe(retry);
    expect(
      await screen.findByText(
        /^Still offline\. Check your Wi-Fi or mobile data\./,
        {},
        {
          timeout: 2000,
        }
      )
    ).toBeVisible();
    expect(profileCalls).toBe(callsBefore);

    profileStatus = 200;
    browserOnline.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event('online')));
    expect(await screen.findByRole('button', { name: 'Resend Verification Email' })).toBeVisible();
    expect(profileCalls).toBe(callsBefore + 1);
  });

  it('offers login after the server refuses the sign-in', async () => {
    profileStatus = 401;
    openVerification();
    expect(await screen.findByRole('button', { name: 'Go to Login' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
  });
});
