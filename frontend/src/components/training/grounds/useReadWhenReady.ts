/**
 * A horse whose week ends while the page is open is read again then (Equoria-dcpyc.12). Give
 * the next dates of the horses on screen; `onDue` is told just before the read.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';

/** Past the instant itself, so the server's clock has reached it too. */
const marginMs = 1000;
/** A timer set for longer than this fires at once. */
const longestTimerMs = 2 ** 31 - 1;

export function useReadWhenReady(instants: (string | null)[], onDue?: () => void) {
  const queryClient = useQueryClient();
  const dates = instants
    .map((instant) => Date.parse(instant ?? ''))
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b)
    .join();
  const due = useRef(onDue);
  useLayoutEffect(() => {
    due.current = onDue;
  });
  // Counts the timers that have fired, so the date after gets its own.
  const [fired, setFired] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const next = dates
      .split(',')
      .map(Number)
      .find((time) => time > now);
    if (next === undefined) return undefined;
    const timer = setTimeout(
      () => {
        due.current?.();
        refreshWhoCanTrain(queryClient);
        setFired((count) => count + 1);
      },
      Math.min(next - now + marginMs, longestTimerMs)
    );
    return () => clearTimeout(timer);
  }, [dates, fired, queryClient]);
}
