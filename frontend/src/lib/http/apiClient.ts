/**
 * HTTP transport layer for the Equoria Frontend API client.
 *
 * Handles all HTTP requests with httpOnly cookie authentication.
 * Automatically includes credentials for cookie-based auth.
 *
 * Security: Uses httpOnly cookies to prevent XSS attacks (tokens not in localStorage)
 *
 * Features:
 * - Auto-retry on 401 with token refresh
 * - CSRF token injection + 403 retry for mutations
 * - Rate limiting (429) with Retry-After support
 * - Comprehensive error handling
 *
 * This module owns ONLY the transport core. Domain endpoint wrappers and
 * their response types live in `frontend/src/lib/api/<domain>.ts`. The
 * compatibility barrel `frontend/src/lib/api-client.ts` re-exports everything
 * here so existing import sites keep working unchanged.
 */

import authSessionState from '../authSessionState.js';
import { leaveToOtherPlayer, playerOnPage, signedInPlayer } from '../keptPage';
import type { ApiError, ApiResponse, RenewalOutcome } from './types.js';
import { answerInTime, noAnswer as noAnswerInTime } from './answerInTime.js';
import { refreshAcrossTabs } from './crossTabRefresh.js';

// Nullish coalescing: empty string = relative URLs (correct for monolithic deploy).
// Set VITE_API_URL only for split-deploy scenarios.
export const apiBaseUrl = import.meta.env.VITE_API_URL ?? '';

// Single promise acts as deduplication lock — no separate boolean flag needed.
// All concurrent 401 callers await the same promise until it settles.
let refreshPromise: Promise<RenewalOutcome> | null = null;

/**
 * The refresh answers that mean the sign-in is over (Equoria-zvgzh): 401 the
 * server no longer honours the token, 403 the account may not sign in, 400 the
 * browser has no refresh cookie left to send (it expired). Every other answer,
 * and no answer at all, says nothing about the sign-in: it could not be renewed
 * just now and the player stays signed in.
 */
const refusedRenewalStatuses = [400, 401, 403];

/**
 * The codes of a 403 that is about the signed-in account, not the request
 * (Equoria-zvgzh): `standingRefusal` in the backend's
 * conductEnforcementService.mjs, which its auth middleware sends to every
 * request of a banned or frozen player whose access token has not run out yet.
 */
const accountRefusalCodes: unknown[] = ['accountBanned', 'accountFrozen'];

/**
 * A renewal that could not be done, as the error of the request that needed it. The server
 * had refused that request before it did anything (`notDone`, Equoria-decsn).
 */
function renewalUnavailable(
  cause: Pick<ApiError, 'message' | 'statusCode' | 'retryAfter' | 'waitedInVain'>
): RenewalOutcome {
  return {
    state: 'unavailable',
    error: { ...cause, status: 'error', renewalUnavailable: true, notDone: true },
  };
}

/** Seconds the server asked us to wait on a 429. */
function retryAfterSeconds(response: Response): number {
  const header = response.headers.get('Retry-After');
  return header ? parseInt(header, 10) : 60;
}

/**
 * Attempt to refresh the access token using the refresh token cookie.
 *
 * Single-flight within this tab (refreshPromise) and ordered across tabs
 * (refreshAcrossTabs, Equoria-jwfzj): the server honours each refresh token
 * once, so two tabs refreshing with the same cookie at once would end one
 * tab's session although the cookie jar holds a valid rotated one.
 *
 * One attempt, no loop: retrying belongs to the caller (the app QueryClient
 * retries a failed read three times; an action waits for the player).
 */
