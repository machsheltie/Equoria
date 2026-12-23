/**
 * The live connection comes back by itself (Equoria-i949y).
 *
 * The browser never retries a stream that was answered with anything but 200, and
 * by the time a connection is cut its access token has nearly always run out: the
 * reconnect got 401 and live updates stopped until the page was loaded again.
 *
 * Real top bar and hook, real Messages page, AuthProvider, app QueryClient,
 * transport and session end; the network is answered by MSW. Only EventSource is
 * a stand-in, because jsdom has none.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { FakeEventSource } from '@/test/fakeEventSource';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { endSession, subscribeSessionEnd } from '@/lib/sessionEnd';
import { AuthProvider } from '@/contexts/AuthContext';
import MainNavigation from '@/components/layout/MainNavigation';
import MessagesPage from '@/pages/MessagesPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const playerA = { id: 'player-a', username: 'rider', email: 'a@example.com', role: 'user' };
const playerB = { id: 'player-b', username: 'guest', email: 'b@example.com', role: 'user' };
const second = 1000;
const hour = 3600 * second;
/** The longest a first recovery may wait; later ones wait at most 1.5 times theirs. */
const firstWait = 5 * second;

const realSetTimeout = globalThis.setTimeout;
const originalLocation = window.location;

type ReadName = 'profile' | 'notifications' | 'unread' | 'inbox';

let accessValid: boolean;
let refreshStatus: number;
/** While set, the renewal answers only when it resolves. */
let refreshGate: Promise<void> | null;
let answerRenewal: () => void;
/** What GET /auth/profile answers next, one entry each, before the ordinary answer. */
let profileAnswers: number[];
let signedIn: typeof playerA;
let banned: string | null;
let reads: Record<ReadName, number>;
let requests: number;
let refreshCalls: number;
let sessionEnds: { reason: string; profileReads: number }[];
let assign: ReturnType<typeof vi.fn>;
let client: QueryClient;
let unsubscribe: () => void;

function answer(name: ReadName | null, body: Record<string, unknown>) {
  if (name) reads[name] += 1;
  if (accessValid && banned) {
    return HttpResponse.json({ success: false, message: 'no', code: banned }, { status: 403 });
  }
  return accessValid
    ? HttpResponse.json({ success: true, data: body })
    : HttpResponse.json({ success: false, message: 'Token expired' }, { status: 401 });
}

beforeEach(() => {
  accessValid = true;
  refreshStatus = 200;
  refreshGate = null;
  answerRenewal = () => {};
  profileAnswers = [];
  signedIn = playerA;
  banned = null;
  reads = { profile: 0, notifications: 0, unread: 0, inbox: 0 };
  requests = 0;
  refreshCalls = 0;
  sessionEnds = [];
  assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, assign },
  });
  FakeEventSource.reset();
  vi.stubGlobal('EventSource', FakeEventSource);
  // Date is faked with the timers, so an hour passes for the page as well.
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  authSessionState.clear();
  client = createAppQueryClient();
  client.setQueryData(['profile'], { user: playerA });
  client.setQueryData(['verificationStatus'], { verified: true });
  unsubscribe = subscribeSessionEnd((reason) =>
    sessionEnds.push({ reason, profileReads: reads.profile })
  );
  server.events.on('request:start', () => {
    requests += 1;
  });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => {
      const scripted = profileAnswers.shift();
      if (scripted === undefined) return answer('profile', { user: signedIn });
      reads.profile += 1;
      return HttpResponse.json({ success: false, message: 'scripted' }, { status: scripted });
    }),
    http.get(`${base}/api/v1/auth/verification-status`, () => answer(null, { verified: true })),
    http.get(`${base}/api/v1/messages/unread-count`, () => answer('unread', { count: 0 })),
    http.get(`${base}/api/v1/messages/inbox`, () => answer('inbox', { messages: [] })),
    http.get(`${base}/api/v1/messages/sent`, () => answer(null, { messages: [] })),
    http.get(`${base}/api/v1/users/me/game-notifications`, () =>
      answer('notifications', {
        notifications: [
          {
            id: 1,
            type: 'statGain',
            payload: { horseName: 'Juniper', stat: 'speed', amount: 1 },
            isRead: true,
            createdAt: '2026-12-20T12:00:00.000Z',
          },
        ],
        unreadCount: 0,
      })
    ),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      refreshCalls += 1;
      const status = refreshStatus;
      if (refreshGate) await refreshGate;
      if (status !== 200) return HttpResponse.json({ success: false }, { status });
      accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
});

