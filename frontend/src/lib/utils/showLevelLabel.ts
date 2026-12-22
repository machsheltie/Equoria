/** The top horse level; a range that reaches it has no upper bound. */
const maxHorseLevel = 20;

/**
 * The words for a show's level range (Equoria-eb13w): "Every level",
 * "Level 4", "Levels 6 to 10" or "Level 5 and up". Null when the show's levels
 * are not known, so no screen claims a show is open to all when it is not.
 */
export function showLevelLabel(levelMin?: number, levelMax?: number): string | null {
  if (levelMin === undefined || levelMax === undefined) return null;
  const openBelow = levelMin <= 1;
  const openAbove = levelMax >= maxHorseLevel;
  if (openBelow && openAbove) return 'Every level';
  if (levelMin === levelMax) return `Level ${levelMin}`;
  if (openAbove) return `Level ${levelMin} and up`;
  return `Levels ${Math.max(1, levelMin)} to ${levelMax}`;
}
