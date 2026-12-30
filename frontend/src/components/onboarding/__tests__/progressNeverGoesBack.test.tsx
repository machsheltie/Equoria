/**
 * Equoria-gjkrh: how far a player is with the wizard, the welcome note and the tour never
 * goes back on the page, whatever order the answers arrive in. It is one player's own: the
 * next one starts from what the server says of her.
 *
 * Real provider, note and tour; only the network is stubbed (MSW), its answers held back.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import type { User } from '@/hooks/useAuth';
import { noteSignedIn } from '@/lib/keptPage';
import { endSession } from '@/lib/sessionEnd';
import { server } from '@/test/msw/server';
import OnboardingSpotlight from '../OnboardingSpotlight';
import { WelcomeDialog } from '../WelcomeDialog';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const player = (id: string, progress: Partial<User>) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
  completedOnboarding: false,
  onboardingStep: 1,
  welcomeSeen: false,
  ...progress,
});

let queryClient: QueryClient;
/** The signed-in player as the server has her now. */
let onServer: ReturnType<typeof player>;
let welcomeAsked: boolean;
let releaseWelcome: () => void;

function clearStores() {
  localStorage.clear();
  sessionStorage.clear();
}

beforeEach(() => {
  clearStores();
  onServer = player('ada', {});
  welcomeAsked = false;
  const held = new Promise<void>((resolve) => (releaseWelcome = resolve));
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => HttpResponse.json({ data: { user: onServer } })),
    http.post(`${base}/api/v1/auth/welcome-seen`, async () => {
      onServer = { ...onServer, welcomeSeen: true };
      const { welcomeSeen, completedOnboarding, onboardingStep } = onServer;
      welcomeAsked = true;
      await held;
      return HttpResponse.json({
        success: true,
        data: { welcomeSeen, completedOnboarding, onboardingStep },
      });
    })
  );
});

afterEach(() => {
  releaseWelcome();
  queryClient.clear();
  clearStores();
});

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 80));
const known = () => queryClient.getQueryData<{ user: User }>(['profile'])?.user;
const readAgain = () => act(() => queryClient.invalidateQueries({ queryKey: ['profile'] }));

async function openStable() {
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
  await waitFor(() => expect(known()).toBeDefined());
}

async function closeNoteWithAnswerHeld() {
  await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(welcomeAsked).toBe(true));
}

async function answerWelcome() {
  await act(async () => {
    releaseWelcome();
    await aMoment();
  });
}

describe('progress never goes back on the page (Equoria-gjkrh)', () => {
  it('a late answer to the welcome note does not start a tour that has ended since', async () => {
    await openStable();
    await closeNoteWithAnswerHeld();
    onServer = { ...onServer, completedOnboarding: true, onboardingStep: 3 };
    await readAgain();

    await answerWelcome();

    expect(known()).toMatchObject({
      completedOnboarding: true,
      onboardingStep: 3,
      welcomeSeen: true,
    });
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
  });

  it('a late answer to the welcome note does not turn the tour back to an earlier card', async () => {
    await openStable();
    await closeNoteWithAnswerHeld();
    onServer = { ...onServer, onboardingStep: 4 };
    await readAgain();

    await answerWelcome();

    expect(known()?.onboardingStep).toBe(4);
    expect(await screen.findByText('Step 4 of 10')).toBeInTheDocument();
  });

  it('a profile answer from before the wizard, note and tour were finished undoes none of them', async () => {
    onServer = player('ada', { completedOnboarding: true, onboardingStep: 10, welcomeSeen: true });
    await openStable();

    onServer = { ...player('ada', { onboardingStep: 0 }), username: 'ada-renamed' };
    await readAgain();

    expect(known()).toMatchObject({
      username: 'ada-renamed',
      completedOnboarding: true,
      onboardingStep: 10,
      welcomeSeen: true,
    });
  });
});

describe('progress is one player’s own (Equoria-gjkrh)', () => {
  const newcomer = () => player('bea', { onboardingStep: 1 });

  it('the next player starts from her own answer', async () => {
    onServer = player('ada', { completedOnboarding: true, onboardingStep: 10, welcomeSeen: true });
    await openStable();

    act(() => {
      queryClient.setQueryData(['profile'], { user: newcomer() });
    });

    expect(known()).toEqual(newcomer());
    expect(await screen.findByText('Welcome bea!')).toBeInTheDocument();
  });

  it('a late answer to the player before her changes nothing of hers', async () => {
    onServer = player('ada', { onboardingStep: 5 });
    await openStable();
    await closeNoteWithAnswerHeld();

    onServer = newcomer();
    await act(async () => {
      endSession(queryClient, 'signed-out-elsewhere');
      noteSignedIn('bea');
      queryClient.setQueryData(['profile'], { user: newcomer() });
      await aMoment();
    });
    await answerWelcome();

    expect(known()).toEqual(newcomer());
  });

  it('after a new sign-in the server’s answer counts, also when it is further back', async () => {
    onServer = player('ada', { completedOnboarding: true, onboardingStep: 10, welcomeSeen: true });
    await openStable();

    onServer = player('ada', { onboardingStep: 2 });
    await act(async () => {
      endSession(queryClient, 'expired');
      noteSignedIn('ada');
      queryClient.setQueryData(['profile'], { user: onServer });
      await aMoment();
    });

    expect(known()).toMatchObject({ completedOnboarding: false, onboardingStep: 2 });
  });
});
