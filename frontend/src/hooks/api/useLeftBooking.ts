/**
 * A booking whose stallion left the ring, or whose page was left, before the answer was told
 * (Equoria-aqxv4.7). The Sale Catalog says it then, as it does for purchases (useLeftPurchase).
 */
import { useLayoutEffect, useReducer, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { isRefusal } from '@/lib/http/conflict';
import { breedingRefusal } from '@/pages/horse-detail/stud/studBreeding';
import { nameOf } from './useLeftPurchase';
import { isBooking, takeLeftBookings, type BreedingKind } from './useStuds';

export interface LeftBookings {
  done?: string;
  trouble?: string;
}

/** Said beside another horse's Buy, so the stallion is always named: "try again" is about him. */
function refusalAwayFromHim(error: ApiError, name: string, kind: BreedingKind): string {
  if (!isRefusal(error)) {
    return `No answer came about the breeding to ${name}. Look at your mare to see if it went through.`;
  }
  const words = breedingRefusal(error, name, kind);
  return words.includes(name) ? words : `The breeding to ${name} did not go ahead. ${words}`;
}

/** Each answer once, and its words until the next booking is sent. */
export function useLeftBooking(inRing: number | undefined): LeftBookings {
  const client = useQueryClient();
  const [told, setTold] = useState<{ words: string; isDone: boolean }[]>([]);
  const [looks, lookAgain] = useReducer((times: number) => times + 1, 0);

  useLayoutEffect(
    () =>
      client.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated' || !isBooking(event.mutation)) return;
        if (event.action.type === 'pending') setTold([]);
        else if (event.mutation.state.status !== 'pending') lookAgain();
      }),
    [client]
  );

  // Another horse in the ring, the page opened, or an answer came.
  useLayoutEffect(() => {
    const left = takeLeftBookings(client, inRing).map(({ sent, error }) => ({
      isDone: !error,
      words: error
        ? refusalAwayFromHim(error, nameOf(client, sent.sireId), sent.kind)
        : sent.doneLine,
    }));
    if (left.length > 0) setTold((before) => [...before, ...left]);
  }, [client, inRing, looks]);

  const wordsOf = (isDone: boolean) =>
    told
      .filter((each) => each.isDone === isDone)
      .map(({ words }) => words)
      .join(' ') || undefined;
  return { done: wordsOf(true), trouble: wordsOf(false) };
}
