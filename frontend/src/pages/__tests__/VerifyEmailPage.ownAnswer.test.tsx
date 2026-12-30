/**
 * Equoria-gjkrh: what the page already knows of the signed-in player does not answer for
 * the emailed link, which may be another player's, nor for how far she is with the wizard,
 * which she may have finished in another tab.
 *
 * Real VerifyEmailPage, AuthProvider, router and guards; only the network is stubbed (MSW).
 */

import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { longestWaitMs } from '@/lib/http/answerInTime';
import { endSession } from '@/lib/sessionEnd';
import { server } from '@/test/msw/server';
import EmailVerificationGuard from '@/components/auth/EmailVerificationGuard';
import OnboardingGuard from '@/components/auth/OnboardingGuard';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const link = '/verify-email?token=beas-letter';

let queryClient: QueryClient;
let visited: string[];
let sent: string[];
let profileReads: number;
/** The signed-in player as the server has her now. */
let ada: {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  completedOnboarding: boolean;
  onboardingStep: number;
};

function clearStores() {
  localStorage.clear();
  sessionStorage.clear();
}

beforeEach(() => {
  clearStores();
  visited = [];
  sent = [];
  profileReads = 0;
  ada = {
    id: 'ada',
    username: 'ada',
    email: 'ada@example.com',
    emailVerified: true,
    completedOnboarding: true,
    onboardingStep: 10,
  };
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      profileReads += 1;
      return HttpResponse.json({ data: { user: ada } });
    })
  );
});

afterEach(() => {
  onlineManager.setOnline(true);
  queryClient.clear();
  clearStores();
});

function linkConfirms(user: { id: string; email: string; username: string }) {
  server.use(
    http.get(`${base}/api/v1/auth/verify-email`, ({ request }) => {
      sent.push(new URL(request.url).searchParams.get('token') ?? '');
      return HttpResponse.json({ success: true, data: { verified: true, user } });
    })
  );
}

function linkRefused(message: string) {
  server.use(
    http.get(`${base}/api/v1/auth/verify-email`, ({ request }) => {
      sent.push(new URL(request.url).searchParams.get('token') ?? '');
      return HttpResponse.json({ success: false, message }, { status: 400 });
    })
  );
}

function AddressLog() {
  const { pathname } = useLocation();
  // At once with the page: a later effect may come after a test has seen the page.
  useLayoutEffect(() => {
    visited.push(pathname);
  }, [pathname]);
  return null;
}

/** Her profile is there before the page is, as when the page's own file loads last. */
function openWithProfileThere(address: string) {
  queryClient.setQueryData(['profile'], { user: { ...ada } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[address]}>
          <AddressLog />
          <Link to="/legal">Leave the card</Link>
          <EmailVerificationGuard>
            <OnboardingGuard>
              <Routes>
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/onboarding" element={<div>The wizard</div>} />
                <Route path="/" element={<div>Stable page</div>} />
                <Route path="/legal" element={<div>Legal page</div>} />
              </Routes>
            </OnboardingGuard>
          </EmailVerificationGuard>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 80));
/** Every read that follows the link's answer has been answered too. */
async function profileAtRest() {
  await aMoment();
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}
const enter = () => screen.findByRole('button', { name: /enter the realm|continue to home/i });

