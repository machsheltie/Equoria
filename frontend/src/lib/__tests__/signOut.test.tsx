/**
 * The mark of a log-out that has not ended, and the tries to end it (Equoria-vsjlv):
 * what changes the mark, and what must not. What a player sees is in
 * components/auth/__tests__/SignOutGate.test.tsx.
 *
 * Real storage, hooks and transport; MSW answers the network.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { useLogin, useLogout, useRegister, useVerifyLoginCode } from '@/hooks/useAuth';
import authSessionState from '@/lib/authSessionState';
import {
  dropSignOut,
  keepSignOutWaiting,
  markSignOut,
  pendingSignOut,
  subscribeToSignOut,
} from '@/lib/pendingSignOut';
import { createAppQueryClient } from '@/lib/queryClient';
import { askSignOut, trySignOut } from '@/lib/signOut';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const markKey = 'equoria:signOutPending';
const ada = { id: 'ada', username: 'ada', email: 'ada@example.com' };
const beasMark = JSON.stringify({ attemptId: 'press-2', playerId: 'bea', state: 'asked' });

let names: (string | null)[];
let answer: () => void;

function inAnotherTab(value: string | null) {
  if (value === null) localStorage.removeItem(markKey);
  else localStorage.setItem(markKey, value);
  window.dispatchEvent(new StorageEvent('storage', { key: markKey, newValue: value }));
}
const storageIsFull = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

beforeEach(() => {
  localStorage.clear();
  authSessionState.clear();
  names = [];
  answer = () => {};
  const session = () =>
    HttpResponse.json({ success: true, data: { user: ada, csrfToken: 'c', sessionIssued: true } });
  server.use(
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: 'c' })),
    http.post(`${base}/api/v1/auth/logout`, async ({ request }) => {
      names.push(request.headers.get('X-Equoria-Player'));
      await new Promise<void>((resolve) => (answer = resolve));
      return HttpResponse.json({ success: true, data: { message: 'bye' } });
    }),
    http.post(`${base}/api/v1/auth/login`, session),
    http.post(`${base}/api/v1/auth/login/verify-code`, session),
    http.post(`${base}/api/v1/auth/register`, session)
  );
});
afterEach(() => {
  answer();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the mark', () => {
  it('is one for all tabs, and the same object until it changes', () => {
    const first = markSignOut('ada');
    expect(pendingSignOut()).toEqual(first);
    expect(pendingSignOut()).toBe(pendingSignOut());
    expect(markSignOut('ada').attemptId).toBe(first.attemptId);
    keepSignOutWaiting(first.attemptId);
    expect(JSON.parse(localStorage.getItem(markKey)!)).toEqual({ ...first, state: 'waiting' });
  });

  it('full storage: the tab goes by what it could not write', () => {
    const { attemptId } = markSignOut('ada');
    const heard = vi.fn();
    const stop = subscribeToSignOut(heard);
    storageIsFull();
    keepSignOutWaiting(attemptId);
    expect(pendingSignOut()?.state).toBe('waiting');
    expect(JSON.parse(localStorage.getItem(markKey)!).state).toBe('asked');
    expect(heard).toHaveBeenCalled();
    // Another tab has finished the log-out: its word counts again.
    inAnotherTab(null);
    expect(pendingSignOut()).toBeNull();
    stop();
  });

  it('a change this tab slept through is read when it is looked at again', () => {
    markSignOut('ada');
    const seen: unknown[] = [];
    const stop = subscribeToSignOut(() => seen.push(pendingSignOut()));
    localStorage.removeItem(markKey);
    document.dispatchEvent(new Event('visibilitychange'));
    localStorage.setItem(markKey, beasMark);
    window.dispatchEvent(new Event('pageshow'));
    expect(seen).toEqual([null, JSON.parse(beasMark)]);
    stop();
  });
});

describe('a try whose log-out has ended meanwhile', () => {
  it.each([
    ['removed', () => dropSignOut(), null],
    ['removed in another tab', () => inAnotherTab(null), null],
    ['replaced by another press', () => inAnotherTab(beasMark), JSON.parse(beasMark)],
  ])('%s: neither its answer nor its time limit changes anything', async (_name, ends, left) => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const press = askSignOut('ada');
    await waitFor(() => expect(names).toEqual(['ada']));
    ends();
    expect(await press).toBe('gone');
    answer();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pendingSignOut()).toEqual(left);
    expect(names).toEqual(['ada']);
  });

  it('nothing waits: nothing is sent', async () => {
    expect(await trySignOut()).toBe('gone');
    expect(names).toEqual([]);
  });

  it('two calls at once are one try', async () => {
    markSignOut('ada');
    const both = [trySignOut(), trySignOut()];
    await waitFor(() => expect(names).toHaveLength(1));
    answer();
    expect(await Promise.all(both)).toEqual(['finished', 'finished']);
    expect(names).toEqual(['ada']);
  });
});

describe('hooks', () => {
  const inApp = () => {
    const client = createAppQueryClient();
    return ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

  it('Log Out without a player on the page: one request without a name, nothing kept', async () => {
    const { result } = renderHook(() => useLogout(), { wrapper: inApp() });
    act(() => result.current.mutate());
    await waitFor(() => expect(names).toEqual([null]));
    expect(localStorage.getItem(markKey)).toBeNull();
    answer();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(names).toEqual([null]);
  });

  const signIns: [string, () => { mutateAsync: (input: never) => Promise<unknown> }, unknown][] = [
    ['signing in', useLogin, { email: ada.email, password: 'p' }],
    ['signing in with a code', useVerifyLoginCode, { challengeToken: 't', code: '123456' }],
    ['signing up', useRegister, { ...ada, password: 'p' }],
  ];
  it.each(signIns)('%s ends a log-out that waited', async (_name, useSignIn, input) => {
    const { result } = renderHook(() => useSignIn(), { wrapper: inApp() });
    markSignOut('ada');
    await act(() => result.current.mutateAsync(input as never));
    expect(pendingSignOut()).toBeNull();
    expect(localStorage.getItem(markKey)).toBeNull();
  });
});
