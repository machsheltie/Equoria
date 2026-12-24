/**
 * Holds a player on her page once her sign-in could not be renewed (Equoria-zvgzh)
 * or her profile could not be read (Equoria-33ivq) just now.
 *
 * The profile query alone cannot say this: asking again drops the error that
 * raised the Try Again card, and the next answer may be a plain dropped
 * connection or a 503, or no answer at all while the device is offline (React
 * Query then waits for the connection). None of those says the sign-in is over.
 * So the hold lasts until the profile arrives, the server refuses the sign-in,
 * or the session ends in another tab.
 *
 * An outage at the first load starts it too (owner ruling Q-DESK-1087), also for a
 * visitor nobody has recognized yet: the card shows nothing of the game. Not after
 * a sign-in that ended in this tab: she is out until a profile arrives again.
 */

import { useEffect, useState } from 'react';
import type { ApiError } from '@/lib/http/types';
import { isRenewalUnavailableError, subscribeSessionEnd } from '@/lib/sessionEnd';

/** The server's own no to this sign-in, on the profile request itself. */
const refusedProfileStatuses = [401, 403];

function nextHold(
  held: ApiError | null,
  ended: boolean,
  hasProfile: boolean,
  error: ApiError | null
): ApiError | null {
  if (hasProfile) return null;
  if (!error) return held;
  if (isRenewalUnavailableError(error)) return error;
  // The newest cause is the one worth telling the player.
  const isOutage = error.statusCode === 0 || error.statusCode === 429 || error.statusCode >= 500;
  if (isOutage) return held || !ended ? error : null;
  // A proxy's 404 during a deploy keeps the cause already shown: "not found" would
  // read as if her page were gone.
  return refusedProfileStatuses.includes(error.statusCode) ? null : held;
}

/** The error to show on the Try Again card, or null when nothing is held. */
export function useRenewalHold(hasProfile: boolean, error: ApiError | null): ApiError | null {
  const [held, setHeld] = useState<ApiError | null>(null);
  const [ended, setEnded] = useState(false);
  useEffect(
    () =>
      subscribeSessionEnd(() => {
        setHeld(null);
        setEnded(true);
      }),
    []
  );
  if (hasProfile && ended) setEnded(false);

  // Decided while rendering, so no render in between can redirect to /login.
  const next = nextHold(held, ended, hasProfile, error);
  if (next !== held) setHeld(next);
  return next;
}
