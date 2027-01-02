import type { KeyboardEvent } from 'react';

/**
 * For a button that keeps the focus while it acts: an Enter held down repeats, and each repeat
 * would press it again once the answer is back. Other held keys, Tab among them, go on working
 * (Equoria-r4j5y).
 */
export const ignoreHeldEnter = (event: KeyboardEvent) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
};