afterEach(async () => {
  answerRenewal();
  cleanup();
  await settle();
  unsubscribe();
  client.clear();
  server.events.removeAllListeners('request:start');
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Lets every answer on its way arrive, without letting the page's clock move on. */
async function settle() {
  let quiet = 0;
  for (let turn = 0; quiet < 12 && turn < 400; turn += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await new Promise((resolve) => realSetTimeout(resolve, 2));
    });
    quiet = client.isFetching() === 0 ? quiet + 1 : 0;
  }
  expect(client.isFetching()).toBe(0);
}

async function pass(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
}

const stream = (change: (source: FakeEventSource) => void) =>
  act(async () => change(FakeEventSource.last));

/** The page with its live connection open and every first read answered. */
async function openPage() {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/messages']}>
          <MainNavigation />
          <MessagesPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  await settle();
  expect(FakeEventSource.all).toHaveLength(1);
  await stream((source) => source.openFor(playerA.id));
  await settle();
}

const refuse = () => stream((source) => source.refuse());

/** What was asked since: the counts a case is about, not the page's first load. */
function sinceNow() {
  const before = { ...reads };
  return () => ({
    profile: reads.profile - before.profile,
    notifications: reads.notifications - before.notifications,
    unread: reads.unread - before.unread,
    inbox: reads.inbox - before.inbox,
  });
}
const nothing = { profile: 0, notifications: 0, unread: 0, inbox: 0 };

function expectStartPageOnce() {
  expect(assign.mock.calls).toEqual([['/']]);
  expect(FakeEventSource.live).toHaveLength(0);
  // Nothing of the first player is left to show.
  expect(client.getQueryCache().getAll()).toEqual([]);
}

