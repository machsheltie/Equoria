/**
 * Pressing before the redraw, and a request held open until the test answers it, for the
 * one press, one payment tests (Equoria-4ixyu.6).
 */

import { act, fireEvent } from '@testing-library/react';
import { delay, http } from 'msw';

/** The first POST to `url` gets `first`, held until `answer`; later ones get `later` at once. */
export function holdFirstPost(url: string, first: () => Response, later: () => Response) {
  const bodies: unknown[] = [];
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const handler = http.post(url, async ({ request }) => {
    bodies.push(await request.json());
    if (bodies.length > 1) return later();
    await answered;
    return first();
  });
  return { handler, bodies, posts: () => bodies.length, answer: () => answer() };
}

/** Presses the button that many times, all before React can redraw. */
export const pressAtOnce = (button: HTMLElement, times = 1) =>
  act(() => {
    for (let press = 0; press < times; press += 1) fireEvent.click(button);
  });

/** Lets a request that should not have been made reach the server. */
export const settle = () => act(() => delay(50));
