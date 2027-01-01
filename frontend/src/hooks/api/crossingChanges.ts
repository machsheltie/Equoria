/**
 * Changes of one kind whose requests are under way together (Equoria-kf1bx).
 *
 * Their answers come in any order, and the server may have carried them out in either. So
 * no single answer says what it holds: the page keeps the latest choice while another
 * answer is waited for, and a read that begins after the last one has the final word.
 */

import type { Mutation, QueryClient, QueryKey } from '@tanstack/react-query';

export interface Press<Choice = unknown> {
  choice: Choice;
  state: 'waiting' | 'done' | 'failed';
  /** This press and those it crosses, oldest first. */
  all: Press<Choice>[];
}

const isOpen = ({ all }: Press) => all.some(({ state }) => state === 'waiting');

/** By mutation: a cleared client (another player signs in) forgets what it waited for. */
const presses = new WeakMap<Mutation, Press>();

/** Call first in `onMutate`, before anything is waited for. */
export function pressed<Choice>(
  queryClient: QueryClient,
  mutationKey: QueryKey,
  choice: Choice
): Press<Choice> {
  const pending = queryClient.getMutationCache().findAll({ mutationKey, status: 'pending' });
  const open = pending.map((mutation) => presses.get(mutation)).find((p) => p && isOpen(p));
  const press: Press<Choice> = {
    choice,
    state: 'waiting',
    all: (open?.all ?? []) as Press<Choice>[],
  };
  press.all.push(press);
  // The newest one pending is this press's own.
  presses.set(pending[pending.length - 1], press);
  return press;
}

/** Notes the answer to a press. True when no other is waited for. */
export function isLastAnswer(press: Press, error: unknown): boolean {
  press.state = error ? 'failed' : 'done';
  return !isOpen(press);
}
