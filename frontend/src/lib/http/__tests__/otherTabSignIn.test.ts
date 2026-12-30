/**
 * What one tab waits for when a player signs in anew in another (Equoria-decsn).
 *
 * All tabs share one cookie jar and one queue for renewals. A renewal of the sign-in
 * before must not hold up the new one in that queue, its refusal says nothing about the
 * new one, and an action that waited under the old one is not sent under the new.
 *
 * As in crossTabRefresh.test.ts each tab is a module graph of its own, the network is
 * answered by MSW, and the test installs a small LockManager.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** Exclusive locks, granted in the order they were asked for. */
function installLockManager() {
  const tails = new Map<string, Promise<unknown>>();
  const request = <T>(name: string, callback: () => Promise<T>): Promise<T> => {
    const run = (tails.get(name) ?? Promise.resolve()).then(callback);
    tails.set(
      name,
      run.catch(() => undefined)
    );
    return run;
  };
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
}

let jar: { refresh: 'old' | 'new'; accessValid: boolean; csrf: string };
/** The refresh cookie each renewal was sent with. */
let renewals: string[];
let posts: number;
/** What the renewal of the old sign-in answers once it does. */
let oldRenewalStatus: number;
let answerOldRenewal: () => void;
let answerToken: () => void;

/** A new tab is a new module graph. */
async function openTab() {
  vi.resetModules();
  const { apiClient } = await import('../apiClient');
  const { authApi } = await import('@/lib/api/auth');
  const { announceSignIn } = await import('../currentSignIn');
  return {
    read: () => watch(apiClient.get('/api/v1/horses')),
    feed: () => watch(apiClient.post('/api/v1/horses/feed', {})),
    signIn: async () => {
      await authApi.login({ email: 'rider@example.com', password: 'secret' });
      announceSignIn(); // as AuthProvider does (newSignIn.test.tsx)
    },
  };
}

/** A request, and what became of it so far. */
function watch(request: Promise<unknown>) {
  const watched: { result: unknown } = { result: 'waiting' };
  request.then(
    () => (watched.result = 'done'),
    (error: unknown) => (watched.result = error)
  );
  return watched;
}

/** What the browser does for the other tabs when one writes to the shared storage. */
function tellOtherTabs() {
  for (const key of Object.keys(window.localStorage)) {
    const newValue = window.localStorage.getItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  }
}

const moment = () => new Promise((resolve) => setTimeout(resolve, 5));

async function settle() {
  for (let i = 0; i < 20; i += 1) await moment();
}

async function until(isTrue: () => boolean) {
  for (let i = 0; i < 200 && !isTrue(); i += 1) await moment();
  expect(isTrue()).toBe(true);
}

beforeEach(() => {
  jar = { refresh: 'old', accessValid: false, csrf: 'csrf-old' };
  renewals = [];
  posts = 0;
  oldRenewalStatus = 401;
  answerToken = () => {};
  const silence = new Promise<void>((resolve) => {
    answerOldRenewal = resolve;
  });
  installLockManager();
  server.use(
    http.post(`${base}/api/v1/auth/login`, () => {
      jar = { refresh: 'new', accessValid: true, csrf: 'csrf-new' };
      const data = { user: { id: 'user-1' }, csrfToken: jar.csrf };
      return HttpResponse.json({ success: true, data });
    }),
    http.get(`${base}/api/v1/auth/csrf-token`, () => HttpResponse.json({ csrfToken: jar.csrf })),
    http.get(`${base}/api/v1/horses`, () =>
      jar.accessValid
        ? HttpResponse.json({ success: true, data: { horses: [] } })
        : HttpResponse.json({}, { status: 401 })
    ),
    http.post(`${base}/api/v1/horses/feed`, ({ request }) => {
      posts += 1;
      if (!jar.accessValid) return HttpResponse.json({}, { status: 401 });
      return request.headers.get('X-CSRF-Token') === jar.csrf
        ? HttpResponse.json({ success: true, data: { fed: true } })
        : HttpResponse.json({ code: 'invalidCsrfToken' }, { status: 403 });
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, async () => {
      renewals.push(jar.refresh);
      if (jar.refresh === 'old') {
        await silence;
        if (oldRenewalStatus !== 200) return HttpResponse.json({}, { status: oldRenewalStatus });
        jar.csrf = 'csrf-renewed';
      }
      jar.accessValid = true;
      return HttpResponse.json({ success: true, data: { rotated: true } });
    })
  );
});

afterEach(async () => {
  answerOldRenewal();
  answerToken();
  await settle();
  Reflect.deleteProperty(navigator, 'locks');
  window.localStorage.clear();
});

const notRenewed = { statusCode: 0, renewalUnavailable: true };

describe('a player signs in anew in one tab while another waits for a silent renewal', () => {
  it('the new sign-in renews without queueing behind the old renewal', async () => {
    const [tabA, tabB] = [await openTab(), await openTab()];
    const a = tabA.read();
    await until(() => renewals.length === 1);
    await tabB.signIn();
    tellOtherTabs();

    jar.accessValid = false;
    const b = tabB.read();
    await settle();
    expect(renewals).toEqual(['old', 'new']);
    expect(b.result).toBe('done');
    expect(a.result).toMatchObject(notRenewed);
  });

  it('a refusal that comes before the news of the sign-in ends nothing', async () => {
    const [tabA, tabB] = [await openTab(), await openTab()];
    const a = tabA.read();
    await until(() => renewals.length === 1);
    await tabB.signIn();

    answerOldRenewal();
    await until(() => a.result !== 'waiting');
    expect(a.result).toMatchObject(notRenewed);
  });

  it('an action that waited for a token of before is not sent any more', async () => {
    const [tabA, tabB] = [await openTab(), await openTab()];
    let asked = 0;
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, async () => {
        asked += 1;
        if (asked === 1) {
          await new Promise<void>((resolve) => {
            answerToken = resolve;
          });
        }
        return HttpResponse.json({ csrfToken: jar.csrf });
      })
    );
    const a = tabA.feed();
    await until(() => asked === 1);
    await tabB.signIn();
    tellOtherTabs();
    answerToken();
    await until(() => a.result !== 'waiting');
    expect(posts).toBe(0);
    expect(a.result).toMatchObject({ statusCode: 0, notDone: true });
  });
});

