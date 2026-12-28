/**
 * After a press with no answer or a 5xx (Equoria-sqgjl). The press may have worked, so
 * the lists it changes are out of date, but reading them at once may fail as well and
 * put an error page in place of the popup that shows the message. So while the control
 * that was pressed is on screen they are only marked out of date; once it is gone (the
 * popup closed, the player went home, even before the answer) they are read again.
 */

import { useCallback, useEffect, useRef } from 'react';

/** `active` reads what is on screen now; `none` only marks it out of date. */
export type ReadWhen = 'active' | 'none';

export function useReadOnceGone() {
  const gone = useRef(false);
  const owed = useRef<(() => void) | null>(null);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      owed.current?.();
      owed.current = null;
    };
  }, []);

  return useCallback((read: (_when: ReadWhen) => void) => {
    if (gone.current) {
      read('active');
      return;
    }
    read('none');
    owed.current = () => read('active');
  }, []);
}
