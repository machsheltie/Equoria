import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRouter } from '@/test/utils';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import LoginPage from '../LoginPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const loginUrl = `${base}/api/v1/auth/login`;
const verifyUrl = `${base}/api/v1/auth/login/verify-code`;

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => ({ pathname: '/login', state: null }),
  };
});

describe('LoginPage email sign-in code flow', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    mockNavigate.mockReset();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  const renderLogin = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <TestRouter>
          <LoginPage />
        </TestRouter>
      </QueryClientProvider>
    );

  const enterCredentials = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText(/email address/i), 'rider@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: /^enter$/i }));
  };

  function challengeLoginHandler() {
    server.use(
      http.post(loginUrl, () =>
        HttpResponse.json(
          {
            success: true,
            data: { codeRequired: true, challengeToken: 'challenge-token-123' },
          },
          { status: 202 }
        )
      )
    );
  }

  it('reveals a six-digit code step after a challenge without authenticating or navigating', async () => {
    const user = userEvent.setup();
    challengeLoginHandler();
    renderLogin();

    await enterCredentials(user);

    const code = await screen.findByLabelText(/six-digit email sign-in code/i);
    expect(code).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /verify code/i })).toBeInTheDocument();
  });

  it('posts the challenge token and code, then navigates after a valid code', async () => {
    const user = userEvent.setup();
    let verifyBody: unknown;
    challengeLoginHandler();
    server.use(
      http.post(verifyUrl, async ({ request }) => {
        verifyBody = await request.json();
        return HttpResponse.json({
          success: true,
          data: {
            user: {
              id: 'player-1',
              username: 'MoonRider',
              email: 'rider@example.com',
              emailVerified: true,
            },
            csrfToken: 'csrf-player-1',
          },
        });
      })
    );
    renderLogin();

    await enterCredentials(user);
    await user.type(await screen.findByLabelText(/six-digit email sign-in code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true }));
    expect(verifyBody).toEqual({ challengeToken: 'challenge-token-123', code: '123456' });
  });

  it('shows authored wrong-code feedback, keeps the code, and omits backend wording', async () => {
    const user = userEvent.setup();
    const backendMessage = 'backend-only challenge verification failure';
    challengeLoginHandler();
    server.use(
      http.post(verifyUrl, () =>
        HttpResponse.json(
          { success: false, message: backendMessage, data: { code: 'invalidCode' } },
          { status: 400 }
        )
      )
    );
    renderLogin();

    await enterCredentials(user);
    const code = await screen.findByLabelText(/six-digit email sign-in code/i);
    await user.type(code, '654321');
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent(/that code didn.t work/i);
    expect(error).not.toHaveTextContent(backendMessage);
    expect(code).toHaveValue('654321');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('disables verification and exposes a busy state while the code is pending', async () => {
    const user = userEvent.setup();
    challengeLoginHandler();
    server.use(
      http.post(verifyUrl, async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: {} });
      })
    );
    renderLogin();

    await enterCredentials(user);
    await user.type(await screen.findByLabelText(/six-digit email sign-in code/i), '123456');
    const verifyButton = screen.getByRole('button', { name: /verify code/i });
    await user.click(verifyButton);

    await waitFor(() => {
      expect(verifyButton).toBeDisabled();
      expect(verifyButton).toHaveAttribute('aria-busy', 'true');
    });
  });

  it.each([
    ['an expired or used-up code', 400, { code: 'loginCodeExpired' }, /that code has run out/i],
    ['a wrong guess', 400, { code: 'loginCodeInvalid' }, /that code didn.t work/i],
    ['too many attempts', 429, {}, /too many tries/i],
    ['a server fault', 500, {}, /something went wrong on our end/i],
    ['a banned connection', 403, { code: 'accessBlocked' }, /connection can no longer be used/i],
    ['a banned account', 403, { code: 'accountBanned' }, /account has been banned/i],
    [
      'a frozen account',
      403,
      { code: 'accountFrozen', until: '2027-01-02T17:00:00.000Z' },
      /frozen until january 2, 2027/i,
    ],
  ])('says what happened after %s, in our own words', async (_case, status, body, wording) => {
    const user = userEvent.setup();
    challengeLoginHandler();
    server.use(
      http.post(verifyUrl, () =>
        HttpResponse.json({ success: false, message: 'raw server text', ...body }, { status })
      )
    );
    renderLogin();

    await enterCredentials(user);
    await user.type(await screen.findByLabelText(/six-digit email sign-in code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent(wording);
    expect(document.body).not.toHaveTextContent(/raw server text/i);
  });

  it('says the connection failed when the code never reached the server', async () => {
    const user = userEvent.setup();
    challengeLoginHandler();
    server.use(http.post(verifyUrl, () => HttpResponse.error()));
    renderLogin();

    await enterCredentials(user);
    await user.type(await screen.findByLabelText(/six-digit email sign-in code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/can.t reach the stable/i);
  });

  it('goes back to sign-in after an expired code and finishes with a fresh one', async () => {
    const user = userEvent.setup();
    let signIns = 0;
    const verified: unknown[] = [];
    server.use(
      http.post(loginUrl, () => {
        signIns += 1;
        return HttpResponse.json(
          { success: true, data: { codeRequired: true, challengeToken: `challenge-${signIns}` } },
          { status: 202 }
        );
      }),
      http.post(verifyUrl, async ({ request }) => {
        const body = (await request.json()) as { challengeToken: string };
        verified.push(body);
        return body.challengeToken === 'challenge-1'
          ? HttpResponse.json({ success: false, code: 'loginCodeExpired' }, { status: 400 })
          : HttpResponse.json({
              success: true,
              data: {
                user: {
                  id: 'player-1',
                  username: 'MoonRider',
                  email: 'rider@example.com',
                  emailVerified: true,
                },
              },
            });
      })
    );
    renderLogin();

    await enterCredentials(user);
    await user.type(await screen.findByLabelText(/six-digit email sign-in code/i), '111111');
    await user.click(screen.getByRole('button', { name: /verify code/i }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: /back to sign in/i }));

    // The sign-in form is back, filled in, with no trace of the old refusal.
    expect(screen.getByLabelText(/email address/i)).toHaveValue('rider@example.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^enter$/i }));

    const freshCode = await screen.findByLabelText(/six-digit email sign-in code/i);
    expect(freshCode).toHaveValue('');
    await user.type(freshCode, '222222');
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true }));
    expect(verified).toEqual([
      { challengeToken: 'challenge-1', code: '111111' },
      { challengeToken: 'challenge-2', code: '222222' },
    ]);
  });

  it('does not introduce authenticator or recovery wording in the email code step', async () => {
    const user = userEvent.setup();
    challengeLoginHandler();
    renderLogin();

    await enterCredentials(user);
    await screen.findByLabelText(/six-digit email sign-in code/i);

    expect(document.body.textContent).not.toMatch(/authenticator|recovery/i);
  });
});
