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

/** What undoes the watch over each unanswered purchase, by button and player. */
const unansweredPurchases = new Map<string, () => void>();

const moneyShown = (queryClient: QueryClient) =>
  queryClient.getQueryData<{ user?: { money?: number } }>(['profile'])?.user?.money;

/**
 * After a purchase without an answer: once the page is told the balance anew, the player can
 * see what became of it, so the next press is another purchase and gets a key of its own.
 * Told anew is another balance put on the page, as a newer purchase does, or a read that was
 * asked for after the loss: one under way by then may be older than the purchase.
 */
function dropKeyOnceBalanceIsTold(
  queryClient: QueryClient,
  name: string,
  player: string | null,
  drop: () => void
): void {
  const moneyAtLoss = moneyShown(queryClient);
  const cache = queryClient.getQueryCache();
  // React Query keeps one promise for each read: it tells a later read from this one.
  const readAtLoss = cache.find({ queryKey: ['profile'], exact: true })?.promise;
  const stop = cache.subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    if (event.query.queryKey[0] !== 'profile') return;
    const told = event.query.state.data as { user?: { id?: string | number } } | null;
    if (player !== null && String(told?.user?.id) !== player) return;
    const isNews = event.action.manual
      ? moneyShown(queryClient) !== moneyAtLoss
      : event.query.promise !== readAtLoss;
    if (!isNews) return;
    stop();
    unansweredPurchases.delete(name);
    drop();
  });
  unansweredPurchases.set(name, stop);
}

interface Purchase<Answer> {
  queryClient: QueryClient;
  /** What the button buys, for example `tack-purchase:saddle-a`. */
  press: string;
  send: (_requestKey: string) => Promise<Answer>;
  moneyLeft: (_answer: Answer) => number;
}

/**
 * Send one press of Buy at a shop whose repeat says so (`repeated`) and gives the balance of
 * now: the Horse Trader, the Tack Shop and the Feed Shop (Equoria-vnu9z). Pressing again after
 * a lost answer is not charged again, and a key never swallows a later purchase. The page
 * already showed what a key from before a reload had bought when the balance it showed at the
 * press is the balance of now.
 */
export async function sendPurchase<Answer extends { repeated?: boolean }>({
  queryClient,
  press,
  send,
  moneyLeft,
}: Purchase<Answer>): Promise<Answer> {
  const key = pressKeyOf(press);
  const player = playerOnPage();
  const name = `${press}:${player}`;
  const moneyAtPress = moneyShown(queryClient);
  unansweredPurchases.get(name)?.();
  unansweredPurchases.delete(name);
  try {
    return await sendPress({
      key,
      send,
      wasInView: (answer) => answer.repeated === true && moneyLeft(answer) === moneyAtPress,
    });
  } catch (error) {
    dropKeyOnceBalanceIsTold(queryClient, name, player, () => key.settle(player));
    throw error;
  }
}
