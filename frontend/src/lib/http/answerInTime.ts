/**
 * A limit on how long a shop waits for an answer, so a connection that goes silent cannot
 * keep it shut (moved out of useClothiers.ts for the players' shelf, Equoria-8o83w.3).
 */

import type { ApiError } from './types';

export const longestWaitMs = 20_000;

/** The error for an answer that did not come in time: to the player, a lost connection. */
export const noAnswer: ApiError = { message: 'No answer in time', status: 'error', statusCode: 0 };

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