export async function refreshAccessToken(): Promise<RenewalOutcome> {
  // If a refresh is already in flight, every caller shares the same promise.
  if (refreshPromise) {
    return refreshPromise;
  }

  // Create the refresh promise *before* any async work so concurrent callers
  // that arrive between now and the first await see it immediately.
  refreshPromise = refreshAcrossTabs(async () => {
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl}/api/v1/auth/refresh-token`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (error) {
      return renewalUnavailable({
        message: error instanceof Error ? error.message : 'Network error',
        statusCode: 0,
      });
    }
    // Only the status matters here; the body is read so the request ends.
    await releaseBody(response);

    if (response.ok) {
      // New access token issued — invalidate cached CSRF so the next mutation
      // fetches a fresh token bound to the new session context.
      authSessionState.invalidate();
      return { state: 'renewed' };
    }
    if (refusedRenewalStatuses.includes(response.status)) {
      // Refresh rejected — session is dead; wipe all cached state.
      authSessionState.clear();
      return { state: 'refused' };
    }
    if (response.status === 429) {
      return renewalUnavailable({
        message: 'Too many requests. Please try again later.',
        statusCode: 429,
        retryAfter: retryAfterSeconds(response),
      });
    }
    return renewalUnavailable({
      message: 'The sign-in could not be renewed just now.',
      // An answer that is neither a refusal nor a server fault (a proxy's 404
      // during a deploy) is still the server being unavailable, not a "not found".
      statusCode: response.status >= 500 ? response.status : 503,
    });
  });

  try {
    return await refreshPromise;
  } finally {
    // Clear AFTER the promise settles so all concurrent awaiters resolve first.
    refreshPromise = null;
  }
}

/**
 * What became of the shared renewal, for one request (Equoria-decsn). The request waits
 * at most `longestWaitMs`, the queue behind another tab included; then it fails like one
 * whose connection was lost.
 *
 * Only the wait ends. The renewal stays out and stays shared, however long it is silent:
 * the server may have done it already, and the same cookie sent again would count as
 * stolen and end the whole sign-in (tokenRotationService.mjs).
 */
async function renewalInTime(): Promise<RenewalOutcome> {
  try {
    return await answerInTime(refreshAccessToken);
  } catch (error) {
    if (error !== noAnswerInTime) throw error;
    return renewalUnavailable({
      message: 'The sign-in could not be renewed just now.',
      statusCode: 0,
      waitedInVain: true,
    });
  }
}

/**
 * Read and drop a response body the transport does not need (Equoria-svpri).
 *
 * The browser keeps a fetch open until its body is consumed. The 401 answer
 * and the refresh answer were never read, so a logged-out visit to /login kept
 * GET /auth/profile, GET /auth/verification-status and POST
 * /auth/refresh-token in flight long after the server had answered.
 */
async function releaseBody(response: Response): Promise<void> {
  try {
    await response.arrayBuffer();
  } catch {
    // swallowed-catch: api-client-internals - the body is being thrown away; a read failure only means it is already gone
  }
}

/**
 * Sleep for a given number of milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Endpoints whose 401 IS the answer to the request, not a stale access token.
 *
 * These are the credential-verification steps of the login flow. The caller has
 * no session yet, so POSTing /auth/refresh-token can only fail — and that
 * failure calls authSessionState.clear() and replaces the useful authentication
 * error with "Session expired. Please log in again." (Finding 7,
 * Equoria-6p398.7). Worse: when a refresh does succeed, the transport REPLAYS
 * the original request. (The second-factor challenge endpoint that stood here
 * went with authenticator-app sign-in, owner ruling 2026-10-29, q305.)
 *
 * This is deliberately narrow: it names the pre-session endpoint and changes
 * nothing about protected requests, whose 401 → refresh → retry behavior is the
 * reason the generic branch exists.
 */
const preSessionAuthEndpoints = ['/api/v1/auth/login', '/api/v1/auth/login/verify-code'];

/** True when a 401 from `endpoint` means "these credentials are wrong". */
export function isPreSessionAuthEndpoint(endpoint: string): boolean {
  const [pathOnly] = endpoint.split(/[?#]/);
  return preSessionAuthEndpoints.some(
    (candidate) => pathOnly === candidate || pathOnly.endsWith(candidate)
  );
}

/**
 * The addresses that renew the sign-in: a 401 from one is its own answer, and
 * renewing for it would never end. Whole addresses, not a word inside one
 * (Equoria-srg56): the groom and trainer marketplaces end in /refresh too.
 */
const renewalEndpoints = ['/api/v1/auth/refresh-token', '/api/v1/auth/refresh'];

function isRenewalEndpoint(endpoint: string): boolean {
  const [pathOnly] = endpoint.split(/[?#]/);
  return renewalEndpoints.includes(pathOnly);
}

/** Ask the server for a CSRF token. Never throws: '' when there is none to be had. */
async function askForCsrfToken(stop: AbortSignal): Promise<string> {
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
      signal: stop,
    });
    const data = await res.json();
    authSessionState.csrfToken = data.csrfToken || '';
    return authSessionState.csrfToken;
  } catch {
    return '';
  }
}

/**
 * The question all waiting actions share. It is given up `longestWaitMs` after it was asked,
 * for all of them, so that none waits on for a question the others have dropped.
 */
function shareCsrfQuestion(): Promise<string> {
  const shared = answerInTime(askForCsrfToken);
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
 * Unlike a renewal, a question spends nothing on the server. So one that is given up is
 * broken off, and its cookie cannot replace that of a newer one later.
 */
export async function getCsrfToken(): Promise<string> {
  if (authSessionState.csrfToken) return authSessionState.csrfToken;
  try {
    return await (authSessionState.csrfFetching ??= shareCsrfQuestion());
  } catch (error) {
    // A copy: `noAnswer` itself leaves open whether the action was saved (actionMessage.ts),
    // and this one was never sent.
    throw { ...(error as ApiError), notDone: true } as ApiError;
  }
}

/**
 * Requests that are not the page's player's own, so they carry no name and their
 * answer always arrives (Equoria-111ea): signing in or up and the emailed links work
 * without a player, the profile read is how a page learns who is signed in, and its
 * callers compare the player it names (hooks/useAuth.ts, useEventStream.ts). The log-out
 * names its player itself: its answer counts also once she has left the page
 * (lib/signOut.ts, Equoria-vsjlv).
 */
const requestsOfNobody = [
  'GET /api/v1/auth/profile',
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/login/verify-code',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/reset-password',
  'GET /api/v1/auth/verify-email',
  'GET /api/v1/auth/email-change/confirm',
];

function belongsToPlayer(endpoint: string, options: RequestInit): boolean {
  const [pathOnly] = endpoint.split(/[?#]/);
  return !requestsOfNobody.includes(`${(options.method || 'GET').toUpperCase()} ${pathOnly}`);
}

/** Neither a value nor an error: either would run what a page does with its answers. */
const noAnswer = <T>(): Promise<T> => new Promise<T>(() => {});

/**
 * A request's options. `onAttempt` is called each time the request goes out, a replay
 * included, so a caller can tell how new the answer it gets is (Equoria-sf5jw).
 */
type RequestOptions = RequestInit & { onAttempt?: () => void };

/**
 * Base fetch wrapper with cookie credentials
 * Features: Auto-retry on 401, Rate limiting (429) handling, CSRF token injection
 *
 * A request belongs to the player whose page sends it (Equoria-111ea). It names her,
 * so the server refuses it when somebody else is signed in by then; and once she is
 * no longer the one on the page its answer, good or bad, is never given out.
 *
 * A page without a player names nobody and gets every answer. Only if the browser named
 * somebody else when it asked than now that it has a player, the answer may be that
 * other player's: a read is asked again in her name.
 */
export async function fetchWithAuth<T>(
  endpoint: string,
  options: RequestOptions = {},
  retryCount = 0,
  /** Return the whole JSON envelope instead of its `data` (paged reads need `pagination`). */
  envelope = false
): Promise<T> {
  if (!belongsToPlayer(endpoint, options)) return send<T>(endpoint, options, retryCount, envelope);
  const asker = playerOnPage();
  if (asker === null) {
    const isRead = (options.method || 'GET').toUpperCase() === 'GET';
    const named = signedInPlayer();
    const askAgain = () =>
      isRead && named !== null && playerOnPage() !== null && signedInPlayer() !== named;
    try {
      const answer = await send<T>(endpoint, options, retryCount, envelope);
      return askAgain() ? fetchWithAuth<T>(endpoint, options, 0, envelope) : answer;
    } catch (error) {
      if (askAgain()) return fetchWithAuth<T>(endpoint, options, 0, envelope);
      throw error;
    }
  }

  // Named once: a replay after a renewal or a new CSRF token is still hers.
  const headers = { ...(options.headers as Record<string, string>), 'X-Equoria-Player': asker };
  try {
    const answer = await send<T>(endpoint, { ...options, headers }, retryCount, envelope);
    return playerOnPage() === asker ? answer : noAnswer<T>();
  } catch (error) {
    if (playerOnPage() !== asker) return noAnswer<T>();
    if ((error as ApiError).code === 'differentPlayer') {
      leaveToOtherPlayer();
      return noAnswer<T>();
    }
    throw error;
  }
}

async function send<T>(
  endpoint: string,
  options: RequestOptions,
  retryCount: number,
  envelope: boolean
): Promise<T> {
  const url = `${apiBaseUrl}${endpoint}`;

  // Story 21S-2 (finalized on master): CSRF test-skip-header branch removed from
  // production frontend code. The client always acquires a real CSRF token for
  // mutations, matching beta/production behavior. Playwright exercises the real
  // CSRF round trip end-to-end; Vitest unit tests mock api-client at the module
  // boundary so this path is not exercised during unit-test runs.
  const isMutation = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(
    (options.method || 'GET').toUpperCase()
  );

  // Fetch CSRF token for all mutations — no test bypasses in production code
  const csrfHeader: Record<string, string> = {};
  if (isMutation) {
    const token = await getCsrfToken();
    if (token) csrfHeader['X-CSRF-Token'] = token;
  }

  const config: RequestInit = {
    ...options,
    cache: 'no-store', // Auth state changes must never be served from browser HTTP cache
    headers: {
      'Content-Type': 'application/json',
      ...csrfHeader,
      ...options.headers,
    },
    credentials: 'include', // CRITICAL: Send httpOnly cookies with request
  };

  try {
    options.onAttempt?.();
    const response = await fetch(url, config);

    // Handle 401 Unauthorized - attempt token refresh once.
    // Skipped for the pre-session authentication endpoints: their 401 is the
    // operation's own answer ("wrong password"), there is no session to
    // refresh, and replaying the request would count another attempt. Those
    // fall through to the generic non-2xx branch below so
    // the real authentication failure reaches the caller intact.
    if (response.status === 401 && retryCount === 0 && !isPreSessionAuthEndpoint(endpoint)) {
      // The 401 itself is the whole answer; read its body so the request ends.
      await releaseBody(response);
      // A renewal call never renews itself
      if (!isRenewalEndpoint(endpoint)) {
        const renewal = await renewalInTime();
        if (renewal.state === 'renewed') {
          // Retry the original request
          return send<T>(endpoint, options, retryCount + 1, envelope);
        }
        // Still signed in: only this request fails (Equoria-zvgzh).
        if (renewal.state === 'unavailable') throw renewal.error;
      }
      // Refresh refused, throw 401 error. `sessionExpired` tells the app
      // QueryClient (lib/queryClient.ts) to end the session (Equoria-bvddn.29).
      throw {
        message: 'Session expired. Please log in again.',
        status: 'error',
        statusCode: 401,
        sessionExpired: true,
      } as ApiError;
    }

    // Handle 403 CSRF error — refresh token and retry once, also after a renewal: a token
    // asked for under the sign-in before it is refused (Equoria-decsn). The 2 ends it, so an
    // action is sent three times at most, each time after a refusal that did nothing.
    if (response.status === 403 && retryCount < 2 && isMutation) {
      const body = await response
        .clone()
        .json()
        .catch(() => ({}));
      if (body?.code === 'invalidCsrfToken') {
        authSessionState.invalidate();
        return send<T>(endpoint, options, 2, envelope);
      }
    }

    // Handle 429 Rate Limiting
    if (response.status === 429) {
      const retryAfter = retryAfterSeconds(response);
      // A 429 body may carry a machine-readable code (the Need Help? cooldown,
      // Equoria-vc5x1) so the caller can show its own authored copy. Never rendered.
      let limitCode: unknown;
      try {
        limitCode = ((await response.json()) as { code?: unknown } | null)?.code;
      } catch {
        // swallowed-catch: api-client-internals - an unreadable 429 body only means there is no code to attach; the 429 itself is thrown below
      }

      throw {
        message: 'Too many requests. Please try again later.',
        status: 'error',
        statusCode: 429,
        retryAfter,
        ...(typeof limitCode === 'string' ? { code: limitCode } : {}),
      } as ApiError;
    }

    // Handle other non-2xx responses
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({
        message: response.statusText,
        status: 'error',
        statusCode: response.status,
      }));

      const accountRefused =
        response.status === 403 &&
        accountRefusalCodes.includes(errorData.code) &&
        !isPreSessionAuthEndpoint(endpoint);
      // As after a refused renewal: nothing of this sign-in is used again.
      if (accountRefused) authSessionState.clear();

      throw {
        message: errorData.message || 'An error occurred',
        status: errorData.status || 'error',
        statusCode: response.status,
        // A machine-readable refusal code (e.g. staffCheckinRequired) lets a
        // caller tell apart two refusals that share a status. Never rendered.
        // Some routes nest it under data (the care API: { success, message, data: { code } }).
        ...(typeof errorData.code === 'string'
          ? { code: errorData.code }
          : typeof errorData.data?.code === 'string'
            ? { code: errorData.data.code }
            : {}),
        ...(accountRefused ? { accountRefused } : {}),
        ...(typeof errorData.until === 'string' ? { until: errorData.until } : {}),
        ...(typeof errorData.canAskAt === 'string' ? { canAskAt: errorData.canAskAt } : {}),
        // A full-roster or full-rider/groom refusal names the limit it ran into.
        ...(Number.isInteger(errorData.data?.maxAllowed)
          ? { maxAllowed: errorData.data.maxAllowed as number }
          : {}),
        // A refused purchase names the price the listing says now (priceChanged).
        ...(Number.isInteger(errorData.data?.currentPrice)
          ? { currentPrice: errorData.data.currentPrice as number }
          : {}),
      } as ApiError;
    }

    // Handle no-content responses
    if (response.status === 204) {
      return {} as T;
    }

    const data: ApiResponse<T> = await response.json();

    // Return data property if it exists, otherwise return the whole response
    if (envelope) {
      return data as T;
    }
    return (data.data !== undefined ? data.data : data) as T;
  } catch (error) {
    // Re-throw ApiError
    if (typeof (error as ApiError | undefined)?.statusCode === 'number') {
      throw error;
    }

    // Network errors
    throw {
      message: error instanceof Error ? error.message : 'Network error',
      status: 'error',
      statusCode: 0,
    } as ApiError;
  }
}

/**
 * API Client methods — thin verb wrappers over `fetchWithAuth`.
 */
export const apiClient = {
  /**
   * GET request
   */
  get: <T>(endpoint: string, options?: RequestOptions): Promise<T> => {
    return fetchWithAuth<T>(endpoint, {
      method: 'GET',
      ...options,
    });
  },

  /**
   * GET request returning the whole envelope (`{ success, data, pagination }`)
   * rather than `data` alone, for paged reads.
   */
  getEnvelope: <T>(endpoint: string, options?: RequestInit): Promise<T> => {
    return fetchWithAuth<T>(endpoint, { method: 'GET', ...options }, 0, true);
  },

  /**
   * POST request
   */
  post: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> => {
    return fetchWithAuth<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
      ...options,
    });
  },

  /**
   * PUT request
   */
  put: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> => {
    return fetchWithAuth<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
      ...options,
    });
  },

  /**
   * PATCH request
   */
  patch: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> => {
    return fetchWithAuth<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body),
      ...options,
    });
  },

  /**
   * DELETE request
   */
  delete: <T>(endpoint: string, options?: RequestInit): Promise<T> => {
    return fetchWithAuth<T>(endpoint, {
      method: 'DELETE',
      ...options,
    });
  },
};
