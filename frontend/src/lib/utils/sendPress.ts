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

/**
 * The shop itself refused the press. A 429 comes from the limiter and a 5xx from a server in
 * trouble: both only ask the player to try again, so they say nothing of what was bought.
 */
const wasRefused = (error: ApiError) =>
  !isWithoutAnswer(error) && !error.notDone && error.statusCode !== 429 && error.statusCode < 500;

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

/** A purchase whose answer did not come: its key may be of one the shop has charged. */
interface UnansweredPurchase {
  dropKeyIfOver: () => void;
  stopWatching: () => void;
}

/** By button and player. */
const unansweredPurchases = new Map<string, UnansweredPurchase>();

const dropKeysThatAreOver = () =>
  unansweredPurchases.forEach(({ dropKeyIfOver }) => dropKeyIfOver());

/**
 * The buttons the open shop page stands at, oldest purchase first: those it is running, and
 * those that failed and have no newer purchase answered. Undefined while no shop is open.
 */
let pressesOnPage: Set<string> | undefined;

/** Call when a shop page opens (useOpenShopPage.ts). Gives what to call when it closes. */
export function openShopPage(): () => void {
  const presses = new Set<string>();
  pressesOnPage = presses;
  return () => {
    if (pressesOnPage === presses) pressesOnPage = undefined;
    dropKeysThatAreOver();
  };
}

/** The shop answered `press`, so the page no longer stands at the purchases older than it. */
function leaveOlderPresses(press: string): void {
  if (!pressesOnPage?.has(press)) return;
  for (const older of pressesOnPage) {
    if (older === press) break;
    pressesOnPage.delete(older);
  }
  dropKeysThatAreOver();
}

/** The balance on the page, when it is this player's. */
function moneyShown(queryClient: QueryClient, player: string | null): number | undefined {
  const user = queryClient.getQueryData<{ user?: { id?: string | number; money?: number } }>([
    'profile',
  ])?.user;
  return player === null || String(user?.id) === player ? user?.money : undefined;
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
 * a lost answer is not charged again, and a key never swallows a later purchase.
 *
 * While the page shows that the press failed, the same button is the same press, whatever
 * balance was read meanwhile: the page reads it by itself when the connection is back, and
 * still says to try again. The key is dropped once that failure is gone (the player left the
 * shop, or the shop answered a newer purchase) and the balance is another one than at the last
 * press of it. The same balance says nothing new: that press was not done, or not yet. A newer
 * purchase without an answer, or with a busy one (429, 5xx), leaves the older key alone: "try
 * again" can mean either of them.
 *
 * The page already showed what a key from before a reload had bought when the balance it
 * showed at the press is the balance of now.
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
  const moneyAtPress = moneyShown(queryClient, player);
  // Not watched while this runs: a key on its way must not be dropped.
  unansweredPurchases.get(name)?.stopWatching();
  // Pressed again, an unanswered purchase keeps its place: it is the same one.
  pressesOnPage?.add(press);
  try {
    const answer = await sendPress({
      key,
      send,
      wasInView: (given) => given.repeated === true && moneyLeft(given) === moneyAtPress,
    });
    leaveOlderPresses(press);
    pressesOnPage?.delete(press);
    return answer;
  } catch (error) {
    const stopListening = queryClient.getQueryCache().subscribe(({ type, query }) => {
      if (type === 'updated' && query.queryKey[0] === 'profile') dropKeyIfOver();
    });
    const stopWatching = () => {
      stopListening();
      unansweredPurchases.delete(name);
    };
    const dropKeyIfOver = () => {
      const money = moneyShown(queryClient, player);
      const isOther = money !== undefined && moneyAtPress !== undefined && money !== moneyAtPress;
      if (pressesOnPage?.has(press) || !isOther) return;
      stopWatching();
      key.settle(player);
    };
    unansweredPurchases.set(name, { dropKeyIfOver, stopWatching });
    dropKeyIfOver();
    if (wasRefused(error as ApiError)) leaveOlderPresses(press);
    throw error;
  }
}
