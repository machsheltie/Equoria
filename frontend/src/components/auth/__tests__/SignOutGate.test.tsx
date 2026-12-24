/**
 * A log-out ends in the login page only when the server has ended the sign-in. Until
 * then every tab shows one card, keeps trying and shows nothing of hers (Equoria-vsjlv).
 *
 * The real App, transport and pages; MSW answers the network. jsdom cannot open another
 * page and has one tab: the addresses the page is sent to are collected in `sentTo`, and
 * another tab is what it leaves in storage and the event the browser sends about it.
 * Real tabs and a real server: tests/e2e/logout-unreachable.spec.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import authSessionState from '@/lib/authSessionState';
import App from '@/App';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const markKey = 'equoria:signOutPending';
const nameKey = 'equoria:signedInPlayer';
const coins = '734,512 EQ';
const page = window.location;

type Answer = () => Response | Promise<Response>;
const ok = (data: Record<string, unknown> = {}) => HttpResponse.json({ success: true, data });
const refusal = (status: number, code?: string) => HttpResponse.json({ code }, { status });
const lost = () => HttpResponse.error();
const over = () => refusal(401);
const playerCalled = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  role: 'user',
  money: 734_512,
  emailVerified: true,
  completedOnboarding: true,
  onboardingStep: 10,
  welcomeSeen: true,
});

/** Who the server says is signed in, or null. */
let signedIn: string | null;
let answers: Record<'logout' | 'renewal' | 'csrf' | 'login' | 'changePassword', Answer>;
/** Every request: what, and the player it names. */
let asked: [string, string | null][];
/** Where the page was sent, and `reload`. */
let sentTo: string[];
let letGo: (() => void)[];

/** An answer that does not come until `letGo`. */
const held = (answer: Answer) => async () => {
  await new Promise<void>((resolve) => letGo.push(resolve));
  return answer();
};
const record = ({ request }: { request: Request }) =>
  asked.push([
    `${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`,
    request.headers.get('X-Equoria-Player'),
  ]);
const namesOn = (request: string) => asked.filter(([what]) => what === request).map(([, n]) => n);
const logouts = () => namesOn('POST /auth/logout');

const mark = () => JSON.parse(localStorage.getItem(markKey) ?? 'null');
const leaveMark = (state = 'waiting', playerId = 'ada') =>
  localStorage.setItem(markKey, JSON.stringify({ attemptId: 'press-1', playerId, state }));
const isHidden = () => document.documentElement.dataset.hidePage === 'true';
const card = () => screen.queryByText("You're Still Signed In");
const tryAgain = () => screen.getByRole('button', { name: 'Try Again' });
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

/** What another tab did to storage, and the browser's word of it here. */
function inAnotherTab(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  act(
    () => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: value ?? null }))
  );
}
function browserSends(target: EventTarget, name: string, detail: Record<string, unknown> = {}) {
  act(() => void target.dispatchEvent(Object.assign(new Event(name), detail)));
}
function setVisible(visible: boolean) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
  browserSends(document, 'visibilitychange');
}
/** From here on time can be moved; it also runs by itself. */
const holdTime = () =>
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));

function load(address: string) {
  window.history.replaceState(null, '', address);
  render(<App />);
}
const loaded = () =>
  waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull(), {
    timeout: 20_000,
  });
