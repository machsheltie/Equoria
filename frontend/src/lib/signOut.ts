/**
 * Asking the server to end the sign-in, until it has (Equoria-vsjlv).
 *
 * A try names the player who pressed Log Out, so the server refuses it when somebody
 * else is signed in by then, before it touches a cookie (backend/middleware/auth.mjs).
 * Until it ends the page stays hers: its requests go on naming her.
 */
import type { QueryClient } from '@tanstack/react-query';
import { authApi } from '@/lib/api-client';
import type { ApiError } from '@/lib/api-client';
import authSessionState from '@/lib/authSessionState';
import { noteSignedOut } from '@/lib/keptPage';
import {
  dropSignOut,
  keepSignOutWaiting,
  markSignOut,
  pendingSignOut,
  subscribeToSignOut,
} from '@/lib/pendingSignOut';
import type { SignOutMark } from '@/lib/pendingSignOut';
import { forgetRosterPlace } from '@/lib/rosterPlace';
import { isRenewalUnavailableError, isSignInOverError } from '@/lib/sessionEnd';

/**
 * `finished`: this browser is signed out. `differentPlayer`: somebody else is signed in
 * here. `gone`: another tab ended it, or she signed in again. `refused`: the server
 * answered and did not do it. `unreached`: it could not be asked, or not just now.
 */
export type SignOutResult = 'finished' | 'differentPlayer' | 'gone' | 'refused' | 'unreached';

/** No answer for this long: the card goes up, and the try goes on behind it. */
const patienceMs = 5_000;
/** No answer for this long: the try is over and the next may start. */
const tryMs = 15_000;

/** What an answer to the log-out means. A plain 401 is no word that the sign-in is over. */
function meaningOf(error: unknown): SignOutResult {
  if (isSignInOverError(error)) return 'finished';
  if (isRenewalUnavailableError(error)) return 'unreached';
  const { statusCode, code } = error as ApiError;
  if (statusCode === 409 && code === 'differentPlayer') return 'differentPlayer';
  const refused = statusCode >= 400 && statusCode < 500 && statusCode !== 404 && statusCode !== 429;
  return refused ? 'refused' : 'unreached';
}

/** The log-out request, naming `playerId` if there is one. Never throws. */
async function ask(playerId?: string, signal?: AbortSignal): Promise<SignOutResult> {
  for (let isSecond = false; ; isSecond = true) {
    try {
      await authApi.logout(playerId, signal);
      return 'finished';
    } catch (error) {
      // The server clears the cookies before it ends the session, so its own fault may
      // have signed this browser out: asked once more, a refused renewal tells.
      const isServerFault =
        (error as ApiError).statusCode >= 500 && !isRenewalUnavailableError(error);
      if (isSecond || !isServerFault || signal?.aborted) return meaningOf(error);
    }
  }
}

/**
 * One try for this mark. Stopped after `tryMs`, or at once when the mark is no longer
 * this press's. A renewal it waits for is not: other requests share it, and the new
 * cookie of one that is cut off would be lost.
 */
async function tryOnce({ attemptId, playerId }: SignOutMark): Promise<SignOutResult> {
  const isStillThis = () => pendingSignOut()?.attemptId === attemptId;
  const stop = new AbortController();
  const stopped = new Promise<'stopped'>((resolve) => {
    stop.signal.addEventListener('abort', () => resolve('stopped'));
  });
  const unsubscribe = subscribeToSignOut(() => {
    if (!isStillThis()) stop.abort();
  });
  const limit = setTimeout(() => {
    // Or the next try would wait for the same dead question.
    authSessionState.invalidate();
    stop.abort();
  }, tryMs);
  const answer = await Promise.race([ask(playerId, stop.signal), stopped]);
  clearTimeout(limit);
  unsubscribe();

  if (!isStillThis()) return 'gone';
  const result = answer === 'stopped' ? 'unreached' : answer;
  if (result === 'finished') noteSignedOut(playerId);
  if (result === 'finished' || result === 'differentPlayer') dropSignOut();
  else keepSignOutWaiting(attemptId); // before anybody hears the result
  return result;
}

/** The card is up in this tab (components/auth/SignOutGate.tsx): it ends the log-out. */
let hasCard = false;
export const isSignOutCardUp = (): boolean => hasCard;
export function noteCard(): () => void {
  hasCard = true;
  return () => void (hasCard = false);
}

let running: { attemptId: string; result: Promise<SignOutResult> } | null = null;

/** True while this tab waits for an answer. */
export const isTryingToSignOut = (): boolean => running !== null;

/** One more try to end the log-out that waits. One at a time: a second call joins it. */
export function trySignOut(): Promise<SignOutResult> {
  const mark = pendingSignOut();
  if (running && (mark === null || mark.attemptId === running.attemptId)) return running.result;
  if (mark === null) return Promise.resolve('gone');
  const mine = { attemptId: mark.attemptId, result: tryOnce(mark) };
  running = mine;
  void mine.result.finally(() => {
    if (running === mine) running = null;
  });
  return mine.result;
}

/** Log Out was pressed by `playerId`: resolves with what the first try came to. */
export async function askSignOut(playerId: string): Promise<SignOutResult> {
  const { attemptId } = markSignOut(playerId);
  const timer = setTimeout(() => keepSignOutWaiting(attemptId), patienceMs);
  const result = await trySignOut();
  clearTimeout(timer);
  return result;
}

/**
 * Log Out where no player is on the page. Every page with that button has one until its
 * sign-in ends; without a name the server cannot tell whose log-out it is, so it is asked
 * for once and never kept. If that fails the start page shows who is signed in.
 */
export async function askUnnamedSignOut(): Promise<SignOutResult> {
  return (await ask()) === 'finished' ? 'finished' : 'gone';
}

/** She is signed out: forget all that was read for her and open the login page. */
export function finishSignOut(queryClient: QueryClient): void {
  queryClient.clear();
  forgetRosterPlace();
  noteSignedOut();
  window.location.href = '/login';
}
