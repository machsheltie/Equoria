/**
 * Payments that went through while no form was there to hear it (Equoria-4ixyu.6).
 *
 * A form closes itself when its payment succeeds. A form left before that never hears the
 * answer, so the next one opened must say what was paid for and not offer it again. The
 * mutation cache holds that answer: a payment is taken out of it once a player has seen it.
 * The mutation needs `gcTime: Infinity`, or the cache forgets it five minutes after the form
 * was left.
 */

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
