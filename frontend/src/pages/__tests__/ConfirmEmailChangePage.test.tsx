/**
 * /confirm-email-change — the new address answers (Finding 9, Equoria-6p398.11).
 *
 * The Finding 5 backend mails a confirmation link built from
 * `EMAIL_CHANGE_URL_BASE` (default `http://localhost:3000/confirm-email-change`),
 * and that route did not exist in the SPA. Every player who started the flow was
 * sent to a dead URL, so the staged change could never be completed through a
 * browser.
 *
 * Network runs through the REAL api-client at the fetch boundary via MSW. The
 * page, the hook and the transport are all real.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import ConfirmEmailChangePage from '../ConfirmEmailChangePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const confirmPath = `${base}/api/v1/auth/email-change/confirm`;

const newAddress = 'new-rider@example.com';

let confirmCalls = 0;
let confirmTokens: (string | null)[] = [];

beforeEach(() => {
  confirmCalls = 0;
  confirmTokens = [];
});

function stubConfirmAccepted(pause = 0) {
  server.use(
    http.get(confirmPath, async ({ request }) => {
      confirmCalls += 1;
      confirmTokens.push(new URL(request.url).searchParams.get('token'));
      if (pause) await delay(pause);
      return HttpResponse.json({
        success: true,
        message: 'Your email address has been changed and verified.',
        data: {
          email: newAddress,
          emailVerified: true,
          emailVerifiedAt: '2026-09-07T10:00:00.000Z',
        },
      });
    })
  );
}

function stubConfirmRejected(status: number, message: string) {
  server.use(
    http.get(confirmPath, ({ request }) => {
      confirmCalls += 1;
      confirmTokens.push(new URL(request.url).searchParams.get('token'));
      return HttpResponse.json({ success: false, message }, { status });
    })
  );
}

function renderPage(url: string, authenticated = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider
        value={authenticated ? { isAuthenticated: true } : { isAuthenticated: false, user: null }}
      >
        <MemoryRouter initialEntries={[url]}>
          <ConfirmEmailChangePage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('ConfirmEmailChangePage', () => {
  it('spends the link exactly once and names the address that now finds you', async () => {
    stubConfirmAccepted();
    renderPage('/confirm-email-change?token=ec1Abcdef');

    expect(await screen.findByText(newAddress)).toBeInTheDocument();
    // One-time token: a second consumption would answer 400 and tell the player
    // her own successful change had failed.
    await waitFor(() => expect(confirmCalls).toBe(1));
    expect(confirmTokens[0]).toBe('ec1Abcdef');
  });

  it('shows a distinct waiting state before the answer arrives', async () => {
    stubConfirmAccepted(50);
    renderPage('/confirm-email-change?token=ec1_slow');

    // Loading is not success and not empty — no address may be shown yet.
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(newAddress)).not.toBeInTheDocument();

    expect(await screen.findByText(newAddress)).toBeInTheDocument();
  });

  it('never spends a request when the link carries no token', async () => {
    stubConfirmAccepted();
    renderPage('/confirm-email-change');

    expect(await screen.findByRole('alert')).toHaveTextContent(/link is incomplete/i);
    expect(confirmCalls).toBe(0);
  });

  it('gives the remedy for an unusable link without echoing the server', async () => {
    stubConfirmRejected(
      400,
      'This email change link is invalid, expired, or has already been used.'
    );
    renderPage('/confirm-email-change?token=ec1_dead');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/lasts 24 hours/i);
    expect(alert).toHaveTextContent(/fresh one from your settings/i);
    // FRONTEND_ASYNC_STATE_DOCTRINE §4 — never the raw server string.
    expect(alert).not.toHaveTextContent(/This email change link is invalid/);
    expect(screen.queryByText(newAddress)).not.toBeInTheDocument();
  });

  it('says plainly when the address now belongs to someone else', async () => {
    stubConfirmRejected(409, 'That email address is already in use');
    renderPage('/confirm-email-change?token=ec1_taken');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/belongs to another stable/i);
  });

  it('sends a signed-out player to sign in, and says every device was signed out', async () => {
    stubConfirmAccepted();
    renderPage('/confirm-email-change?token=ec1_one', false);
    await screen.findByText(newAddress);
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
    expect(screen.getByText(/every device has been signed out/i)).toBeInTheDocument();
  });

  // Equoria-ix032. Old contract: a signed-in visitor was offered "Back to the
  // Stable". Equoria-8p6e6 made a confirmed change end EVERY session (the link is
  // public, so no session can be kept), so that link led to a 401 and a bounce to
  // login with no explanation. New ruling (issue option a): always Sign In, and say why.
  it('sends a signed-in player to sign in too, because the change ended every session', async () => {
    stubConfirmAccepted();
    renderPage('/confirm-email-change?token=ec1_two', true);
    await screen.findByText(newAddress);
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: /stable/i })).not.toBeInTheDocument();
    expect(screen.getByText(/every device has been signed out/i)).toBeInTheDocument();
  });

  it('does not claim a sign-out when the link was refused', async () => {
    stubConfirmRejected(400, 'bad');
    renderPage('/confirm-email-change?token=ec1_bad', true);
    await screen.findByRole('alert');
    expect(screen.queryByText(/signed out/i)).not.toBeInTheDocument();
  });
});

/**
 * The app's own AuthProvider and QueryClient, and a server that keeps the link's
 * one rule: the first request moves the address and ends every sign-in, any later
 * one is refused with 400.
 */
