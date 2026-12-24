/**
 * What the roster's horses still wait for besides the horses themselves: the player's
 * own barns, and the riders a link asks for (Equoria-7ho8q.6.13). Used by useRosterView,
 * which puts the scroll place back once nothing is waited for.
 */
import { useState } from 'react';
import type { useCustomBarns } from '@/hooks/api/useCustomBarns';
import type { useRiderAssignments } from '@/hooks/api/useRiders';

/** No answer is coming: the read failed, or there is no connection. */
const gaveUp = (query: { data?: unknown; isError: boolean; fetchStatus: string }) =>
  !query.data && (query.isError || query.fetchStatus === 'paused');

/**
 * Whether the first answer is still worth waiting for. Once `isOver`, it never is
 * again for this player: a later try goes on behind the horses on screen.
 */
function useFirstWait(isOver: boolean, player: number): boolean {
  const [overFor, setOverFor] = useState<number>();
  if (isOver && overFor !== player) setOverFor(player);
  return !isOver && overFor !== player;
}

export interface RosterWaits {
  barns: ReturnType<typeof useCustomBarns>;
  riders: ReturnType<typeof useRiderAssignments>;
  /** The link names one of the player's own barns. */
  opensOwnBarn: boolean;
  /** Changes when somebody else signs in, who waits anew. */
  player: number;
  /**
   * For a page that takes no horse away once it is drawn (the stable page). It waits
   * for the barns whatever the link names, as their row stands above the horses, but
   * for each read only the first time. Fixed while the page is open.
   */
  waitsOnce: boolean;
}

export function useRosterWaits({ barns, riders, opensOwnBarn, player, waitsOnce }: RosterWaits) {
  const awaitsRiders = useFirstWait(
    waitsOnce && (!!riders.data || gaveUp(riders) || riders.errorUpdateCount > 0),
    player
  );
  // The row of barns is worth one try; the barn a link opens, all of them.
  const awaitsBarns = useFirstWait(
    waitsOnce &&
      (!!barns.data ||
        gaveUp(barns) ||
        barns.errorUpdateCount > 0 ||
        (!opensOwnBarn && barns.failureCount > 0)),
    player
  );
  if (waitsOnce) return { awaitingBarn: awaitsBarns, ridersFailed: !riders.data && !awaitsRiders };
  return {
    awaitingBarn: opensOwnBarn && !barns.data && !gaveUp(barns),
    ridersFailed: gaveUp(riders),
  };
}
