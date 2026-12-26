import { useSearchParams } from 'react-router';
import { useHorses } from '@/hooks/api/useHorses';

/** A horse to go back to. Without a name (unnamed, or not known) the link says "the horse". */
export interface HorseToReturnTo {
  id: number;
  name?: string;
}

/**
 * The horse whose page sent the player here, from the address (?horseId=), so that it
 * survives a reload (Equoria-hxt2t).
 *
 * - `horseId`: the number in the address, whoever's it is.
 * - `state`: whether that horse is hers. `failed` is a stable that could not be read.
 * - `backTo`: the horse to offer the way back to. Never one that is not hers.
 */
export function useCameFromHorse() {
  const [searchParams] = useSearchParams();
  const { data: horses, isError } = useHorses();
  const param = Number(searchParams.get('horseId'));
  const horseId = Number.isInteger(param) && param > 0 ? param : undefined;
  const horse = horseId === undefined ? undefined : horses?.find((h) => Number(h.id) === horseId);

  let state: 'none' | 'loading' | 'yours' | 'notYours' | 'failed';
  if (horseId === undefined) state = 'none';
  else if (horse) state = 'yours';
  else if (horses) state = 'notYours';
  else state = isError ? 'failed' : 'loading';

  let backTo: HorseToReturnTo | undefined;
  if (horseId !== undefined && (state === 'yours' || state === 'failed')) {
    backTo = { id: horseId, name: horse?.name || undefined };
  }
  return { horseId, horse, state, backTo };
}
