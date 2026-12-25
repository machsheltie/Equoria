/** What the players' shelf and its sell counter share (Equoria-8o83w.3). */

import type { MouseEvent } from 'react';
import type { ShelfAction } from '@/hooks/api/useShopShelves';

/** Starts an action from a button. `done` is said aloud once it has gone through. */
export type ShelfPress = (
  _event: MouseEvent<HTMLButtonElement>,
  _action: ShelfAction,
  _done: string
) => void;

export const inEq = (price: number) => `${price.toLocaleString('en-US')} EQ`;

/** What a good does in a show, or that it does nothing yet. */
export const effectOf = ({ bonus, comingSoon }: { bonus?: string; comingSoon?: boolean }) =>
  bonus ?? (comingSoon ? 'Coming soon to shows' : null);