async function openBank() {
  load('/bank');
  expect(await screen.findByText(coins, undefined, { timeout: 20_000 })).toBeInTheDocument();
  await loaded();
}
const pressLogOut = () => fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authSessionState.clear();
  signedIn = 'ada';
  asked = [];
  sentTo = [];
  letGo = [];
  answers = {
    logout: () => ok({ message: 'bye' }),
    renewal: over,
    csrf: () => HttpResponse.json({ csrfToken: 'c' }),
    login: over,
    changePassword: () => ok(),
  };
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() {
        return page.href;
      },
      set href(address: string) {
        sentTo.push(address);
      },
      get pathname() {
        return page.pathname;
      },
      get search() {
        return page.search;
      },
      get hash() {
        return page.hash;
      },
      origin: page.origin,
      host: page.host,
      hostname: page.hostname,
      protocol: page.protocol,
      port: page.port,
      assign: (address: string) => void sentTo.push(address),
      reload: () => void sentTo.push('reload'),
    },
  });
  const profile = () => (signedIn ? ok({ user: playerCalled(signedIn) }) : over());
  server.use(
    http.get(`${base}/api/v1/auth/profile`, profile),
    http.get(`${base}/api/v1/auth/verification-status`, () => ok({ verified: true })),
    http.get(`${base}/api/v1/auth/csrf-token`, () => answers.csrf()),
    http.post(`${base}/api/v1/auth/refresh-token`, () => answers.renewal()),
    http.post(`${base}/api/v1/auth/logout`, () => answers.logout()),
    http.post(`${base}/api/v1/auth/login`, () => answers.login()),
    http.post(`${base}/api/v1/auth/change-password`, () => answers.changePassword()),
    http.get(`${base}/api/v1/auth/email-change/confirm`, () => ok({ email: 'new@example.com' })),
    http.all(`${base}/api/*`, () => refusal(404))
  );
  server.events.on('request:start', record);
});

afterEach(async () => {
  vi.restoreAllMocks();
  letGo.forEach((go) => go());
  // What waits for a held timer would wait for good, and the next test for it.
  if (vi.isFakeTimers()) await pass(30);
  vi.useRealTimers();
  // Another tab's password change ends whatever is still signed in on this page.
  browserSends(window, 'storage', { key: 'equoria:forceLogoutAt', newValue: '1' });
  localStorage.removeItem(markKey);
  browserSends(window, 'online'); // or a test that failed offline would hold up the next
  cleanup();
  await wait(20);
  server.events.removeListener('request:start', record);
  Object.defineProperty(window, 'location', { configurable: true, value: page });
  window.history.replaceState(null, '', '/');
});

describe('the server did not end the sign-in', () => {
  it('Log Out is lost on its way: the card, nothing of hers, not the login page', async () => {
    await openBank();
    answers.logout = lost;
    pressLogOut();
    await waitFor(() => expect(logouts().length).toBeGreaterThan(0));
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    expect(screen.queryByText(coins)).toBeNull();
    expect(sentTo).toEqual([]);
    expect(mark()).toMatchObject({ playerId: 'ada', state: 'waiting' });
  });

  it('a page loaded before the log-out has ended: the card, and no question about her', async () => {
    leaveMark();
    answers.logout = held(() => ok());
    load('/bank');
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    await waitFor(() => expect(logouts()).toEqual(['ada']));
    expect(namesOn('GET /auth/profile')).toEqual([]);
    expect(screen.queryByText(coins)).toBeNull();

    letGo.forEach((go) => go());
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    expect(mark()).toBeNull();
    expect(card()).toBeInTheDocument(); // until the login page has replaced this one
  });

  const kept: [string, Answer, number][] = [
    ['429', () => refusal(429), 1],
    ['a refusal of the request alone', () => refusal(400), 1],
    ['500 twice', () => refusal(500), 2],
    ['502 twice', () => refusal(502), 2],
    ['503 twice', () => refusal(503), 2],
  ];
  it.each(kept)('%s: the card, and it goes on trying', async (_name, answer, requests) => {
    await openBank();
    answers.logout = answer;
    pressLogOut();
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    expect(logouts()).toEqual(Array(requests).fill('ada'));
    expect(mark()?.state).toBe('waiting');
    expect(sentTo).toEqual([]);
  });

  it.each([
    ['a 401 although the sign-in was just renewed', () => ok()],
    ['a renewal that cannot be done now', () => refusal(503)],
  ] as [string, Answer][])('%s: the card', async (_name, renewal) => {
    await openBank();
    answers.logout = over;
    answers.renewal = renewal;
    pressLogOut();
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    expect(mark()?.state).toBe('waiting');
    expect(sentTo).toEqual([]);
  });

  it('three refusals in a row tell her how to finish it herself', async () => {
    const byHerself = /clear this site's cookies in your browser's settings/;
    leaveMark();
    answers.logout = () => refusal(400);
    load('/bank');
    const press = async (count: number) => {
      fireEvent.click(await screen.findByRole('button', { name: 'Try Again' }));
      await waitFor(() => expect(logouts()).toHaveLength(count));
      await screen.findByRole('button', { name: 'Try Again' });
    };
    await screen.findByRole('button', { name: 'Try Again' });
    await press(2);
    answers.logout = lost;
    await press(3);
    answers.logout = () => refusal(400);
    await press(4);
    await press(5);
    expect(screen.queryByText(byHerself)).toBeNull();
    await press(6);
    expect(await screen.findByText(byHerself)).toBeInTheDocument();
  });
});

