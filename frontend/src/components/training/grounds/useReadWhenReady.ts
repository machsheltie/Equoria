/**
 * A horse whose week ends while the page is open is read again then (Equoria-dcpyc.12). Give
 * the next dates of the horses on screen; `onDue` is told just before the read.
 *
 * The player's clock can be ahead of the server's: a horse read then is still trained. While
 * its date is past and still given, it is read again after a pause, each longer than the last.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';
import { dayMs } from './words';

/** Past the instant itself, so the server's clock has reached it too. */
const marginMs = 1000;
/** The shortest pause before a horse whose date is past is read again. */
const againMs = 2000;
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
    if (!dates) return undefined;
    const now = Date.now();
    const pauses = dates.split(',').map((date) => {
      const left = Number(date) - now;
      return left > 0 ? left + marginMs : Math.max(againMs, -left);
    });
    const timer = setTimeout(
      () => {
        due.current?.();
        refreshWhoCanTrain(queryClient);
        setFired((count) => count + 1);
      },
      Math.min(...pauses, longestTimerMs)
    );
    return () => clearTimeout(timer);
  }, [dates, fired, queryClient]);
}

/** Draws again each time the days left until `instant` become one fewer. */
export function useDaysLeft(instant: string | null) {
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    const left = Date.parse(instant ?? '') - Date.now();
    if (!(left > dayMs)) return undefined; // the last day, or no date
    const timer = setTimeout(() => setPassed((count) => count + 1), (left % dayMs) + marginMs);
    return () => clearTimeout(timer);
  }, [instant, passed]);
}
