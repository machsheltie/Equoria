/**
 * Which sign-in of this browser is the current one (Equoria-decsn).
 *
 * All requests of a page share one renewal and one question for the CSRF token, and either
 * can stay out for a long time. Meanwhile a player may sign in anew, in this tab or in
 * another. What was asked under the sign-in before then says nothing about the new one:
 * it is stopped, nobody joins it any more, and its answer changes nothing.
 *
 * A new sign-in leaves a mark in the storage that all tabs share. A tab reads it each time
 * it matters, so it does not depend on the `storage` event, which may come late; the event
 * only stops an old question sooner. Without storage each tab still knows its own sign-ins.
 */

import authSessionState from '../authSessionState.js';

const signInKey = 'equoria:signInMark';

function readMark(): string | null {
  try {
    return window.localStorage.getItem(signInKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: only this tab's own sign-ins are known.
    return null;
  }
}

let mark = readMark();
let current = new AbortController();

/** Stops all that was asked under the sign-in before. */
function startOver(newMark: string | null): void {
  const before = current;
  mark = newMark;
  current = new AbortController();
  // The token was made for the sign-in before.
  authSessionState.invalidate();
  before.abort();
}

/**
 * The current sign-in, as a signal that aborts once a newer one has begun. Two calls give
 * the same signal only if nobody signed in between them.
 */
export function currentSignIn(): AbortSignal {
  const newest = readMark();
  if (newest !== null && newest !== mark) startOver(newest);
  return current.signal;
}

/** This tab's new sign-in has not been told to the other tabs yet. */
let isUntold = false;

/** Call when the server has just signed a player in on this tab, before anything else is asked. */
export function noteNewSignIn(): void {
  isUntold = true;
  startOver(readMark());
}

/** Call once the new player is on the page: tells the other tabs. It keeps nothing about them. */
export function announceSignIn(): void {
  if (!isUntold) return;
  isUntold = false;
  try {
    window.localStorage.setItem(signInKey, `${Date.now()}-${Math.random()}`);
  } catch {
    // swallowed-catch: storage-guard - the other tabs do not hear of it; this one goes on.
  }
  // Read back: if it could not be written, the older mark there is no news.
  mark = readMark();
}

window.addEventListener('storage', ({ key }) => {
  if (key === signInKey) currentSignIn();
});

type EndSignIn = () => void;
let watch: () => EndSignIn = () => () => {};

/**
 * Lets the app hear that the server refused to renew a sign-in, also when no request is
 * left to say so. `watcher` is asked when a renewal goes out and answers with what to do if
 * that one is refused: a page that nobody was signed in on then has nothing to end.
 * One watcher: the app has one QueryClient (lib/queryClient.ts).
 */
export function watchRenewals(watcher: () => EndSignIn): void {
  watch = watcher;
}

/**
 * Call when a renewal goes out; call the answer if it is refused. The app is told in a
 * moment, so that a request that still waits says it first: Log Out, for one, then ends as
 * a log-out and not as an expired sign-in.
 */
export function renewalWatch(signIn: AbortSignal): () => void {
  const end = watch();
  return () =>
    void setTimeout(() => {
      if (currentSignIn() === signIn) end();
    }, 0);
}
