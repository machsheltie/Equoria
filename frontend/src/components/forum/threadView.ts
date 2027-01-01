/**
 * Where a thread opens (Equoria-1g867): `?post=72` starts at that post and `?at=newest` at the
 * newest replies. A link may carry the post in its router state instead, `{ postId }`, and keep
 * the thread's own address; what the address says wins.
 */

import type { ThreadView } from '@/lib/api/forum';

const largestId = 2_147_483_647;

/** A post's id, or undefined when `value` is not one. */
export function postIdFrom(value: unknown): number | undefined {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= largestId
    ? id
    : undefined;
}

const fieldOf = (state: unknown, field: string): unknown =>
  typeof state === 'object' && state !== null
    ? (state as Record<string, unknown>)[field]
    : undefined;

/** What a link inside the thread page asks the page to put the keyboard on, once it opens. */
export type PlaceState = { placeOn: 'first' | number };

export function placeFrom(state: unknown): 'first' | number | undefined {
  const place = fieldOf(state, 'placeOn');
  return place === 'first' ? place : postIdFrom(place);
}

export function threadViewFrom(search: string, state: unknown): ThreadView {
  const query = new URLSearchParams(search);
  const addressed = postIdFrom(query.get('post'));
  if (addressed !== undefined) return { post: addressed };
  if (query.get('at') === 'newest') return { at: 'newest' };
  const carried = postIdFrom(fieldOf(state, 'postId'));
  return carried === undefined ? {} : { post: carried };
}
