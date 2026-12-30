/**
 * The game month, 'YYYY-MM' on the Eastern clock, kept right on a page left open over the 1st
 * (Equoria-yaagy.5). A month begins on the hour, so the clock is read again every hour, and
 * when a sleeping screen wakes.
 */
import { useEffect, useState } from 'react';
import { gameDateKey } from '@/lib/gameTime';

const hour = 3_600_000;
const monthNow = () => gameDateKey(Date.now()).slice(0, 7);

export function useGameMonth(): string {
  const [month, setMonth] = useState(monthNow);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const look = () => setMonth(monthNow());
    const waitForTheHour = () => {
      timer = setTimeout(
        () => {
          look();
          waitForTheHour();
        },
        hour - (Date.now() % hour) + 250
      );
    };
    waitForTheHour();
    document.addEventListener('visibilitychange', look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  return month;
}
