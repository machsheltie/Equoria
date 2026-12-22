/**
 * Holds a player on her page once her sign-in could not be renewed just now
 * (Equoria-zvgzh).
 *
 * The profile query alone cannot say this: asking again drops the error that
 * raised the Try Again card, and the next answer may be a plain dropped
 * connection or a 503, or no answer at all while the device is offline (React
 * Query then waits for the connection). None of those says the sign-in is over.
 * So the hold lasts until the profile arrives, the server refuses the sign-in,
 * or the session ends in another tab.
 *
 * It never starts from a plain profile failure: that first load still goes to
 * /login (Equoria-33ivq).
 */

import { useEffect, useState } from 'react';
import type { ApiError } from '@/lib/http/types';
import { isRenewalUnavailableError, subscribeSessionEnd } from '@/lib/sessionEnd';

/** The server's own no to this sign-in, on the profile request itself. */
const refusedProfileStatuses = [401, 403];

function nextHold(
  held: ApiError | null,
  hasProfile: boolean,
  error: ApiError | null
): ApiError | null {
  if (hasProfile) return null;
  if (!error) return held;
  if (isRenewalUnavailableError(error)) return error;
  if (!held || refusedProfileStatuses.includes(error.statusCode)) return null;
  // The newest cause is the one worth telling the player. A proxy's 404 during a
  // deploy is not: "not found" would read as if her page were gone.
  const isOutage = error.statusCode === 0 || error.statusCode === 429 || error.statusCode >= 500;
  return isOutage ? error : held;
}

/** The error to show on the Try Again card, or null when nothing is held. */
export function useRenewalHold(hasProfile: boolean, error: ApiError | null): ApiError | null {
  const [held, setHeld] = useState<ApiError | null>(null);
  useEffect(() => subscribeSessionEnd(() => setHeld(null)), []);

  // Decided while rendering, so no render in between can redirect to /login.
  const next = nextHold(held, hasProfile, error);
  if (next !== held) setHeld(next);
  return next;
}
