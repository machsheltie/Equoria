/**
 * Crest badge hooks (Equoria-rxkkf; Q-DESK-566 A). Each read waits for the crest catalog
 * and asks for badges only once it says the crests are open (`ready`); until then, and
 * whenever a read fails, the screen simply shows no badges. A badge never blocks a page.
 */

import { useQuery } from '@tanstack/react-query';
import { crestBadgesApi, badgeUserIds } from '@/lib/api/crestBadges';
import type { NamedCrest } from '@/lib/api/crestBadges';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import { useCrestCatalog } from '@/hooks/api/useCrest';

export const crestBadgeKeys = {
  all: ['crest-badges'] as const,
  players: (ids: string[]) => [...crestBadgeKeys.all, 'players', ids.join(',')] as const,
  show: (showId: number) => [...crestBadgeKeys.all, 'show', showId] as const,
  hallOfFame: () => [...crestBadgeKeys.all, 'hall-of-fame'] as const,
};

const staleTime = 60 * 1000;

/** The ready catalog, or null while it loads, is closed or could not be read. */
function useReadyCatalog(): CrestCatalogReady | null {
  const { data } = useCrestCatalog();
  return data && data.ready === true ? data : null;
}

export interface CrestBadgeSource<T> {
  catalog: CrestCatalogReady | null;
  crests: T;
}

/** Crests by player id, for the owners on a leaderboard page. */
export function usePlayerCrests(
  ownerIds: ReadonlyArray<string | null | undefined>
): CrestBadgeSource<Record<string, StoredCrest | null>> {
  const catalog = useReadyCatalog();
  const ids = badgeUserIds(ownerIds);
  const { data } = useQuery({
    queryKey: crestBadgeKeys.players(ids),
    queryFn: () => crestBadgesApi.players(ids),
    enabled: catalog !== null && ids.length > 0,
    staleTime,
  });
  return { catalog, crests: data?.crests ?? {} };
}

/** Crests by result id, beside a settled show's results. */
export function useShowResultCrests(
  showId: number | null
): CrestBadgeSource<Record<string, NamedCrest>> {
  const catalog = useReadyCatalog();
  const { data } = useQuery({
    queryKey: crestBadgeKeys.show(showId ?? 0),
    queryFn: () => crestBadgesApi.show(showId as number),
    enabled: catalog !== null && showId !== null,
    staleTime,
  });
  return { catalog, crests: data?.crests ?? {} };
}

/** Crests by horse id, for the Hall of Fame's own horses. */
export function useHallOfFameCrests(enabled = true): CrestBadgeSource<Record<string, NamedCrest>> {
  const catalog = useReadyCatalog();
  const { data } = useQuery({
    queryKey: crestBadgeKeys.hallOfFame(),
    queryFn: crestBadgesApi.hallOfFame,
    enabled: catalog !== null && enabled,
    staleTime,
  });
  return { catalog, crests: data?.crests ?? {} };
}
