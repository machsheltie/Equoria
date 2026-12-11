import type { CustomBarn } from '@/lib/api/customBarns';

// Only what the filter reads; a real roster barn (CustomBarn) carries more and still fits.
type ActiveBarnMembership = Pick<CustomBarn, 'isActive'> &
  Partial<Pick<CustomBarn, 'id' | 'name'>> & { horses: Array<{ id: number }> };

export function horsesForActiveBarn<T extends { id: number }>(
  horses: readonly T[],
  roster?: { barns: ActiveBarnMembership[] } | null,
  // Equoria-zo8qx: a failed barn request shows the whole list, as if no barn were Active, so
  // players without barns are never left with an empty picker. Only a pending request waits.
  rosterFailed = false
): T[] {
  if (!roster) return rosterFailed ? [...horses] : [];
  const activeBarn = roster?.barns.find((barn) => barn.isActive);
  if (!activeBarn) return [...horses];
  const activeHorseIds = new Set(activeBarn.horses.map((horse) => horse.id));
  return horses.filter((horse) => activeHorseIds.has(horse.id));
}
