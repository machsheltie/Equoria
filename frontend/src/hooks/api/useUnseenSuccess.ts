/**
 * Payments that went through while no form was there to hear it (Equoria-4ixyu.6).
 *
 * A form closes itself when its payment succeeds. A form left before that never hears the
 * answer, so the next one opened must say what was paid for and not offer it again. The
 * mutation cache holds that answer: a payment is taken out of it once a player has seen it.
 * The mutation needs `gcTime: Infinity`, or the cache forgets it five minutes after the form
 * was left.
 *
 * A refusal or a lost answer is heard the same way (Equoria-6ntwu): the next form opened reads
 * it from the cache. Once a form has drawn it, it is taken out on the next press or when the
 * form is closed. One not yet drawn stays, even when its form is closed over it.
 */

import { useLayoutEffect } from 'react';
import { useQueryClient, type MutationKey, type QueryClient } from '@tanstack/react-query';
import { useMutationCacheNow } from './useMutatingNow';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** `nameOf` gives the name of what a payment was for, or null where it is not this form's. */
export function useUnseenSuccess<Sent>(
  mutationKey: MutationKey,
  nameOf: (sent: Sent) => string | null
) {
  const queryClient = useQueryClient();
  const cache = queryClient.getMutationCache();

  const read = (client: QueryClient) =>
    client
      .getMutationCache()
      .findAll({ mutationKey, status: 'success' })
      .flatMap((mutation) => {
        const name = nameOf(mutation.state.variables as Sent);
        return name === null ? [] : [{ id: mutation.mutationId, name }];
      });
  // As text, so an unchanged answer compares as equal.
  const shown = JSON.parse(
    useMutationCacheNow((client) => JSON.stringify(read(client)))
  ) as ReturnType<typeof read>;

  return {
    unseen: shown,
    /** Asked of the cache, not the last render. */
    isUnseen: (name: string) => read(queryClient).some((paid) => sameName(paid.name, name)),
    /** The player has seen what is shown, and the end of `sent` when this form sent it. */
    markSeen: (sent?: Sent) => {
      cache
        .findAll({ mutationKey, status: 'success' })
        .filter(
          ({ mutationId, state }) =>
            (sent !== undefined && state.variables === sent) ||
            shown.some(({ id }) => id === mutationId)
        )
        .forEach((mutation) => cache.remove(mutation));
    },
  };
}

/** Failed payments a form has drawn: each by itself, whichever client's cache holds it. */
const drawnRefusals = new WeakSet<object>();

/**
 * Forgets the failed payments this form has drawn: the player has pressed again, or closed
 * the form. The cache holds an answer before the form is drawn again, so not all it holds
 * has been seen.
 */
export function forgetRefusal<Sent>(
  client: QueryClient,
  mutationKey: MutationKey,
  isMine: (sent: Sent) => boolean = () => true
) {
  const cache = client.getMutationCache();
  cache
    .findAll({ mutationKey, status: 'error' })
    .filter((mutation) => drawnRefusals.has(mutation) && isMine(mutation.state.variables as Sent))
    .forEach((mutation) => cache.remove(mutation));
}

/**
 * Why this form's newest payment failed, whichever form sent it, or null. A newer payment,
 * running or made, hides an older refusal.
 */
export function useUnseenRefusal<Sent>(
  mutationKey: MutationKey,
  isMine: (sent: Sent) => boolean = () => true
) {
  const queryClient = useQueryClient();

  const newestFailed = (client: QueryClient) => {
    const mine = client
      .getMutationCache()
      .findAll({ mutationKey })
      // A payment just built is not yet told what it pays for.
      .filter(({ state }) => state.variables !== undefined && isMine(state.variables as Sent));
    const newest = mine[mine.length - 1];
    return newest?.state.status === 'error' ? newest : undefined;
  };
  // Drawn again when another payment is the failed one, or none is.
  useMutationCacheNow((client) => String(newestFailed(client)?.mutationId ?? ''));

  const drawn = newestFailed(queryClient);
  // Noted when the line is on the page, not while drawing: React may throw a drawing away.
  useLayoutEffect(() => {
    if (drawn) drawnRefusals.add(drawn);
  }, [drawn]);

  return {
    refusal: drawn?.state.error ?? null,
    forget: () => forgetRefusal(queryClient, mutationKey, isMine),
  };
}
