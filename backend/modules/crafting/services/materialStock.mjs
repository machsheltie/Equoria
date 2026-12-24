/** The ordinary crafting materials, in the order the workshop lists them. */
export const materialNames = Object.freeze(['leather', 'cloth', 'dye', 'metal', 'thread']);

/**
 * How many of each ordinary material a player holds, read from `User.settings`.
 * Anything missing counts as 0.
 * @param {object|null} settings
 * @returns {{ leather: number, cloth: number, dye: number, metal: number, thread: number }}
 */
export function getMaterials(settings) {
  const stored = settings?.craftingMaterials;
  return Object.fromEntries(materialNames.map(name => [name, Number(stored?.[name]) || 0]));
}
