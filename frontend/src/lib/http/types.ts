/**
 * HTTP transport types for the Equoria API client.
 *
 * These describe the wire-level error and envelope shapes used by the
 * transport layer (`./apiClient`). They are intentionally separate from
 * domain response types, which live with their domain clients.
 */

/** Canonical error shape thrown by the transport on any non-2xx / network failure. */
export interface ApiError {
  message: string;
  status: string;
  statusCode: number;
  retryAfter?: number; // Seconds to wait before retrying (for 429)
  /**
   * The server's machine-readable refusal code when its error body carries one
   * (e.g. `staffCheckinRequired`). For branching only; never shown to players.
   */
  code?: string;
  /** When a player may be asked again (ISO), on the friendAskWait refusal. Shown only as a date. */
  canAskAt?: string;
  /** The day a freeze ends (ISO), on the accountFrozen refusal. Shown only as a formatted date. */
  until?: string;
  /**
   * True only on the 401 the transport throws after the refresh-token attempt
   * FAILED — the session is dead, not merely an expired access token
   * (Equoria-bvddn.29). A 401 that survives a successful refresh, or a 401 from
   * a pre-session endpoint (login), never carries this flag.
   */
  sessionExpired?: boolean;
  /**
   * True only when the access token had run out and the renewal could not be
   * done just now: a dropped connection, a rate limit or a server fault
   * (Equoria-zvgzh). The player is still signed in and the next request tries
   * again. `statusCode` is that cause (0, 429 or 5xx), never 401.
   */
  renewalUnavailable?: boolean;
  /**
   * True only when a wait with a time limit ran out, with `statusCode` 0: for a sign-in
   * renewal or the CSRF token, which all requests share, or for a request that limits its
   * own wait (answerInTime.ts) (Equoria-decsn). She has waited long enough: a read is not
   * asked again by itself, only when she asks.
   */
  waitedInVain?: boolean;
  /**
   * True when the server certainly did nothing for this request, whatever `statusCode`
   * says (Equoria-decsn): it was never sent, or was only refused for want of a renewed
   * sign-in. A `statusCode` 0 without it leaves open whether the action was done.
   */
  notDone?: boolean;
  /**
   * True only on the 403 that says staff banned or froze the signed-in account
   * itself (Equoria-zvgzh): the sign-in is over. Any other 403 is about that one
   * request, and a refused log-in is about the account named in the form.
   */
  accountRefused?: boolean;
  /**
   * Set by the profile read (hooks/useAuth.ts), not by the transport: the sign-in is
   * over, and this browser still named a player when she opened the page. So the login
   * page tells her she was signed out (Equoria-0rp5v). A visitor's refusal has no mark.
   */
  wasSignedIn?: boolean;
  /**
   * The limit a refusal ran into: how many the player may hold (rosterCapReached), or
   * how many horses one rider or groom takes. Shown only as a number.
   */
  maxAllowed?: number;
}

/**
 * How a sign-in renewal ended (Equoria-zvgzh). `refused` is the server saying
 * the sign-in is over; `unavailable` says nothing about the sign-in, only that
 * it could not be renewed just now, and carries the error for that one request.
 */
export type RenewalOutcome =
  | { state: 'renewed' }
  | { state: 'refused' }
  | { state: 'unavailable'; error: ApiError };

/**
 * Canonical success envelope returned by the backend.
 *
 * The canonical envelope is `{ success: true, message, data }`. The legacy
 * `{ status: 'success', ... }` shape was retired from authController in
 * Equoria-1i70; both are kept optional here for backward-compat while any
 * straggling endpoints get migrated.
 */
export interface ApiResponse<T> {
  success?: boolean;
  status?: string;
  message?: string;
  data?: T;
}
