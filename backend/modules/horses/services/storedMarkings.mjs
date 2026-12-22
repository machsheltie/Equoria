/**
 * The one backend reading of a horse's stored markings. They sit directly on
 * Horse.phenotype (foalingService and horseCreation write them there); there is
 * no phenotype.markings (Equoria-8om7v).
 */

const plainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;

/**
 * The stored marking fields, each null when not recorded. A caller names the
 * fields its own view shows.
 *
 * @param {object|null|undefined} phenotype - horses.phenotype
 * @returns {{ faceMarking: string|null, legMarkings: object|null,
 *   advancedMarkings: object|null, modifiers: object|null }}
 */
export function storedMarkingsOf(phenotype) {
  const face = phenotype?.faceMarking;
  return {
    faceMarking: typeof face === 'string' && face.length > 0 ? face : null,
    legMarkings: plainObject(phenotype?.legMarkings),
    advancedMarkings: plainObject(phenotype?.advancedMarkings),
    modifiers: plainObject(phenotype?.modifiers),
  };
}
