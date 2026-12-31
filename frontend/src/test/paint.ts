/**
 * Frames, for tests of what counts only once it is painted (useFreshPress). jsdom runs frame
 * callbacks but draws nothing, and has no `document.timeline`; a browser has both.
 */
import { act } from '@testing-library/react';

/** The page draws frames, as in a browser, until what comes back is called. */
export function drawFrames() {
  Object.defineProperty(document, 'timeline', { value: {}, configurable: true });
  return () => void Reflect.deleteProperty(document, 'timeline');
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Waits until what the page holds now has been painted. */
export const painted = () =>
  act(async () => {
    await nextFrame();
    await nextFrame();
    await nextFrame();
  });

/** From now on no frame is drawn, but by `draw`, until `letGo`. */
export function holdFrames() {
  const { requestAnimationFrame: request, cancelAnimationFrame: cancel } = window;
  let waiting = new Map<number, FrameRequestCallback>();
  let last = 0;
  window.requestAnimationFrame = (callback) => {
    last += 1;
    waiting.set(last, callback);
    return last;
  };
  window.cancelAnimationFrame = (id) => void waiting.delete(id);
  return {
    draw() {
      const due = waiting;
      waiting = new Map();
      act(() => due.forEach((callback) => callback(performance.now())));
    },
    waiting: () => waiting.size,
    letGo() {
      window.requestAnimationFrame = request;
      window.cancelAnimationFrame = cancel;
      waiting.forEach((callback) => request(callback));
      waiting = new Map();
    },
  };
}
