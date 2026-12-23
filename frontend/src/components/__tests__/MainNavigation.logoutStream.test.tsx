/**
 * Log Out closes the live connection at once (Equoria-i949y), while the server's
 * answer is still on its way. Real top bar, AuthProvider, app QueryClient and
 * transport; MSW holds the log-out answer back.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { FakeEventSource } from '@/test/fakeEventSource';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { AuthProvider } from '@/contexts/AuthContext';
import MainNavigation from '../layout/MainNavigation';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'player-a', username: 'rider', email: 'a@example.com', role: 'user' };
const originalLocation = window.location;

let answerLogout: () => void;
let logoutAsked: boolean;
/** The address the page was sent to. */
let sentTo: string | null;

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal('EventSource', FakeEventSource);
  sentTo = null;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...originalLocation,
      get href() {
        return originalLocation.href;
      },
      set href(address: string) {
        sentTo = address;
      },
    },
  });
  authSessionState.clear();
  logoutAsked = false;
  const held = new Promise<void>((resolve) => (answerLogout = resolve));
  const ok = (data: Record<string, unknown>) => () => HttpResponse.json({ success: true, data });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, ok({ user: player })),
    http.get(`${base}/api/v1/auth/verification-status`, ok({ verified: true })),
    http.get(`${base}/api/v1/messages/unread-count`, ok({ count: 0 })),
    http.get(
      `${base}/api/v1/users/me/game-notifications`,
      ok({ notifications: [], unreadCount: 0 })
    ),
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'c' })),
    http.post(`${base}/api/v1/auth/logout`, async () => {
      logoutAsked = true;
      await held;
      return HttpResponse.json({ success: true, data: { message: 'bye' } });
    })
  );
});

afterEach(() => {
  answerLogout();
  cleanup();
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.unstubAllGlobals();
});

it('closes the live stream when Log Out is pressed and does not reopen it', async () => {
  const client = createAppQueryClient();
  client.setQueryData(['profile'], { user: player });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <MainNavigation />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await waitFor(() => expect(FakeEventSource.live).toHaveLength(1));
  await act(async () => FakeEventSource.last.openFor(player.id));

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await waitFor(() => expect(logoutAsked).toBe(true));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(FakeEventSource.all).toHaveLength(1);
  expect(FakeEventSource.live).toHaveLength(0);

  // Let the log-out end inside the test, so nothing of it reaches the next one.
  answerLogout();
  await waitFor(() => expect(sentTo).toBe('/login'));
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});