describe('a refused live connection', () => {
  it('whose token ran out: one renewal, then a new stream', async () => {
    await openPage();
    accessValid = false;
    await refuse();
    await pass(firstWait);

    expect(refreshCalls).toBe(1);
    expect(FakeEventSource.all).toHaveLength(2);
    expect(FakeEventSource.live).toHaveLength(1);
    expect(FakeEventSource.last.url).toBe(FakeEventSource.all[0].url);
    expect(FakeEventSource.last.init).toEqual({ withCredentials: true });
  });

  it('by a server that was away, with a good token: a new stream and no renewal', async () => {
    await openPage();
    await refuse();
    await pass(firstWait);

    expect(FakeEventSource.live).toHaveLength(1);
    expect(refreshCalls).toBe(0);
  });

  it('comes back after a 404 and a 401 that say nothing about the sign-in', async () => {
    await openPage();
    // The second try is refused again after its renewal went well.
    profileAnswers = [404, 401, 401];
    await refuse();
    await pass(firstWait);
    expect(FakeEventSource.live).toHaveLength(0);
    await pass(7.5 * second);
    expect(refreshCalls).toBe(1);
    expect(FakeEventSource.live).toHaveLength(0);
    await pass(22.5 * second);

    expect(FakeEventSource.live).toHaveLength(1);
    expect(sessionEnds).toEqual([]);
  });

  it('refetches what was missed, once the new stream has said whose it is', async () => {
    await openPage();
    const asked = sinceNow();
    await refuse();
    await pass(firstWait);
    expect(FakeEventSource.live).toHaveLength(1);
    expect(asked()).toEqual({ ...nothing, profile: 1 }); // the check

    await stream((source) => source.openFor(playerA.id));
    await settle();
    expect(asked()).toEqual({ profile: 2, notifications: 1, unread: 1, inbox: 1 });
  });

  it('meets the ended token together with a page request: one renewal and a new stream', async () => {
    await openPage();
    accessValid = false;
    refreshGate = new Promise((resolve) => (answerRenewal = resolve));
    await refuse();
    const pageRequest = client.refetchQueries({ queryKey: ['messages', 'inbox'] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(firstWait);
      await new Promise((resolve) => realSetTimeout(resolve, 50));
    });
    expect(refreshCalls).toBe(1);
    expect(client.isFetching()).toBe(2); // the inbox and the check, both waiting

    answerRenewal();
    await settle();
    await pageRequest;
    expect(refreshCalls).toBe(1);
    expect(FakeEventSource.live).toHaveLength(1);
  });

  it.each([
    ['the renewal is refused', () => ((accessValid = false), (refreshStatus = 401))],
    ['the account is banned', () => (banned = 'accountBanned')],
    ['the account is frozen', () => (banned = 'accountFrozen')],
  ])('when %s: the session ends once and nothing more is asked', async (_name, end) => {
    await openPage();
    const profileReads = reads.profile;
    end();
    await refuse();
    await pass(firstWait);

    // Exactly one check, and it ended the session.
    expect(sessionEnds).toEqual([{ reason: 'expired', profileReads: profileReads + 1 }]);
    const asked = requests;
    await pass(hour);
    expect(requests).toBe(asked);
    expect(sessionEnds).toHaveLength(1);
    expect(FakeEventSource.all).toHaveLength(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it('asks once per check: a failed one waits for the next, without quick retries', async () => {
    await openPage();
    const asked = sinceNow();
    profileAnswers = [503];
    await refuse();
    for (let waited = 0; asked().profile === 0 && waited < firstWait; waited += second / 2) {
      await pass(second / 2);
    }
    expect(asked().profile).toBe(1);

    // The next check comes 5 s after this one at the earliest.
    await pass(4 * second);
    expect(asked().profile).toBe(1);
    expect(FakeEventSource.live).toHaveLength(0);
    await pass(3.5 * second);
    expect(asked().profile).toBe(2);
    expect(FakeEventSource.live).toHaveLength(1);
  });

  it('leaves loaded notices on the page while its checks fail', async () => {
    await openPage();
    fireEvent.mouseDown(screen.getByTestId('tab-notifications'));
    fireEvent.click(screen.getByTestId('tab-notifications'));
    await settle();
    expect(screen.getByText('Juniper')).toBeInTheDocument();
    profileAnswers = [503, 503];
    await refuse();
    await pass(firstWait);
    await pass(7.5 * second);

    expect(profileAnswers).toEqual([]);
    expect(screen.getByText('Juniper')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });
});

describe('a dropped live connection', () => {
  it('refetches what was missed when the browser gets it back', async () => {
    await openPage();
    const asked = sinceNow();
    await stream((source) => source.drop());
    await settle();
    expect(asked()).toEqual(nothing);

    await stream((source) => source.openFor(playerA.id));
    await settle();
    expect(asked()).toEqual({ profile: 1, notifications: 1, unread: 1, inbox: 1 });
    expect(FakeEventSource.all).toHaveLength(1);
  });

  it('is left alone while the browser is still retrying', async () => {
    await openPage();
    const asked = requests;
    await stream((source) => source.drop());
    await pass(hour);

    expect(FakeEventSource.all).toHaveLength(1);
    expect(FakeEventSource.live).toHaveLength(1);
    expect(requests).toBe(asked);
  });
});

it('a clean first connection refetches nothing', async () => {
  await openPage();
  expect(reads).toEqual({ profile: 0, notifications: 1, unread: 1, inbox: 1 });
});

describe('when another player is signed in on this browser', () => {
  it('the check finds out: the start page, and no stream', async () => {
    await openPage();
    const asked = sinceNow();
    signedIn = playerB;
    await refuse();
    await pass(firstWait);

    expectStartPageOnce();
    expect(FakeEventSource.all).toHaveLength(1);
    expect(asked()).toEqual({ ...nothing, profile: 1 });
  });

  it("the page's own profile read finds out: the start page, and no stream", async () => {
    await openPage();
    const asked = sinceNow();
    signedIn = playerB;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['profile'] });
    });
    await settle();

    expectStartPageOnce();
    expect(FakeEventSource.all).toHaveLength(1);
    expect(asked()).toMatchObject({ notifications: 0, unread: 0, inbox: 0 });
  });

  it("the browser's own retry finds out: the start page, and nothing refetched", async () => {
    await openPage();
    const asked = sinceNow();
    signedIn = playerB;
    await stream((source) => source.drop());
    await stream((source) => source.openFor(playerB.id));
    await settle();

    expectStartPageOnce();
    expect(asked()).toEqual(nothing);
  });
});

it('under the local sign-in bypass, whose player is made up, any player may own the stream', async () => {
  vi.stubEnv('VITE_DEV_BYPASS_AUTH', 'true');
  await openPage();
  await stream((source) => source.openFor(playerB.id));
  await settle();

  expect(assign).not.toHaveBeenCalled();
  expect(FakeEventSource.live).toHaveLength(1);
});

it('the session ends while the top bar is still there: the stream closes and none opens', async () => {
  await openPage();
  accessValid = false;
  refreshStatus = 401;
  await act(async () => endSession(client, 'expired'));
  await settle();
  await pass(hour);

  expect(screen.getByTestId('main-navigation')).toBeInTheDocument();
  expect(FakeEventSource.all).toHaveLength(1);
  expect(FakeEventSource.live).toHaveLength(0);
});
