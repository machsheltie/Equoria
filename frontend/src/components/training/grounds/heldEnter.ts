import type { KeyboardEvent } from 'react';

/**
 * An Enter still held presses nothing again: "Show more horses" gives its focus to the first
 * new horse, which the next repeat of the key would open (Equoria-dcpyc.12).
 */
export function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