describe('a try that gets no answer', () => {
  it.each([
    ['to the log-out', 'logout' as const],
    ['to the question it needs first', 'csrf' as const],
  ])('%s: the card after 5 s, over after 15 s, then a new one', async (_name, which) => {
    await openBank();
    authSessionState.clear();
    const working = answers[which];
    answers[which] = held(working);
    holdTime();
    pressLogOut();
    await pass(4.5);
    expect(card()).toBeNull();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeDisabled();
    await pass(1);
    expect(card()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trying Again...' })).toBeInTheDocument();
    await pass(10);

    answers[which] = working;
    fireEvent.click(tryAgain());
    await waitFor(() => expect(sentTo).toEqual(['/login']));
  });

  it('an answer that comes after the card is up ends the log-out once', async () => {
    await openBank();
    answers.logout = held(() => ok());
    holdTime();
    pressLogOut();
    await pass(6);
    expect(card()).toBeInTheDocument();
    letGo.forEach((go) => go());
    await waitFor(() => expect(sentTo.length).toBeGreaterThan(0));
    await pass(1);
    expect(sentTo).toEqual(['/login']);
    expect(logouts()).toEqual(['ada']);
  });
});

describe('it is finished as soon as the server can be reached', () => {
  it('offline: the card at once, and one log-out when the connection is back', async () => {
    await openBank();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    browserSends(window, 'offline');
    answers.logout = lost;
    pressLogOut();
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    asked = [];
    answers.logout = () => ok();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    browserSends(window, 'online');
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    expect(logouts()).toEqual(['ada']);
  });

  it('through a long outage: a try each 30 s while she looks at it, none while hidden', async () => {
    leaveMark();
    answers.logout = lost;
    holdTime();
    load('/bank');
    await pass(1);
    expect(logouts()).toHaveLength(1);
    await pass(120);
    expect(logouts()).toHaveLength(5);

    setVisible(false);
    await pass(120);
    expect(logouts()).toHaveLength(5);

    answers.logout = () => ok();
    setVisible(true);
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    expect(logouts()).toHaveLength(6);
  });

  it.each([500, 503])(
    '%i with the cookies already gone: the login page, no card',
    async (status) => {
      await openBank();
      answers.logout = () => (logouts().length === 1 ? refusal(status) : over());
      pressLogOut();
      await waitFor(() => expect(sentTo).toEqual(['/login']));
      expect(logouts()).toEqual(['ada', 'ada']);
      expect(card()).toBeNull();
      expect(mark()).toBeNull();
    }
  );

  it.each([
    ['a refused renewal', over],
    ['a banned account', () => refusal(403, 'accountBanned')],
    ['a frozen account', () => refusal(403, 'accountFrozen')],
  ] as [string, Answer][])('%s: the login page, no card', async (_name, answer) => {
    await openBank();
    signedIn = null;
    answers.logout = answer;
    pressLogOut();
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    expect(card()).toBeNull();
    expect(mark()).toBeNull();
    expect(localStorage.getItem(nameKey)).toBeNull();
  });

  it('a password change has ended the sign-in itself: no log-out, no card', async () => {
    const written = vi.spyOn(Storage.prototype, 'setItem');
    load('/settings');
    fireEvent.click(
      await screen.findByTestId('settings-show-password-form', undefined, { timeout: 20_000 })
    );
    const type = (label: string | RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Current Password', 'OldPassword1!');
    type(/New Password \(min 12/, 'BrandNewPassword9!');
    type('Confirm New Password', 'BrandNewPassword9!');
    fireEvent.click(screen.getByTestId('settings-submit-password'));
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    await wait(50);
    expect(sentTo).toEqual(['/login']);
    expect(logouts()).toEqual([]);
    expect(card()).toBeNull();
    expect(written.mock.calls.map(([key]) => key)).toContain('equoria:forceLogoutAt');
  });
});

describe('a log-out is hers alone', () => {
  it('it names her, also where the browser blocks storage', async () => {
    await openBank();
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    answers.logout = lost;
    pressLogOut();
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    answers.logout = () => ok();
    fireEvent.click(tryAgain());
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    expect(logouts()).toEqual(['ada', 'ada']);
  });

  it('the page is hers until the log-out ends: a next player takes it over at once', async () => {
    await openBank();
    answers.logout = held(() => ok());
    pressLogOut();
    await waitFor(() => expect(logouts()).toHaveLength(1));
    asked = [];
    // She opens another page while she waits.
    act(() => {
      window.history.pushState(null, '', '/inventory');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(namesOn('GET /inventory')).toEqual(['ada']));
    await loaded();
    const hers = asked.filter(([what]) => what !== 'GET /auth/profile');
    expect(hers.map(([, name]) => name)).toEqual(hers.map(() => 'ada'));

    // What signing in in the next tab writes, in its order.
    inAnotherTab(markKey, null);
    inAnotherTab(nameKey, 'bea');
    expect(isHidden()).toBe(true);
    await wait(50);
    expect(sentTo).toEqual(['/']);
    expect(card()).toBeNull();
  });

  it('the page is given to a next player although her log-out is still out', async () => {
    await openBank();
    answers.logout = held(() => ok());
    pressLogOut();
    await waitFor(() => expect(logouts()).toHaveLength(1));
    inAnotherTab(nameKey, 'bea');
    expect(isHidden()).toBe(true);
    expect(sentTo).toEqual(['/']);
  });

  it('pressed on a page the browser already gives to another player: nothing is sent', async () => {
    await openBank();
    localStorage.setItem(nameKey, 'bea');
    pressLogOut();
    await waitFor(() => expect(sentTo).toEqual(['/']));
    expect(isHidden()).toBe(true);
    expect(logouts()).toEqual([]);
    expect(mark()).toBeNull();
  });

  it('the server says somebody else is signed in: their start page, and it is over', async () => {
    await openBank();
    answers.logout = () => refusal(409, 'differentPlayer');
    pressLogOut();
    await waitFor(() => expect(sentTo).toEqual(['/']));
    expect(isHidden()).toBe(true);
    expect(mark()).toBeNull();
    browserSends(window, 'online');
    await wait(50);
    expect(logouts()).toEqual(['ada']);
    expect(sentTo).toEqual(['/']);
  });

  it.each([
    '{',
    '{"attemptId":"a","playerId":"a b\\u00e9\\n","state":"waiting"}',
    '{"state":"waiting"}',
  ])('a mark nobody can use is no mark: %s', async (text) => {
    localStorage.setItem(markKey, text);
    await openBank();
    expect(card()).toBeNull();
    browserSends(document, 'visibilitychange');
    expect(localStorage.getItem(markKey)).toBeNull();
    expect(logouts()).toEqual([]);
  });
});

describe('other tabs', () => {
  const waiting = JSON.stringify({ attemptId: 'press-1', playerId: 'ada', state: 'waiting' });

  it('a log-out that waits in another tab: the card here too, and this tab leaves with it', async () => {
    await openBank();
    inAnotherTab(markKey, waiting);
    expect(card()).toBeInTheDocument();
    expect(screen.queryByText(coins)).toBeNull();
    inAnotherTab(markKey, null);
    await waitFor(() => expect(sentTo).toEqual(['/']));
    expect(isHidden()).toBe(true);
    expect(card()).toBeInTheDocument();
  });

  it('a log-out just pressed in another tab, then finished: nothing happens here', async () => {
    await openBank();
    inAnotherTab(markKey, waiting.replace('waiting', 'asked'));
    inAnotherTab(markKey, null);
    await wait(50);
    expect(card()).toBeNull();
    expect(screen.getByText(coins)).toBeInTheDocument();
    expect(sentTo).toEqual([]);
  });

  it('another tab finishes it first: the tab where Log Out was pressed leaves', async () => {
    await openBank();
    answers.logout = held(() => ok());
    pressLogOut();
    await waitFor(() => expect(logouts()).toHaveLength(1));
    inAnotherTab(markKey, null);
    await waitFor(() => expect(sentTo).toEqual(['/']));
    expect(isHidden()).toBe(true);
  });

  it('a sign-in on its way when the card goes up: the start page, not the login form', async () => {
    signedIn = null;
    load('/login');
    fireEvent.change(
      await screen.findByLabelText('Email Address', undefined, { timeout: 20_000 }),
      {
        target: { value: 'bea@example.com' },
      }
    );
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123!' } });
    answers.login = held(() => ok({ user: playerCalled('bea'), csrfToken: 'c' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    await waitFor(() => expect(namesOn('POST /auth/login')).toHaveLength(1));
    inAnotherTab(markKey, waiting);
    expect(card()).toBeInTheDocument();

    letGo.forEach((go) => go());
    await waitFor(() => expect(sentTo).toEqual(['/']));
    expect(mark()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enter' })).toBeNull();
  });

  it('an emailed link that was used is not used again when the card goes', async () => {
    const link = 'GET /auth/email-change/confirm';
    signedIn = null;
    load('/confirm-email-change?token=x');
    await screen.findByText(/new@example\.com/, undefined, { timeout: 20_000 });
    inAnotherTab(markKey, waiting);
    expect(card()).toBeInTheDocument();
    inAnotherTab(markKey, null);
    await waitFor(() => expect(sentTo).toEqual(['/']));
    await wait(50);
    expect(namesOn(link)).toHaveLength(1);
  });

  it('a reset link opened while a log-out waits keeps its address and its form', async () => {
    leaveMark();
    load('/reset-password?token=x');
    signedIn = null;
    expect(
      await screen.findByLabelText('New Password', undefined, { timeout: 20_000 })
    ).toBeInTheDocument();
    expect(card()).toBeNull();
    expect(logouts()).toEqual(['ada']);
    expect(page.pathname + page.search).toBe('/reset-password?token=x');
    expect(sentTo).toEqual([]);
  });
});

describe('Back to a page that showed the card loads it again', () => {
  const comeBack = () => browserSends(window, 'pageshow', { persisted: true });

  it('after the log-out has ended', async () => {
    leaveMark();
    load('/bank');
    await waitFor(() => expect(sentTo).toEqual(['/login']));
    comeBack();
    expect(sentTo).toEqual(['/login', 'reload']);
  });

  it('after it was left to another player', async () => {
    leaveMark();
    answers.logout = () => refusal(409, 'differentPlayer');
    load('/bank');
    await waitFor(() => expect(sentTo).toEqual(['/']));
    comeBack();
    expect(sentTo).toEqual(['/', 'reload']);
  });

  it('a page loaded in the ordinary way is not loaded twice', async () => {
    leaveMark();
    answers.logout = lost;
    load('/bank');
    expect(await screen.findByText("You're Still Signed In")).toBeInTheDocument();
    browserSends(window, 'pageshow', { persisted: false });
    expect(sentTo).toEqual([]);
  });
});
