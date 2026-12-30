/**
 * A security token that never comes (Equoria-decsn).
 *
 * Every action of a page shares one question for the CSRF token, and that question had no
 * time limit: while it was silent no button worked until a reload. An action now stops
 * waiting after 20 seconds, and the next press asks anew.
 *
 * Unlike the renewal, asking twice is harmless. The server below does what
 * backend/middleware/csrf.mjs and csrf-csrf do: each answer sets the cookie to the very
 * token in its body, one already in the cookie is handed out again, and an action is
 * refused unless its token is the one in the cookie.
 *
 * Real transport; the network is answered by MSW. Only setTimeout is faked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import authSessionState from '@/lib/authSessionState';
import { notSavedWords } from '@/lib/http/actionMessage';
import { apiClient } from '@/lib/http/apiClient';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';
import { isRenewalUnavailableError, isSignInOverError } from '@/lib/sessionEnd';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** A question that is out until the test ends its silence. */
function silence() {
  let end = () => {};
  const ended = new Promise<void>((resolve) => {
    end = resolve;
  });
  return { end, ended };
}

let cookie: string | null;
let tokenCalls: number;
/** The silence of the first question and of the second; later ones are answered at once. */
let silences: ReturnType<typeof silence>[];
/** The first question breaks off instead of being answered. */
let breaksOff: boolean;
let refusedPosts: number;
let donePosts: number;

beforeEach(() => {
  cookie = null;
  tokenCalls = 0;
  silences = [silence()];
  breaksOff = false;
  refusedPosts = 0;
  donePosts = 0;
  authSessionState.clear();
  server.use(
    http.get(`${base}/api/v1/auth/csrf-token`, async () => {
      tokenCalls += 1;
      const call = tokenCalls;
      const token = cookie ?? `token-${call}`;
      await silences[call - 1]?.ended;
      if (breaksOff && call === 1) return HttpResponse.error();
      cookie = token;
      return HttpResponse.json({ success: true, csrfToken: token });
    }),
    http.post(`${base}/api/v1/stable-ledger/feed`, ({ request }) => {
      if (cookie === null || request.headers.get('X-CSRF-Token') !== cookie) {
        refusedPosts += 1;
        return HttpResponse.json({ success: false, code: 'invalidCsrfToken' }, { status: 403 });
      }
      donePosts += 1;
      return HttpResponse.json({ success: true, data: { fed: true } });
    })
  );
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  silences.forEach(({ end }) => end());
  await settle();
  vi.useRealTimers();
  authSessionState.clear();
});

const realSetTimeout = globalThis.setTimeout;
const moment = () => new Promise((resolve) => realSetTimeout(resolve, 5));

/** Lets requests travel, without moving the stopped clock. */
async function settle() {
  for (let i = 0; i < 10; i += 1) await moment();
}

async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}

async function until(isTrue: () => boolean) {
  for (let i = 0; i < 400 && !isTrue(); i += 1) await moment();
  expect(isTrue()).toBe(true);
}

/** An action, and what became of it so far. */
function press() {
  const pressed: { result: 'waiting' | 'done' | ApiError } = { result: 'waiting' };
  apiClient.post('/api/v1/stable-ledger/feed', {}).then(
    () => (pressed.result = 'done'),
    (error: ApiError) => (pressed.result = error)
  );
  return pressed;
}

/** An action that has waited its 20 seconds in vain. */
async function pressInVain() {
  const pressed = press();
  await until(() => tokenCalls === 1);
  await pass(20_000);
  expect(pressed.result).toMatchObject({ statusCode: 0, status: 'error' });
}

describe('a security token that never comes', () => {
  it('the action stops waiting after 20 seconds and is not sent without one', async () => {
    const pressed = press();
    await until(() => tokenCalls === 1);
    await pass(19_999);
    expect(pressed.result).toBe('waiting');

    await pass(1);
    expect(pressed.result).toMatchObject({ statusCode: 0, status: 'error' });
    expect(userMessageFor(pressed.result).message).toBe(
      "Can't reach the stable. Check your connection and try again."
    );
    // It says nothing about the sign-in.
    expect(isSignInOverError(pressed.result)).toBe(false);
    expect(isRenewalUnavailableError(pressed.result)).toBe(false);
    expect(donePosts + refusedPosts).toBe(0);
  });

  it('the next press asks anew and works', async () => {
    await pressInVain();
    const second = press();
    await until(() => second.result === 'done');
    expect(tokenCalls).toBe(2);
    expect(refusedPosts).toBe(0);
  });

  it('the late answer to the old question does not spoil the actions after it', async () => {
    await pressInVain();
    const second = press();
    await until(() => second.result === 'done');

    // Its cookie replaces the newer one, so its token must be used from here on.
    silences[0].end();
    await until(() => cookie === 'token-1');
    await settle();
    const third = press();
    await until(() => third.result === 'done');
    expect(refusedPosts).toBe(0);
    expect(tokenCalls).toBe(2);
  });

  it('the end of the old question does not cut the newer one loose', async () => {
    breaksOff = true;
    silences.push(silence());
    await pressInVain();
    const again = press();
    await until(() => tokenCalls === 2);

    silences[0].end();
    await settle();
    const joined = press();
    await settle();
    expect(tokenCalls).toBe(2);

    silences[1].end();
    await until(() => again.result === 'done' && joined.result === 'done');
  });
});

