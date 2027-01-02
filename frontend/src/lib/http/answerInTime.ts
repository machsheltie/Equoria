/**
 * A limit on how long a shop waits for an answer, so a connection that goes silent cannot
 * keep it shut (moved out of useClothiers.ts for the players' shelf, Equoria-8o83w.3).
 */

import { onlineManager } from '@tanstack/react-query';
import type { ApiError } from './types';

export const longestWaitMs = 20_000;

/**
 * The error for an answer that did not come in time: to the player, a lost connection. A read
 * that ends in it is not asked again by itself (`waitedInVain`, lib/queryClient.ts).
 */
export const noAnswer: ApiError = {
  message: 'No answer in time',
  status: 'error',
  statusCode: 0,
  waitedInVain: true,
};

/**
 * No answer from the server itself: the connection broke, or something in between gave up
 * waiting. What was asked may have been done all the same (Equoria-aqxv4.6).
 */
export const isAnswerLost = (error: unknown): boolean =>
  [0, 408, 502, 504].includes((error as Partial<ApiError> | undefined)?.statusCode ?? -1);

/**
 * For a press's `.catch`: a 408 is a lost answer like silence, so it is thrown as `noAnswer`
 * and gets its words and its re-reads (Equoria-7tlt5). Anything else is thrown as it came.
 */
export const lostOn408 = (error: unknown): never => {
  throw (error as Partial<ApiError> | undefined)?.statusCode === 408 ? noAnswer : error;
};

/**
 * The answer to `ask`, or `noAnswer` once the longest wait is over. It covers everything the
 * request waits for (its security token, a sign-in renewal), and `signal` stops a request
 * that had not been sent by then from going out later.
 */
export async function answerInTime<T>(ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(noAnswer);
      stop.abort();
    }, longestWaitMs);
  });
  try {
    return await Promise.race([ask(stop.signal), tooLate]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `answerInTime` for a save. One pressed with no connection that then fails to reach anything
 * never left, so its failure is sure (`notDone`) and it is not called "may have been saved"
 * (Equoria-b2nbt). A gateway's answer or a long silence says the request went out, whatever
 * the browser said about the connection.
 */
export async function saveInTime<T>(ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const isOffline = !navigator.onLine || !onlineManager.isOnline();
  try {
    return await answerInTime(ask);
  } catch (error) {
    const { statusCode, waitedInVain } = error as ApiError;
    const neverLeft = isOffline && statusCode === 0 && !waitedInVain;
    throw neverLeft ? ({ ...(error as ApiError), notDone: true } as ApiError) : error;
  }
}
