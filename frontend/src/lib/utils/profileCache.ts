/**
 * The profile cache after a change that decides which page the player may open (Equoria-8czo4).
 *
 * A profile read asked for before the change can answer after it. Its old answer must not
 * undo the change: the guards would send her back to a page she has finished with.
 */

import { replaceEqualDeep, type QueryClient } from '@tanstack/react-query';
import type { User } from '@/hooks/useAuth';
import { answerInTime, noAnswer } from '@/lib/http/answerInTime';
import { isSignInOverError } from '@/lib/sessionEnd';

const profile = { queryKey: ['profile'], exact: true };
/** The same, for a page that looks at the cached profile itself. */
export { profile as profileQuery };

type Profile = { user?: User } | undefined;

/** How long a press waits for a read already on its way before it sends its own. */
const longestJoinMs = 3000;

/**
 * The one rule for everything written to the cached profile, a read or a patch alike
 * (Equoria-gjkrh): how far a player is with the wizard, the welcome note and the tour only
 * goes forward, as it does on the server. So answers may arrive in any order. It is one
 * player's own: another player's profile, or the first one after a sign-in or a reload,
 * is taken as the server says it.
 */
export function keepProgress(known: unknown, answer: unknown): unknown {
  const before = (known as Profile)?.user;
  const now = (answer as Profile)?.user;
  if (!before || !now || before.id !== now.id) return replaceEqualDeep(known, answer);
  const ahead: Partial<User> = {};
  if (before.completedOnboarding) ahead.completedOnboarding = true;
  if (before.welcomeSeen) ahead.welcomeSeen = true;
  if ((before.onboardingStep ?? 0) > (now.onboardingStep ?? 0)) {
    ahead.onboardingStep = before.onboardingStep;
  }
  return replaceEqualDeep(known, { ...(answer as object), user: { ...now, ...ahead } });
}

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

/** How many profile pages are open. */
const openPages = new WeakMap<QueryClient, number>();

/**
 * A profile page says it is open (Equoria-8hdvd); call the result when it closes. While one
 * is, a save with no answer reads the profile at once, wherever it was sent from: the page
 * that sent it may be gone by then.
 */
export function profilePageOpened(queryClient: QueryClient): () => void {
  const count = (by: number) => openPages.set(queryClient, (openPages.get(queryClient) ?? 0) + by);
  count(1);
  return () => void count(-1);
}

/**
 * A save of the profile that got no answer (Equoria-b2nbt): the server may still have kept
 * it, so what was read before is no longer sure and is read again at the next chance. A read
 * under way may be from before the save: it is dropped and asked again at once.
 */
export async function markProfileUnsure(queryClient: QueryClient): Promise<void> {
  const dropped = await dropProfileReads(queryClient);
  void queryClient.invalidateQueries({
    queryKey: profile.queryKey,
    refetchType: dropped ? 'active' : 'none',
  });
  void queryClient.invalidateQueries({
    queryKey: ['users', 'publicProfile'],
    refetchType: 'none',
  });
  if (openPages.get(queryClient)) void readForOpenPage(queryClient);
}

/**
 * Read the profile for an open page, so it does not stand behind the server; a reading
 * already asked for is enough. The save may still land after it, so the profile stays
 * unsure until the next one.
 */
async function readForOpenPage(queryClient: QueryClient): Promise<void> {
  await queryClient.refetchQueries(profile, { cancelRefetch: false });
  void queryClient.invalidateQueries({ ...profile, refetchType: 'none' });
}

const savesSent = new WeakMap<QueryClient, number>();

/**
 * Counts a save of the profile as it is sent (Equoria-b2nbt). Call the result once its answer
 * is in the cache: if another save was sent after this one, the answer may be the older of the
 * two and have come last, so the profile is read again.
 */
export function countProfileSave(queryClient: QueryClient): () => void {
  const mine = (savesSent.get(queryClient) ?? 0) + 1;
  savesSent.set(queryClient, mine);
  return () => {
    if (savesSent.get(queryClient) !== mine) void queryClient.invalidateQueries(profile);
  };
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

/**
 * For a press that goes on only as far as the player has come (Equoria-gjkrh). As progress
 * only goes forward, an answer that says she `isThere` is good however old it is. One that
 * does not say so decides only if it was asked for after the press. A read already on its way
 * may be a silent one, so it is waited for only shortly. Resolves once the page knows the
 * answer, or the server says the sign-in is over. Rejects with the reason when it did not
 * come: she then stays where she is, as the page knows only the old one.
 */
export async function askWhetherThere(
  queryClient: QueryClient,
  isThere: (user: User) => boolean
): Promise<void> {
  const known = () => {
    const user = queryClient.getQueryData<Profile>(profile.queryKey)?.user;
    return user !== undefined && isThere(user);
  };
  if (known()) return;
  const answersSoFar = () => queryClient.getQueryState(profile.queryKey)?.dataUpdateCount;
  let answersBefore: number | undefined;
  // React Query keeps one promise for each read: it tells this press's read from a later one.
  const readUnderWay = () => queryClient.getQueryCache().find(profile)?.promise;
  let ownRead: ReturnType<typeof readUnderWay>;
  try {
    await answerInTime(async () => {
      if (queryClient.isFetching(profile) > 0) {
        await Promise.race([
          queryClient.refetchQueries(profile, { cancelRefetch: false }),
          new Promise((resolve) => setTimeout(resolve, longestJoinMs)),
        ]);
        if (known()) return;
      }
      await dropProfileReads(queryClient);
      answersBefore = answersSoFar();
      const answered = queryClient.refetchQueries(profile);
      ownRead = readUnderWay();
      await answered;
    });
  } catch (silence) {
    // Dropped, so that the next press and the rest of the page ask anew. A page still without
    // a profile would take her for signed out, so there it is asked for at once. A younger
    // read, which another part of the page has started since, is left alone.
    if (ownRead && readUnderWay() === ownRead) {
      await dropProfileReads(queryClient);
      const hasProfile = queryClient.getQueryData(profile.queryKey) !== undefined;
      void queryClient.invalidateQueries({
        ...profile,
        refetchType: hasProfile ? 'none' : 'active',
      });
    }
    throw silence;
  }
  if (!known()) {
    // `refetchQueries` ends the same way for a read that failed, waits for the connection, or
    // was dropped by another part of the page. With no profile left she is signed out.
    const { fetchStatus, error, data } = queryClient.getQueryState(profile.queryKey) ?? {};
    if (fetchStatus === 'paused') throw noAnswer;
    if (error && !isSignInOverError(error)) throw error;
    if (!error && data && answersSoFar() === answersBefore) throw noAnswer;
  }
  // As above: the cache tells the page on a timer.
  await new Promise((resolve) => setTimeout(resolve, 0));
}