describe('an abandoned question that is answered while an action is tried again', () => {
  /** Lets the body of the third answer through; its cookie is set before that. */
  let sendBody: () => void;
  let accessValid: boolean;
  let refusedByAccess: number;

  beforeEach(() => {
    accessValid = true;
    refusedByAccess = 0;
    const held = silence();
    sendBody = held.end;
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, async () => {
        tokenCalls += 1;
        const call = tokenCalls;
        const token = cookie ?? `token-${call}`;
        await silences[call - 1]?.ended;
        cookie = token;
        if (call !== 3) return HttpResponse.json({ success: true, csrfToken: token });
        const body = new ReadableStream({
          async start(controller) {
            await held.ended;
            controller.enqueue(new TextEncoder().encode(JSON.stringify({ csrfToken: token })));
            controller.close();
          },
        });
        return new HttpResponse(body, { headers: { 'Content-Type': 'application/json' } });
      }),
      http.post(`${base}/api/v1/auth/refresh-token`, () => {
        accessValid = true;
        return HttpResponse.json({ success: true, data: { rotated: true } });
      }),
      http.post(`${base}/api/v1/stable-ledger/feed`, () => {
        if (accessValid) return undefined; // on to the token check
        refusedByAccess += 1;
        return HttpResponse.json({ success: false }, { status: 401 });
      })
    );
  });

  afterEach(() => sendBody());

  it.each([
    ['after a renewal', () => void (accessValid = false), 1, 0],
    ['after a refused token', () => void (authSessionState.csrfToken = 'stale'), 0, 1],
  ] as const)('%s: the action still works', async (_when, spoil, byAccess, byToken) => {
    await pressInVain();
    const second = press();
    await until(() => second.result === 'done');
    expect(cookie).toBe('token-2');

    spoil();
    const third = press();
    await until(() => tokenCalls === 3);
    await settle();
    // Now the first question is answered at last: its cookie is the newest.
    silences[0].end();
    await until(() => cookie === 'token-1');
    await settle();
    sendBody();
    await until(() => third.result !== 'waiting');
    expect(third.result).toBe('done');
    expect([refusedByAccess, refusedPosts, donePosts]).toEqual([byAccess, byToken, 2]);
  });
});

describe('a security token that several actions wait for', () => {
  it('is given up for all of them 20 seconds after it was asked for', async () => {
    const first = press();
    await until(() => tokenCalls === 1);
    await pass(15_000);
    const joined = press();
    await settle();

    await pass(5_000);
    expect(first.result).toMatchObject({ statusCode: 0, status: 'error' });
    expect(joined.result).toMatchObject({ statusCode: 0, status: 'error' });
    // The action was never sent, so nothing may say that it might have been saved.
    expect(notSavedWords('Your profile', joined.result)).toBe('Your profile was not saved.');
    expect(donePosts + refusedPosts).toBe(0);

    const next = press();
    await until(() => next.result === 'done');
    expect(tokenCalls).toBe(2);
  });

  it('dropped at a renewal, its end does not cut the newer question loose', async () => {
    silences.push(silence());
    const first = press();
    await until(() => tokenCalls === 1);
    await pass(10_000);
    // What a renewed sign-in does to a question that is out.
    authSessionState.invalidate();
    const second = press();
    await until(() => tokenCalls === 2);

    // The dropped question is given up while the newer one is still out.
    await pass(10_000);
    expect(first.result).toMatchObject({ statusCode: 0, status: 'error' });
    const joined = press();
    await settle();
    expect(tokenCalls).toBe(2);

    silences[1].end();
    await until(() => second.result === 'done' && joined.result === 'done');
  });
});

describe('a security token that comes in time', () => {
  it('two actions share one question, and no timer is left behind', async () => {
    const before = vi.getTimerCount();
    const [first, second] = [press(), press()];
    await until(() => tokenCalls === 1);
    await pass(15_000);
    silences[0].end();
    await until(() => first.result === 'done' && second.result === 'done');
    expect(tokenCalls).toBe(1);
    expect(vi.getTimerCount()).toBe(before);
  });
});
