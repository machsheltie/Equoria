/**
 * A groom's four skills (Equoria-ywieu.2; owner rulings Q-DESK-542, 543 and 871 A).
 *
 * Every groom is strong or weak in each skill, hidden until a star reveals it. The four
 * replace the discipline likes a groom used to carry, which did nothing for a groom;
 * riders keep their disciplines. A skill item changes nothing in the game yet.
 *
 * Pure data and arithmetic: no database.
 */

/** The skills by their authored names, which are also what a groom's profile stores. */
export const groomSkillNames = Object.freeze([
  'Care and Turnout',
  'Bonding',
  'Youngstock Handling',
  'Show Handling',
]);

/**
 * A groom's growth items with any old discipline items turned into the four skills, in
 * stored order. Each item keeps its place, sign and reveal. Items with nothing to convert
 * come back as the very same array, so a caller can tell whether there is anything to save.
 *
 * @template T
 * @param {T} items - the stored items of a groom (never a rider's)
 * @returns {T}
 */
export function groomItemsWithSkills(items) {
  if (!Array.isArray(items)) {
    return items;
  }
  const held = new Set(items.filter(item => item.kind === 'skill').map(item => item.value));
  const missing = groomSkillNames.filter(name => !held.has(name));
  if (missing.length === 0 || !items.some(item => item.kind === 'discipline')) {
    return items;
  }
  return items.map(item =>
    item.kind === 'discipline' && missing.length > 0
      ? { ...item, kind: 'skill', value: missing.shift() }
      : item,
  );
}
