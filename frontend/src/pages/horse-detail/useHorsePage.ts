/**
 * Which horse the horse page shows (Equoria-mz0at.15), and as whose: the player's own
 * read first and, when the server does not know it as hers, the visitor's (owner
 * ruling q205).
 *
 * Only a first read that fails, or an answer that there is no such horse, leaves the
 * page without one. A later read that fails keeps what the page holds.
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
      /** The in-foal panel's sire, once his name is read. */
      sireName: string | null;
      refetch: () => void;
    };

export function useHorsePage(id: number): HorsePageRead {
  const own = useHorse(id);
  const notHers = own.error?.statusCode === 404;
  const visit = useHorseVisit(id, notHers);
  // 0 reads nothing: she is not in foal, or the sire is not known.
  const sire = useHorse(Number((!notHers && own.data?.pregnancySireId) || 0));

  if (notHers) {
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
      sireName: sire.data?.name ?? null,
      refetch: () => void own.refetch(),
    };
  }
  if (own.isLoading) return { state: 'loading' };
  if (own.error?.message === 'Horse not found') return { state: 'notFound' };
  return { state: 'failed', retry: () => void own.refetch() };
}
