/**
 * Sending one press of a button that costs EQ with its key (pressKey.ts): the Leathersmith
 * (useCrafting.ts), and the Horse Trader, Tack Shop and Feed Shop (Equoria-vnu9z).
 */

import type { QueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/lib/http/types';
import { playerOnPage } from '@/lib/keptPage';
import { isPressKeyFromBefore, pressKeyFor, settlePressKey } from './pressKey';

/** No answer of the shop itself. */
export const isWithoutAnswer = ({ statusCode }: ApiError) =>
  !statusCode || [408, 502, 504].includes(statusCode);

/**
 * The shop's answer never came, so the press may have been done all the same. Not one that
 * never reached the shop (`notDone`): that simply failed (Equoria-decsn).
 */
const answerWasLost = (error: ApiError) => isWithoutAnswer(error) && !error.notDone;

/** The key of one button (pressKey.ts), for the player who pressed it. */
export interface PressKey {
  isFromBefore: (_player: string | null) => boolean;
  take: (_player: string | null) => string;
  settle: (_player: string | null) => void;
}

/** The key of the button that does `press`, for example `craft:basic-halter`. */
export const pressKeyOf = (press: string): PressKey => ({
  isFromBefore: (player) => isPressKeyFromBefore(press, player),
  take: (player) => pressKeyFor(press, player),
  settle: (player) => settlePressKey(press, player),
});

interface Press<Answer> {
  key: PressKey;
  send: (_requestKey: string) => Promise<Answer>;
  /** Whether the answer is of a press that the counts on the page already showed. */
  wasInView: (_answer: Answer) => boolean;
  /** What to do when no answer came; without it the press fails. */
  whenLost?: (_sendAgain: () => Promise<Answer>, _error: ApiError) => Promise<Answer>;
}

/**
 * Send one press with its key, and settle the key once the shop says it is done.
 *
 * A key kept from before the page was loaded may name a press that was done back then. When
 * the page already showed what that one did, the player has now pressed for another: it is
 * sent once more, with a key of its own (Equoria-lfmj1). Only after an answer that came at
 * once: after a lost one, the press that was done can also be this one, and a retry within
 * one page load is never charged twice.
 */
export async function sendPress<Answer>({ key, send, wasInView, whenLost }: Press<Answer>) {
  const player = playerOnPage();
  const isFromBefore = key.isFromBefore(player);
  const sendOnce = async () => {
    const requestKey = key.take(player);
    let wasLost = false;
    const answer = await send(requestKey).catch((error: ApiError) => {
      if (!whenLost || !answerWasLost(error)) throw error;
      wasLost = true;
      return whenLost(() => send(requestKey), error);
    });
    key.settle(player);
    return { answer, wasLost };
  };
  const { answer, wasLost } = await sendOnce();
  if (!isFromBefore || wasLost || !wasInView(answer)) return answer;
  return (await sendOnce()).answer;
}

/**
 * For a shop whose repeat says so (`repeated`) and gives the balance of now: the page already
 * showed that purchase when the balance it showed at the press is that same balance. Call at
 * the press, before sending.
 */
export function paidPurchaseWasShown(queryClient: QueryClient) {
  const shown = queryClient.getQueryData<{ user?: { money?: number } }>(['profile'])?.user?.money;
  return (repeated: boolean | undefined, moneyNow: number): boolean =>
    repeated === true && moneyNow === shown;
}
