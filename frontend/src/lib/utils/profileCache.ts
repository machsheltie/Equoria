/**
 * The profile cache after a change that decides which page the player may open (Equoria-8czo4).
 *
 * A profile read asked for before the change can answer after it. Its old answer must not
 * undo the change: the guards would send her back to a page she has finished with.
 */

import type { QueryClient } from '@tanstack/react-query';
import type { User } from '@/hooks/useAuth';

const profile = { queryKey: ['profile'], exact: true };

/**
 * Drop every profile read under way; resolves to whether there was one. Whoever drops a
 * read asks for the profile again. No read is under way when this resolves: one that was
 * answered already cannot be cancelled, so it is waited for, and one started meanwhile
 * is dropped too.
 */
export async function dropProfileReads(queryClient: QueryClient): Promise<boolean> {
  let dropped = false;
  while (queryClient.isFetching(profile) > 0) {
    dropped = true;
    await queryClient.cancelQueries(profile);
  }
  return dropped;
}

/**
 * Put what the server answered to a change into the cached profile, for good. Resolves
 * once the page knows it, so the next page's guards see it; false, with nothing written,
 * when `stillWanted` says the player it belongs to is gone.
 */
export async function commitProfile(
  queryClient: QueryClient,
  change: Partial<User>,
  stillWanted: () => boolean = () => true
): Promise<boolean> {
  const dropped = await dropProfileReads(queryClient);
  const wanted = stillWanted();
  if (wanted) {
    queryClient.setQueryData<{ user: User } | undefined>(profile.queryKey, (old) =>
      old?.user ? { ...old, user: { ...old.user, ...change } } : old
    );
  }
  if (dropped) void queryClient.invalidateQueries(profile);
  // The cache tells the page on a timer: without this wait the next page sees the old profile.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return wanted;
}
