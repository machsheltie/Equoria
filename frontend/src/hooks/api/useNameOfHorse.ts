import { useHorse } from './useHorses';
import { useHorseVisit } from './useStuds';

/**
 * A horse's name, whoever owns it: the player's own read first and, when the server does
 * not know it as hers, the visitor's. Null until it is read; 0 reads nothing.
 */
export function useNameOfHorse(id: number): string | null {
  const own = useHorse(id);
  const visit = useHorseVisit(id, own.error?.statusCode === 404);
  return own.data?.name ?? visit.data?.name ?? null;
}
