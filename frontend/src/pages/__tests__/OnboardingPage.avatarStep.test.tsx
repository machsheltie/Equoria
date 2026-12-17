/**
 * The avatar step in first-time setup (Equoria-e31ko.1, owner ruling Q-DESK-607):
 * after the welcome, before choosing a horse, pre-dressed so one click continues.
 * Real page, hooks, API client and query cache; only the network is faked with MSW,
 * using the server's real response shapes.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { MemoryRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import OnboardingPage from '../OnboardingPage';
import { emptyOwnAvatar, readyCatalog } from '@/components/avatar/__tests__/avatarFixture';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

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

function serveReady(options: { putStatus?: number } = {}) {
  const saved: unknown[] = [];
  server.use(
    http.get(`${base}/api/v1/avatar/catalog`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: readyCatalog })
    ),
    http.get(`${base}/api/v1/avatar`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: emptyOwnAvatar })
    ),
    http.put(`${base}/api/v1/avatar`, async ({ request }) => {
      saved.push(await request.json());
      if (options.putStatus && options.putStatus >= 400) {
        return HttpResponse.json(
          { success: false, message: "That look isn't available" },
          { status: options.putStatus }
        );
      }
      return HttpResponse.json({
        success: true,
        message: 'Avatar saved',
        data: { avatar: saved[saved.length - 1] },
      });
    }),
    http.get(`${base}/api/v1/breeds`, () =>
      HttpResponse.json({
        success: true,
        data: [{ id: 1, name: 'Thoroughbred', description: 'A fast breed' }],
        count: 1,
      })
    )
  );
  return saved;
}

function renderWizard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(['profile'], { user: newPlayer });
  queryClient.setQueryData(['verificationStatus'], {
    verified: true,
    email: newPlayer.email,
    verifiedAt: null,
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/onboarding']}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('first-time setup: the dressing room is closed', () => {
  it('goes from the welcome straight to choosing a horse, with three steps', async () => {
    const user = userEvent.setup();
    renderWizard();
    await waitFor(() => expect(screen.getByText('Step 1 of 3')).toBeInTheDocument());
    await user.click(screen.getByTestId('onboarding-next'));
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-dressing-room')).not.toBeInTheDocument();
  });
});

describe('first-time setup: a released dressing room (Q-DESK-607)', () => {
  it('puts the avatar step after the welcome and before choosing a horse', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWizard();
    expect(await screen.findByText('Step 1 of 4')).toBeInTheDocument();
    await user.click(screen.getByTestId('onboarding-next'));
    expect(await screen.findByTestId('avatar-dressing-room')).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 4')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose Your Horse' })).not.toBeInTheDocument();
  });

  it('arrives pre-dressed, and one click saves the look and goes on to the horse', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    const figure = await screen.findByTestId('avatar-figure');
    expect(figure).toHaveAttribute(
      'aria-label',
      expect.stringContaining('midnight navy work shirt')
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    expect(saved).toEqual([readyCatalog.defaultLook]);
    expect(document.body.textContent).not.toMatch(/Q1|Q2|Q3|item[A-Z]/);
  });

  it('has no way past the avatar step except Continue (Q-DESK-825)', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    await screen.findByTestId('avatar-dressing-room');
    expect(screen.queryByRole('button', { name: 'Choose later' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-avatar-later')).not.toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-next')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Continue' })).toHaveLength(1);
    expect(saved).toEqual([]);
  });

  it('keeps Continue usable after a refusal so she can try again', async () => {
    const saved: unknown[] = [];
    let attempts = 0;
    serveReady();
    server.use(
      http.put(`${base}/api/v1/avatar`, async ({ request }) => {
        attempts += 1;
        saved.push(await request.json());
        if (attempts === 1) {
          return HttpResponse.json(
            { success: false, message: "That look isn't available" },
            { status: 400 }
          );
        }
        return HttpResponse.json({ success: true, message: 'ok', data: { avatar: saved[1] } });
      })
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That look isn't available");
    const retry = screen.getByRole('button', { name: 'Continue' });
    expect(retry).toBeEnabled();
    await user.click(retry);
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('stays on the step and says why when the save is refused', async () => {
    serveReady({ putStatus: 400 });
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That look isn't available");
    expect(screen.getByTestId('avatar-dressing-room')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose Your Horse' })).not.toBeInTheDocument();
  });

  it('skipping the intro still passes through the avatar step', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-skip'));
    expect(await screen.findByTestId('avatar-dressing-room')).toBeInTheDocument();
  });

  it('a player who refreshed on the horse step stays there', async () => {
    serveReady();
    sessionStorage.setItem('equoria-onboarding-step', 'horse');
    renderWizard();
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
  });
});

function serveClosed() {
  server.use(
    http.get(`${base}/api/v1/avatar/catalog`, () =>
      HttpResponse.json({
        success: true,
        message: 'ok',
        data: { assetRevision: 'none', ready: false },
      })
    )
  );
}

describe('first-time setup: keyboard focus follows the step', () => {
  it('welcome -> avatar -> horse: focus lands on each new step heading', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    const avatarHeading = await screen.findByRole('heading', { name: 'Who Rides Into Equoria?' });
    await waitFor(() => expect(avatarHeading).toHaveFocus());

    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    const horseHeading = await screen.findByRole('heading', { name: 'Choose Your Horse' });
    await waitFor(() => expect(horseHeading).toHaveFocus());
  });

  it('the skip path moves focus to the avatar heading, and Continue on to the horse', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-skip'));
    const avatarHeading = await screen.findByRole('heading', { name: 'Who Rides Into Equoria?' });
    await waitFor(() => expect(avatarHeading).toHaveFocus());

    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    const horseHeading = await screen.findByRole('heading', { name: 'Choose Your Horse' });
    await waitFor(() => expect(horseHeading).toHaveFocus());
  });

  it('with the room closed, welcome -> horse still moves focus to the heading', async () => {
    serveClosed();
    const user = userEvent.setup();
    renderWizard();
    await waitFor(() => expect(screen.getByText('Step 1 of 3')).toBeInTheDocument());
    await user.click(screen.getByTestId('onboarding-next'));
    const horseHeading = await screen.findByRole('heading', { name: 'Choose Your Horse' });
    await waitFor(() => expect(horseHeading).toHaveFocus());
  });
});

describe('first-time setup: a saved step from an earlier session', () => {
  it('a saved legacy number 1 is still the horse step, 2 the last step', async () => {
    serveReady();
    sessionStorage.setItem('equoria-onboarding-step', '1');
    const first = renderWizard();
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    first.unmount();

    sessionStorage.setItem('equoria-onboarding-step', '2');
    renderWizard();
    expect(await screen.findByRole('heading', { name: "You're Ready!" })).toBeInTheDocument();
  });

  it('a saved avatar step falls back to the horse step when the room is closed', async () => {
    serveClosed();
    sessionStorage.setItem('equoria-onboarding-step', 'avatar');
    renderWizard();
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-dressing-room')).not.toBeInTheDocument();
  });

  it('a saved prototype key such as toString is not a step: it starts at the welcome', async () => {
    serveClosed();
    sessionStorage.setItem('equoria-onboarding-step', 'toString');
    renderWizard();
    expect(await screen.findByRole('heading', { name: 'Welcome to Equoria' })).toBeInTheDocument();
  });
});

describe('first-time setup: Continue before the dressing room answers', () => {
  it('waits for the answer and still shows the avatar step', async () => {
    const saved = serveReady();
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, async () => {
        await delay(300);
        return HttpResponse.json({ success: true, message: 'ok', data: readyCatalog });
      })
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    expect(await screen.findByTestId('avatar-dressing-room')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose Your Horse' })).not.toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it('says she is waiting, and holds both buttons, while the answer is pending', async () => {
    serveReady();
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, async () => {
        await delay(300);
        return HttpResponse.json({ success: true, message: 'ok', data: readyCatalog });
      })
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    expect(screen.getByTestId('onboarding-next')).toBeDisabled();
    expect(screen.getByTestId('onboarding-next')).toHaveTextContent('One moment');
    expect(screen.getByTestId('onboarding-skip')).toBeDisabled();
    expect(await screen.findByTestId('avatar-dressing-room')).toBeInTheDocument();
  });

  it('goes on to the horse after three seconds when the catalog never answers', async () => {
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, () => new Promise<Response>(() => undefined))
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    expect(screen.getByRole('heading', { name: 'Welcome to Equoria' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Choose Your Horse' }, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-dressing-room')).not.toBeInTheDocument();
  }, 10000);

  it('Skip intro also goes on to the horse when the catalog never answers', async () => {
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, () => new Promise<Response>(() => undefined))
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-skip'));
    expect(
      await screen.findByRole('heading', { name: 'Choose Your Horse' }, { timeout: 5000 })
    ).toBeInTheDocument();
  }, 10000);

  it('goes straight on to the horse when the catalog fails', async () => {
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, () =>
        HttpResponse.json({ success: false, message: 'broken' }, { status: 500 })
      )
    );
    const user = userEvent.setup();
    renderWizard();
    await user.click(await screen.findByTestId('onboarding-next'));
    expect(await screen.findByRole('heading', { name: 'Choose Your Horse' })).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-dressing-room')).not.toBeInTheDocument();
  });
});

describe('first-time setup: a refresh on the avatar step with a slow catalog (review-3 I1)', () => {
  it("shows the avatar step's own heading and counter while it waits, never the horse step", async () => {
    serveReady();
    server.use(
      http.get(`${base}/api/v1/avatar/catalog`, async () => {
        await delay(600);
        return HttpResponse.json({ success: true, message: 'ok', data: readyCatalog });
      })
    );
    sessionStorage.setItem('equoria-onboarding-step', 'avatar');
    renderWizard();
    expect(await screen.findByText('Opening the dressing room')).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 4')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose Your Horse' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Step 3 of 4/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-next')).not.toBeInTheDocument();
    expect(await screen.findByTestId('avatar-dressing-room')).toBeInTheDocument();
  });
});
