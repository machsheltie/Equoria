/**
 * The CSRF token that every action sends, and the one question for it that they share
 * (moved out of apiClient.ts for its size, Equoria-decsn).
 */

import authSessionState from '../authSessionState.js';
import { answerInTime } from './answerInTime.js';
import { apiBaseUrl } from './apiBaseUrl.js';
import { currentSignIn } from './currentSignIn.js';
import type { ApiError } from './types.js';

/** The token of the answer whose headers came last: its cookie is the one the browser keeps. */
let newestToken: Promise<string>;

async function readToken(response: Response): Promise<string> {
  const data = await response.json();
  return data.csrfToken || '';
}

/** Ask the server for a CSRF token. Never throws: '' when there is none to be had. */
async function askForCsrfToken(signIn: AbortSignal): Promise<string> {
  try {
    const res = await fetch(`${apiBaseUrl}/api/v1/auth/csrf-token`, {
      credentials: 'include',
      // Equoria-ckcbx: never serve the CSRF token from the browser HTTP
      // cache. Without this, after a full page reload (which wipes the
      // in-memory authSessionState cache), this re-fetch is served the STALE
      // cached response bound to the pre-login (anonymous) session
      // identifier, so the next mutation 403s (invalidCsrfToken). Mirrors
      // fetchWithAuth's cache:'no-store' ("auth state changes must never be
      // served from browser HTTP cache").
      cache: 'no-store',
      signal: signIn,
    });
    if (signIn.aborted) return '';
    newestToken = readToken(res);
    // An abandoned question may be answered while this body is still on its way. Its cookie
    // has then replaced this one, so its token is the one to use (Equoria-decsn).
    let read: Promise<string>;
    let token: string;
    do {
      read = newestToken;
      token = await read;
    } while (read !== newestToken);
    if (signIn.aborted) return '';
    authSessionState.csrfToken = token;
    return token;
  } catch {
    // swallowed-catch: api-client-internals - the action goes out without a token, and its own failure is what the player is told
    return '';
  }
}

/**
 * The question all waiting actions share. It is given up `longestWaitMs` after it was asked,
 * for all of them, so that none waits on for a question the others have dropped.
 */
function shareCsrfQuestion(signIn: AbortSignal): Promise<string> {
  const shared = answerInTime(() => askForCsrfToken(signIn));
  // Only its own question: a newer one must not be cut loose.
  const forget = () => {
    if (authSessionState.csrfFetching === shared) authSessionState.csrfFetching = null;
  };
  void shared.then(forget, forget);
  return shared;
}

/**
 * The CSRF token, asked for once for all actions that need it. An action waits at most
 * `longestWaitMs` and then fails unsent, like one whose connection was lost; the next
 * press asks anew (Equoria-decsn).
 *
 * Asking twice is harmless here, unlike a renewal: each answer sets the cookie to the
 * token it carries. For the same reason a late answer is still kept: its cookie is the
 * one the browser sends from then on.
 *
 * A question of the sign-in before is not: whoever waited for it fails unsent as well,
 * so that no action goes out under a sign-in it was not pressed under.
 */
export async function getCsrfToken(): Promise<string> {
  const signIn = currentSignIn(); // first: a newer one drops the token of the one before
  if (authSessionState.csrfToken) return authSessionState.csrfToken;
  let token: string;
  try {
    token = await (authSessionState.csrfFetching ??= shareCsrfQuestion(signIn));
  } catch (error) {
    // A copy: `noAnswer` itself leaves open whether the action was saved (actionMessage.ts),
    // and this one was never sent.
    throw { ...(error as ApiError), notDone: true } as ApiError;
  }
  if (currentSignIn() !== signIn) {
    throw {
      message: 'The sign-in changed before this was sent.',
      status: 'error',
      statusCode: 0,
      notDone: true,
    } as ApiError;
  }
  return token;
}
