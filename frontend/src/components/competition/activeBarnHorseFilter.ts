interface ActiveBarnMembership {
  isActive: boolean;
  horses: Array<{ id: number }>;
}

export function horsesForActiveBarn<T extends { id: number }>(
  horses: readonly T[],
  roster?: { barns: ActiveBarnMembership[] } | null
): T[] {
  if (!roster) return [];
  const activeBarn = roster?.barns.find((barn) => barn.isActive);
  if (!activeBarn) return [...horses];
  const activeHorseIds = new Set(activeBarn.horses.map((horse) => horse.id));
  return horses.filter((horse) => activeHorseIds.has(horse.id));
}