describe('a link opened while a confirmed player is signed in (Equoria-gjkrh)', () => {
  it('is sent, and the page names the player it confirmed', async () => {
    linkConfirms({ id: 'bea', email: 'bea@example.com', username: 'bea' });
    openWithProfileThere(link);

    expect(await screen.findByRole('heading', { name: 'Email Verified!' })).toBeInTheDocument();
    await aMoment();
    expect(sent).toEqual(['beas-letter']);
    expect(screen.getByRole('heading', { name: 'Email Verified!' })).toBeInTheDocument();
    expect(screen.getByText('bea@example.com')).toBeInTheDocument();
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument();
  });

  it('that has run out is said to have failed, and offers a confirmed player no new email', async () => {
    linkRefused('Verification token has expired');
    openWithProfileThere(link);

    expect(await screen.findByRole('heading', { name: 'Verification Failed' })).toBeInTheDocument();
    await aMoment();
    expect(sent).toEqual(['beas-letter']);
    expect(screen.getByRole('heading', { name: 'Verification Failed' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resend/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Continue to Home' }));
    expect(await screen.findByText('Stable page')).toBeInTheDocument();
  });

  it('that was used before does not name the signed-in player as its own', async () => {
    linkRefused('Verification token has already been used');
    openWithProfileThere(link);

    await waitFor(() => expect(sent).toEqual(['beas-letter']));
    expect(await screen.findByRole('heading', { name: 'Already Verified' })).toBeInTheDocument();
    await aMoment();
    expect(sent).toHaveLength(1);
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument();
  });
});

describe('going on after the wizard was finished in another tab (Equoria-gjkrh)', () => {
  beforeEach(() => {
    ada = { ...ada, completedOnboarding: false, onboardingStep: 0 };
  });

  it.each([
    ['confirmed', () => linkConfirms(ada)],
    ['used before', () => linkRefused('Verification token has already been used')],
  ])(
    'a link that was %s leads to the stable and not back to the wizard',
    async (_label, answer) => {
      answer();
      openWithProfileThere(link);
      const button = await enter();
      await aMoment();
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));

      ada = { ...ada, onboardingStep: 1 };
      await userEvent.click(button);

      expect(await screen.findByText('Stable page')).toBeInTheDocument();
      await aMoment();
      expect(visited).toEqual(['/verify-email', '/']);
    }
  );

  it.each([
    ['confirmed', () => linkConfirms(ada)],
    ['used before', () => linkRefused('Verification token has already been used')],
  ])(
    'a link that was %s: an answer from before the wizard was finished, still on its way, does not decide',
    async (_label, answer) => {
      const held: Array<() => void> = [];
      server.use(
        http.get(`${base}/api/v1/auth/profile`, async () => {
          const user = { ...ada };
          await new Promise<void>((resolve) => held.push(resolve));
          return HttpResponse.json({ data: { user } });
        })
      );
      answer();
      openWithProfileThere(link);
      const button = await enter();
      if (queryClient.isFetching({ queryKey: ['profile'] }) === 0) {
        void queryClient.invalidateQueries({ queryKey: ['profile'] });
      }
      await waitFor(() => expect(held.length).toBeGreaterThan(0));

      ada = { ...ada, onboardingStep: 1 };
      await userEvent.click(button);
      await aMoment();
      expect(visited).toEqual(['/verify-email']);
      // Answered in the order they were asked: the old answer first.
      for (let next = 0; next < 4; next += 1) {
        held[next]?.();
        await aMoment();
      }

      expect(await screen.findByText('Stable page')).toBeInTheDocument();
      expect(visited).toEqual(['/verify-email', '/']);
    }
  );

  it('a player who has not finished it still goes to the wizard', async () => {
    linkConfirms(ada);
    openWithProfileThere(link);
    await userEvent.click(await enter());
    expect(await screen.findByText('The wizard')).toBeInTheDocument();
  });

  it.each([
    ['who has not begun it asks for her profile once', 0, 1, 'The wizard'],
    ['in the middle of the tour asks for nothing', 3, 0, 'Stable page'],
  ])('a press by a player %s', async (_label, onboardingStep, asked, page) => {
    ada = { ...ada, onboardingStep };
    linkConfirms(ada);
    openWithProfileThere(link);
    const button = await enter();
    await profileAtRest();

    const before = profileReads;
    await userEvent.click(button);

    expect(await screen.findByText(page)).toBeInTheDocument();
    await aMoment();
    expect(profileReads - before).toBe(asked);
  });
});

describe('going on while her profile cannot be read (Equoria-gjkrh)', () => {
  const lostConnection = "Can't reach the stable. Check your connection and try again.";
  const serverFault = 'Something went wrong on our end. Try again in a moment.';
  const profileAnswers = (answer: Parameters<typeof http.get>[1]) => () =>
    server.use(http.get(`${base}/api/v1/auth/profile`, answer));

  const failures: Array<[string, () => void, string]> = [
    [
      'the server is busy',
      profileAnswers(() => HttpResponse.json({ status: 'error' }, { status: 503 })),
      serverFault,
    ],
    ['the connection drops', profileAnswers(() => HttpResponse.error()), lostConnection],
    ['the device is offline', () => onlineManager.setOnline(false), lostConnection],
  ];
  const links: Array<[string, () => void]> = [
    ['confirmed', () => linkConfirms(ada)],
    ['used before', () => linkRefused('Verification token has already been used')],
    ['run out', () => linkRefused('Verification token has expired')],
  ];

  beforeEach(() => {
    ada = { ...ada, completedOnboarding: false, onboardingStep: 0 };
  });

  it.each(
    failures.flatMap(([failure, fail, words]) =>
      links.map(([was, answer]) => ({ failure, fail, words, was, answer }))
    )
  )(
    'a link that was $was, $failure: the card stays, says so and can be pressed again',
    async ({ fail, words, answer }) => {
      answer();
      openWithProfileThere(link);
      const button = await enter();
      await profileAtRest();
      const heading = screen.getByRole('heading', { level: 2 }).textContent;

      ada = { ...ada, onboardingStep: 1 };
      fail();
      await userEvent.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(words);
      await aMoment();
      expect(visited).toEqual(['/verify-email']);
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(heading ?? '');

      // Pressed again while it still fails: the same answer, and still no wizard.
      await userEvent.click(await enter());
      expect(await screen.findByRole('alert')).toHaveTextContent(words);
      expect(visited).toEqual(['/verify-email']);

      profileAnswers(() => HttpResponse.json({ data: { user: ada } }))();
      onlineManager.setOnline(true);
      await userEvent.click(await enter());

      expect(await screen.findByText('Stable page')).toBeInTheDocument();
      expect(visited).toEqual(['/verify-email', '/']);
    }
  );

  it('a sign-in the server says is over does not hold her on the card', async () => {
    linkConfirms(ada);
    openWithProfileThere(link);
    const button = await enter();
    await profileAtRest();

    profileAnswers(() => HttpResponse.json({ status: 'error' }, { status: 401 }))();
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, () =>
        HttpResponse.json({ status: 'error' }, { status: 401 })
      )
    );
    await userEvent.click(button);

    await waitFor(() => expect(visited).toContain('/'));
  });

  describe('because the connection is silent', () => {
    /** Each read asked for, in order: a call sends what the server says of her then. */
    let reads: Array<() => void>;
    const holdReads = () =>
      profileAnswers(async () => {
        await new Promise<void>((resolve) => reads.push(resolve));
        return HttpResponse.json({ data: { user: ada } });
      })();
    const answerReads = profileAnswers(() => HttpResponse.json({ data: { user: ada } }));

    beforeEach(() => {
      reads = [];
    });
    afterEach(() => {
      reads.forEach((answer) => answer());
      vi.useRealTimers();
    });

    async function cardAtRest(answer: () => void) {
      answer();
      openWithProfileThere(link);
      const button = await enter();
      await profileAtRest();
      return button;
    }

    it.each(links)(
      'a link that was %s: the press after it gets her in, though the first read never ends',
      async (_was, answer) => {
        const button = await cardAtRest(answer);
        holdReads();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(button);
        await waitFor(() => expect(reads).toHaveLength(1));
        await act(() => vi.advanceTimersByTimeAsync(longestWaitMs));
        expect(await screen.findByRole('alert')).toHaveTextContent(lostConnection);

        ada = { ...ada, onboardingStep: 1 };
        answerReads();
        await user.click(await enter());

        expect(await screen.findByText('Stable page')).toBeInTheDocument();
        expect(visited).toEqual(['/verify-email', '/']);
      }
    );

    it('since before the press: she waits only seconds for that read', async () => {
      await cardAtRest(() => linkConfirms(ada));
      holdReads();
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      await waitFor(() => expect(reads).toHaveLength(1));

      ada = { ...ada, onboardingStep: 1 };
      answerReads();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await enter());
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(await screen.findByText('Stable page')).toBeInTheDocument();
      expect(visited).toEqual(['/verify-email', '/']);
    });

    it.each(links)(
      'a link that was %s: a double press sends one read and opens the wizard once',
      async (_was, answer) => {
        const button = await cardAtRest(answer);
        holdReads();
        await userEvent.dblClick(button);
        await userEvent.keyboard('{Enter}');
        await waitFor(() => expect(reads.length).toBeGreaterThan(0));
        await aMoment();
        // Answered one after the other, so that a second press would go on by itself.
        for (let next = 0; next < 4; next += 1) {
          reads[next]?.();
          await aMoment();
        }

        expect(await screen.findByText('The wizard')).toBeInTheDocument();
        expect(reads).toHaveLength(1);
        expect(visited).toEqual(['/verify-email', '/', '/onboarding']);
      }
    );

    it('the button says it is at work, and keeps the keyboard', async () => {
      const button = await cardAtRest(() => linkConfirms(ada));
      holdReads();
      await userEvent.click(button);
      expect(await enter()).toHaveAttribute('aria-busy', 'true');
      // A browser takes the focus off a disabled button.
      expect(await enter()).not.toBeDisabled();
      expect(await enter()).toHaveFocus();
    });

    it('and she has left the card meanwhile: the answer does not move her', async () => {
      const button = await cardAtRest(() => linkConfirms(ada));
      holdReads();
      await userEvent.click(button);
      await waitFor(() => expect(reads).toHaveLength(1));
      await userEvent.click(screen.getByRole('link', { name: 'Leave the card' }));
      expect(await screen.findByText('Legal page')).toBeInTheDocument();

      reads[0]();
      await profileAtRest();
      await aMoment();
      expect(visited).toEqual(['/verify-email', '/legal']);
    });

    it('and she is signed out meanwhile: the button does not hold her', async () => {
      const button = await cardAtRest(() => linkConfirms(ada));
      holdReads();
      await userEvent.click(button);
      await waitFor(() => expect(reads).toHaveLength(1));
      act(() => endSession(queryClient, 'signed-out-elsewhere'));
      await waitFor(() => expect(visited).toEqual(['/verify-email', '/']));
    });
  });
});