describe('a link opened in a browser where a player is signed in', () => {
  const nameKey = 'equoria:signedInPlayer';
  const ok = (data: unknown) => HttpResponse.json({ success: true, data });
  const refused = (status: number) => HttpResponse.json({ success: false }, { status });

  /** A promise and the function that settles it. */
  function gate() {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    return { open, opened };
  }

  let signedIn: string | null;
  let renewals: number;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    authSessionState.clear();
    signedIn = 'ada';
    renewals = 0;
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        signedIn
          ? ok({ user: { id: signedIn, username: signedIn, email: 'old-rider@example.com' } })
          : refused(401)
      ),
      http.get(`${base}/api/v1/auth/verification-status`, () =>
        signedIn ? ok({ verified: true }) : refused(401)
      ),
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        renewals += 1;
        return refused(401);
      })
    );
  });

  function stubOneTimeLink(mayAnswer: Promise<void>) {
    server.use(
      http.get(confirmPath, async () => {
        confirmCalls += 1;
        if (confirmCalls > 1) return refused(400);
        signedIn = null;
        await mayAnswer;
        return ok({ email: newAddress, emailVerified: true });
      })
    );
  }

  function SignedInAs() {
    const { user } = useAuth();
    return <p data-testid="signed-in-as">{user?.username ?? 'nobody'}</p>;
  }

  function openLink(url: string) {
    const client = createAppQueryClient();
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <SignedInAs />
          <MemoryRouter initialEntries={[url]}>
            <ConfirmEmailChangePage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
    return client;
  }

  async function expectMovedOnce(client: QueryClient) {
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(await screen.findByText(newAddress)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(confirmCalls).toBe(1);
  }

  it('keeps showing the new address after the change has ended her sign-in', async () => {
    const link = gate();
    stubOneTimeLink(link.opened);
    // Her profile is answered before the link ends the sign-in, whichever is asked first.
    const profileRead = gate();
    let first = true;
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () => {
        if (!first) return refused(401);
        first = false;
        profileRead.open();
        return ok({ user: { id: 'ada', username: 'ada', email: 'old-rider@example.com' } });
      })
    );
    const client = openLink('/confirm-email-change?token=ec1_same_browser');
    await profileRead.opened;
    await waitFor(() => expect(screen.getByTestId('signed-in-as')).toHaveTextContent('ada'));

    link.open();

    await waitFor(() => expect(screen.getByTestId('signed-in-as')).toHaveTextContent('nobody'));
    expect(renewals).toBeGreaterThan(0);
    await expectMovedOnce(client);
  });

  it.each([
    ['while the link is still out', false],
    ['after the link was answered', true],
  ])('asks once when another player is named %s', async (label, answeredFirst) => {
    localStorage.setItem(nameKey, 'ada');
    const link = gate();
    const profileAsked = gate();
    const profile = gate();
    let reads = 0;
    stubOneTimeLink(link.opened);
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        reads += 1;
        if (reads > 1)
          return ok({ user: { id: 'bea', username: 'bea', email: 'bea@example.com' } });
        profileAsked.open();
        await profile.opened;
        return ok({ user: { id: 'ada', username: 'ada', email: 'old-rider@example.com' } });
      }),
      // The change ended the first player's sign-ins, not hers.
      http.get(`${base}/api/v1/auth/verification-status`, () => ok({ verified: true }))
    );
    const client = openLink(`/confirm-email-change?token=ec1_${label.replace(/ /g, '_')}`);
    await profileAsked.opened;
    await waitFor(() => expect(confirmCalls).toBe(1));
    if (answeredFirst) {
      link.open();
      await screen.findByText(newAddress);
    }

    // She signs in in another tab; the answer that is out was asked for the first one.
    localStorage.setItem(nameKey, 'bea');
    profile.open();
    await waitFor(() => expect(screen.getByTestId('signed-in-as')).toHaveTextContent('bea'));
    link.open();

    await expectMovedOnce(client);
  });

  it('asks again on a later visit when the first request got no usable answer', async () => {
    signedIn = null;
    stubConfirmRejected(503, 'unavailable');
    openLink('/confirm-email-change?token=ec1_outage');
    await screen.findByRole('alert');
    cleanup();

    stubConfirmAccepted();
    openLink('/confirm-email-change?token=ec1_outage');
    expect(await screen.findByText(newAddress)).toBeInTheDocument();
    expect(confirmCalls).toBe(2);
  });
});
