/**
 * The one moment every piece of the stable page counts its days from
 * (Equoria-7ho8q.6.13). Each move draws every card again, so it moves only when a card
 * can say something else: at the game's midnight, when a horse's rest ends, with new
 * answers from the server, and when the player comes back to the page.
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { horseQueryKeys } from '@/hooks/api/useHorses';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';
import type { HorseListItemDto } from '@/lib/api-client';
import type { TrainableHorse } from '@/lib/api/types';
import { gameDayIndex, nextGameMidnight } from '@/lib/gameTime';

type Horses = HorseListItemDto[] | undefined;
type Trainable = TrainableHorse[] | undefined;

const minuteMs = 60_000;

/** The first moment after `now` at which a card can say something else. */
function nextTurn(horses: Horses, trainable: Trainable, now: number): number {
  const rests = [
    ...(horses ?? []).map((horse) => horse.trainingCooldown),
    ...(trainable ?? []).map((row) => row.nextEligibleAt),
  ];
  let next = nextGameMidnight(now);
  for (const rest of rests) {
    const ends = rest ? new Date(rest).getTime() : NaN;
    if (ends > now && ends < next) next = ends;
  }
  return next;
}

export function useStableClock(horses: Horses, trainable: Trainable): number {
  const queries = useQueryClient();
  const [now, setNow] = useState(() => Date.now());

  // An answer can tell of something later than the last move: a mare just bred.
  useEffect(() => setNow(Date.now()), [horses, trainable]);

  useEffect(() => {
    const turn = nextTurn(horses, trainable, now);
    let timer = 0;
    // A timer can wake a little early: then it waits for the rest.
    const wait = () => {
      const left = turn - Date.now();
      if (left <= 0) setNow(Date.now());
      else timer = window.setTimeout(wait, left);
    };
    wait();
    return () => window.clearTimeout(timer);
  }, [horses, trainable, now]);

  // No timer wakes while the computer sleeps.
  useEffect(() => {
    const comeBack = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', comeBack);
    window.addEventListener('pageshow', comeBack);
    return () => {
      document.removeEventListener('visibilitychange', comeBack);
      window.removeEventListener('pageshow', comeBack);
    };
  }, []);

  // A new game day: ages, and with them who can train, come from the server.
  const day = gameDayIndex(now);
  const readOn = useRef(day);
  useEffect(() => {
    if (day === readOn.current) return;
    readOn.current = day;
    void queries.invalidateQueries({ queryKey: horseQueryKeys.all });
    refreshWhoCanTrain(queries);
  }, [day, queries]);

  return now;
}

/** The same moment, moving on by the minute while `isRunning`. */
export function useMinuteClock(now: number, isRunning: boolean): number {
  const [minute, setMinute] = useState(now);
  useEffect(() => {
    if (!isRunning) return undefined;
    const move = () => setMinute(Date.now());
    move();
    const timer = window.setInterval(move, minuteMs);
    return () => window.clearInterval(timer);
  }, [isRunning]);
  return isRunning ? Math.max(now, minute) : now;
}
