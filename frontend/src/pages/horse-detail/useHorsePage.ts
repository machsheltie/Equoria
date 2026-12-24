/**
 * Which horse the horse page shows (Equoria-mz0at.15), and as whose: the player's own
 * read first and, when the server does not know it as hers, the visitor's (owner
 * ruling q205).
 *
 * Only a first read that fails, or an answer that there is no such horse, leaves the
 * page without one. A later read that fails, or is still on its way, keeps what the
 * page holds. On a visit the player's own read holds nothing, so it is asked again
 * each time she comes back to the browser tab.
 */
import { useHorse } from '@/hooks/api/useHorses';
import { useHorseVisit } from '@/hooks/api/useStuds';
import type { HorseVisit } from '@/lib/api/studs';
import type { Horse } from './HorseDetailPageTypes';
import { normalizeHorseDetail } from './normalizeHorseDetail';
import { normalizeHorseVisit } from './normalizeHorseVisit';

export type HorsePageRead =
  | { state: 'loading' }
  | { state: 'notFound' }
  | { state: 'failed'; retry: () => void }
  | {
      state: 'open';
      horse: Horse;
      /** null: the player's own horse. */
      visit: HorseVisit | null;
      /** The in-foal panel's sire, her own or another player's, once his name is read. */
      sireName: string | null;
      refetch: () => void;
    };

/** A horse's name, whoever owns him; 0 reads nothing. */
function useNameOfHorse(id: number) {
  const own = useHorse(id);
  const visit = useHorseVisit(id, own.error?.statusCode === 404);
  return own.data?.name ?? visit.data?.name ?? null;
}

export function useHorsePage(id: number): HorsePageRead {
  const own = useHorse(id);
  const notHers = own.error?.statusCode === 404;
  const visit = useHorseVisit(id, notHers);
  const visitIsHeld = !own.data && visit.data?.isOwn === false;
  // 0: she is not in foal, or the sire is not known.
  const sireName = useNameOfHorse(Number((!notHers && own.data?.pregnancySireId) || 0));

  if (notHers || visitIsHeld) {
    if (visit.error?.statusCode === 404) return { state: 'notFound' };
    // A visit that says the horse is her own never opens the page read-only: the
    // own read is the one to ask again.
    if (visit.data?.isOwn) return { state: 'failed', retry: () => void own.refetch() };
    if (visit.data) {
      return {
        state: 'open',
        horse: normalizeHorseVisit(visit.data),
        visit: visit.data,
        sireName: null,
        refetch: () => void visit.refetch(),
      };
    }
    if (visit.isPending) return { state: 'loading' };
    return { state: 'failed', retry: () => void visit.refetch() };
  }

  if (own.data) {
    return {
      state: 'open',
      horse: normalizeHorseDetail(own.data),
      visit: null,
      sireName,
      refetch: () => void own.refetch(),
    };
  }
  if (own.isLoading) return { state: 'loading' };
  if (own.error?.message === 'Horse not found') return { state: 'notFound' };
  return { state: 'failed', retry: () => void own.refetch() };
}