describe('another tab renews while an action waits', () => {
  it('the action is sent again with the token of now', async () => {
    oldRenewalStatus = 200;
    const [tabA, tabB] = [await openTab(), await openTab()];
    const a = tabA.read();
    await until(() => renewals.length === 1);
    const b = tabB.feed();
    await until(() => posts === 1);
    await settle();

    answerOldRenewal();
    await until(() => a.result !== 'waiting' && b.result !== 'waiting');
    expect(b.result).toBe('done');
    expect(renewals).toEqual(['old']);
  });
});

describe('after a player signs in anew in another tab', () => {
  it('the next action uses a token of the new sign-in', async () => {
    jar.accessValid = true;
    const [tabA, tabB] = [await openTab(), await openTab()];
    const first = tabA.feed();
    await until(() => first.result === 'done');
    await tabB.signIn();

    const next = tabA.feed();
    await until(() => next.result !== 'waiting');
    expect(next.result).toBe('done');
    expect(posts).toBe(2); // one for each press: none was refused
  });

  it('the question for the token of before is broken off: the action fails at once', async () => {
    const [tabA, tabB] = [await openTab(), await openTab()];
    let asked = 0;
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, async () => {
        asked += 1;
        if (asked === 1) {
          await new Promise<void>((resolve) => {
            answerToken = resolve;
          });
        }
        return HttpResponse.json({ csrfToken: jar.csrf });
      })
    );
    const a = tabA.feed();
    await until(() => asked === 1);
    await tabB.signIn();
    tellOtherTabs();

    await until(() => a.result !== 'waiting'); // the old question is never answered
    expect(a.result).toMatchObject({ statusCode: 0, notDone: true });
  });

  it('a token of before whose body is still on its way is not kept', async () => {
    const [tabA, tabB] = [await openTab(), await openTab()];
    let asked = 0;
    let sendBody = () => {};
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, () => {
        asked += 1;
        if (asked > 1) return HttpResponse.json({ csrfToken: jar.csrf });
        const held = new Promise<void>((resolve) => {
          sendBody = resolve;
        });
        const token = JSON.stringify({ csrfToken: jar.csrf });
        const body = new ReadableStream({
          async start(controller) {
            await held;
            try {
              controller.enqueue(new TextEncoder().encode(token));
              controller.close();
            } catch {
              // The question was broken off and nobody reads the body any more.
            }
          },
        });
        return new HttpResponse(body, { headers: { 'Content-Type': 'application/json' } });
      })
    );
    const a = tabA.feed();
    await until(() => asked === 1);
    await settle();
    await tabB.signIn();
    tellOtherTabs();
    sendBody();
    await until(() => a.result !== 'waiting');

    jar.accessValid = true;
    const next = tabA.feed();
    await until(() => next.result !== 'waiting');
    expect(next.result).toBe('done');
    expect(posts).toBe(1); // the old one was never sent, the new one was not refused
  });

  it('the new renewal stays shared when the old one ends after it went out', async () => {
    Reflect.deleteProperty(navigator, 'locks'); // a browser without a shared queue
    let answerNewRenewal = () => {};
    const newSilence = new Promise<void>((resolve) => {
      answerNewRenewal = resolve;
    });
    server.use(
      http.post(`${base}/api/v1/auth/refresh-token`, async () => {
        renewals.push(jar.refresh);
        await (jar.refresh === 'old' ? new Promise<never>(() => {}) : newSilence);
        jar.accessValid = true;
        return HttpResponse.json({ success: true, data: { rotated: true } });
      })
    );
    const [tabA, tabB] = [await openTab(), await openTab()];
    tabA.read();
    await until(() => renewals.length === 1);
    await tabB.signIn();
    jar.accessValid = false;

    // This press is how tab A learns of the sign-in: the old renewal ends only then.
    const second = tabA.read();
    await until(() => renewals.length === 2);
    await settle();
    const third = tabA.read();
    await settle();
    expect(renewals).toEqual(['old', 'new']);

    answerNewRenewal();
    await until(() => second.result !== 'waiting' && third.result !== 'waiting');
    expect([second.result, third.result]).toEqual(['done', 'done']);
  });
});
