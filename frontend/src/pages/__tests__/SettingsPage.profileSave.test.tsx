/**
 * Saving the username on Settings when the save goes wrong (Equoria-b2nbt): no
 * connection, a server that never answers, and another player signed in meanwhile.
 *
 * Real AuthProvider, React Query, apiClient and SettingsPage; only the HTTP
 * transport is stubbed by MSW.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import authSessionState from '@/lib/authSessionState';
import { endSession } from '@/lib/sessionEnd';
import SettingsPage from '../SettingsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const originalLocation = window.location;
const unreachable = "Can't reach the stable. Check your connection and try again.";

const player = {
  id: '7',
  username: 'MoonRider',
  email: 'moonrider@equoria.local',
  role: 'user',
  money: 5000,
  welcomeSeen: true,
  completedOnboarding: true,
  onboardingStep: 10,
  preferences: { reducedMotion: false, highContrast: false },
};

let client: QueryClient;
let assign: ReturnType<typeof vi.fn>;

function stubBoundary(put: (_username: string) => Response | Promise<Response>) {
  const sent: string[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ success: true, data: { user: player } })
    ),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const { username } = (await request.json()) as { username: string };
      sent.push(username);
      return put(username);
    })
  );
  return sent;
}

const saved = (username: string) =>
  HttpResponse.json({ success: true, data: { user: { ...player, username } } });

const save = () => screen.getByTestId('settings-save-account');
const field = () => screen.getByLabelText('Username');
const shownName = () =>
  (client.getQueryData(['profile']) as { user?: { username?: string } } | undefined)?.user
    ?.username;

async function renameTo(user: ReturnType<typeof userEvent.setup>, name: string) {
  // The route guard has the profile before the page opens.
  client.setQueryData(['profile'], { user: player });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/settings']}>
          <SettingsPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  const box = await screen.findByLabelText('Username');
  await waitFor(() => expect(box).toHaveValue('MoonRider'));
  await user.clear(box);
  await user.type(box, name);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, assign },
  });
});

afterEach(() => {
  cleanup();
  endSession(client, 'expired');
  client.clear();
  vi.useRealTimers();
  onlineManager.setOnline(true);
  delete document.documentElement.dataset.hidePage;
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('Settings: saving the username when it goes wrong', () => {
  it('says so with no connection, keeps the text, and saves on the next press', async () => {
    const user = userEvent.setup();
    let isUp = false;
    const sent = stubBoundary((username) => (isUp ? saved(username) : HttpResponse.error()));
    await renameTo(user, 'StarRider');
    onlineManager.setOnline(false);
    await user.click(save());

    expect(await screen.findByText(unreachable)).toBeInTheDocument();
    expect(field()).toHaveValue('StarRider');
    expect(save()).toBeEnabled();

    isUp = true;
    await act(async () => onlineManager.setOnline(true));
    await user.click(save());

    await waitFor(() => expect(shownName()).toBe('StarRider'));
    expect(screen.queryByText(unreachable)).not.toBeInTheDocument();
    expect(sent).toEqual(['StarRider', 'StarRider']);
  });

  it('stops waiting after 20 seconds, says so, and Save works again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let isUp = false;
    const sent = stubBoundary((username) =>
      isUp ? saved(username) : new Promise<never>(() => {})
    );
    await renameTo(user, 'StarRider');
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    await act(() => vi.advanceTimersByTimeAsync(21_000));

    expect(await screen.findByText(unreachable)).toBeInTheDocument();
    expect(field()).toHaveValue('StarRider');

    isUp = true;
    await user.click(save());
    await waitFor(() => expect(shownName()).toBe('StarRider'));
    expect(sent).toHaveLength(2);
  });

  it('ignores a save that succeeds after another player has taken the page', async () => {
    const user = userEvent.setup();
    let answer = () => {};
    const until = new Promise<void>((resolve) => (answer = resolve));
    const sent = stubBoundary(async (username) => {
      await until;
      return saved(username);
    });
    let answered = false;
    const noteAnswer = ({ request }: { request: Request }) => {
      if (request.method === 'PUT') answered = true;
    };
    server.events.on('response:mocked', noteAnswer);
    const readAgain = () =>
      act(() => client.refetchQueries({ queryKey: ['profile'], exact: true }));
    await renameTo(user, 'StarRider');
    // A read puts the first player on the page, as the route guard's read does.
    await readAgain();
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));

    const other = { ...player, id: '8', username: 'OtherRider' };
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: other } })
      )
    );
    await readAgain();
    expect(assign).toHaveBeenCalled();
    answer();
    await waitFor(() => expect(answered).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(shownName()).toBe('OtherRider');
    server.events.removeListener('response:mocked', noteAnswer);
  });

  it('carries no name over when another player signed in during the save', async () => {
    const user = userEvent.setup();
    const sent = stubBoundary(() =>
      HttpResponse.json({ success: false, code: 'differentPlayer' }, { status: 409 })
    );
    await renameTo(user, 'StarRider');
    await user.click(save());

    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sent).toEqual(['StarRider']);
    expect(shownName()).not.toBe('StarRider');
    expect(screen.queryByText(unreachable)).not.toBeInTheDocument();
    expect(screen.queryByText(/already taken/)).not.toBeInTheDocument();
  });
});

describe('Settings: what the username box shows', () => {
  function openPage() {
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/settings']}>
            <SettingsPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  /** The server now has this name, and the page reads the profile again. */
  async function renamedOnServer(username: string) {
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: { ...player, username } } })
      )
    );
    await act(() => client.refetchQueries({ queryKey: ['profile'], exact: true }));
    await waitFor(() => expect(shownName()).toBe(username));
    // The cache tells the page on a timer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  }

  function heldSave(answer: (_username: string) => Response) {
    let release = () => {};
    const until = new Promise<void>((resolve) => (release = resolve));
    const sent = stubBoundary(async (username) => {
      await until;
      return answer(username);
    });
    return { sent, release: () => release() };
  }

  it('shows the name when the profile arrives after the page opens', async () => {
    stubBoundary(saved);
    openPage();

    await waitFor(() => expect(field()).toHaveValue('MoonRider'));
    expect(save()).toBeDisabled();
  });

  it('shows each name changed on the server while the player has not typed', async () => {
    stubBoundary(saved);
    openPage();
    await waitFor(() => expect(shownName()).toBe('MoonRider'));

    await renamedOnServer('SunRider');
    expect(field()).toHaveValue('SunRider');
    await renamedOnServer('CloudRider');
    expect(field()).toHaveValue('CloudRider');
    expect(save()).toBeDisabled();
  });

  it('keeps typed text, also an emptied box, when the server name changes', async () => {
    const user = userEvent.setup();
    stubBoundary(saved);
    await renameTo(user, 'StarRider');

    await renamedOnServer('SunRider');
    expect(field()).toHaveValue('StarRider');

    await user.clear(field());
    await renamedOnServer('CloudRider');
    expect(field()).toHaveValue('');
  });

  it('keeps the old name typed back during a save, ready to be saved', async () => {
    const user = userEvent.setup();
    const { sent, release } = heldSave(saved);
    await renameTo(user, 'StarRider');
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    await user.clear(field());
    await user.type(field(), 'MoonRider');

    release();
    await waitFor(() => expect(save()).toBeEnabled());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(shownName()).toBe('StarRider');
    expect(field()).toHaveValue('MoonRider');
  });

  it('shows the name as the server saved it, and later changes after that', async () => {
    const user = userEvent.setup();
    stubBoundary((username) => saved(username.toLowerCase()));
    await renameTo(user, 'StarRider ');
    await user.click(save());

    await waitFor(() => expect(field()).toHaveValue('starrider'));
    await renamedOnServer('SunRider');
    expect(field()).toHaveValue('SunRider');
  });

  it('keeps the typed name when the save is refused', async () => {
    const user = userEvent.setup();
    stubBoundary(() => HttpResponse.json({ success: false }, { status: 400 }));
    await renameTo(user, 'StarRider');
    await user.click(save());
    await waitFor(() => expect(save()).not.toHaveAttribute('aria-busy', 'true'));

    await renamedOnServer('SunRider');
    expect(field()).toHaveValue('StarRider');
    expect(save()).toBeEnabled();
  });

  it('keeps the typed name when the answer to the save is lost', async () => {
    const user = userEvent.setup();
    const { sent, release } = heldSave(() => HttpResponse.error());
    await renameTo(user, 'StarRider');
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    await user.clear(field());
    await user.type(field(), 'MoonRider');

    release();
    expect(await screen.findByText(unreachable)).toBeInTheDocument();
    // The server kept the name after all.
    await renamedOnServer('StarRider');
    expect(field()).toHaveValue('MoonRider');
    expect(save()).toBeEnabled();
  });
});
