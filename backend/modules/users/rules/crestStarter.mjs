/**
 * Ready-made starter crest (Equoria-e31ko.2; design draft CF-10).
 *
 * The signup step opens on a random valid combination from the starter collection, so
 * one click on Continue works and new stables do not all fly the same flag. Every
 * result passes `validateCrestDocument` for the same catalog (contrast included).
 */

import { readableTextColors } from './crestContrast.mjs';

const releasedOptions = list =>
  list.filter(entry => entry.released === true && entry.retired !== true);

/**
 * @param {object} catalog the crest catalog
 * @param {() => number} [random] a function returning a number in [0, 1)
 * @returns {object|null} a crest document, or null when the catalog has nothing released
 */
export function randomStarterCrest(catalog, random = Math.random) {
  const pick = list => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const shapes = releasedOptions(catalog.shapes);
  const patterns = releasedOptions(catalog.fieldPatterns);
  const emblems = releasedOptions(catalog.emblems);
  const cuts = releasedOptions(catalog.bannerCuts);
  const colors = releasedOptions(catalog.colors);
  if ([shapes, patterns, cuts, colors].some(list => list.length === 0)) {
    return null;
  }

  // Rejection sampling; the palette has many readable pairs, so this ends fast. The
  // sweep below is the guaranteed fallback.
  const attempt = (crestColor, borderColor, fieldPattern) => {
    const readable = readableTextColors(catalog, {
      crestColor: crestColor.id,
      borderColor: borderColor.id,
      fieldPattern: fieldPattern.id,
    }).filter(id => colors.some(color => color.id === id));
    return readable.length > 0 ? pick(readable) : null;
  };
  const build = (crestColor, borderColor, fieldPattern, textColor) => ({
    version: catalog.documentVersion,
    shape: pick(shapes).id,
    fieldPattern: fieldPattern.id,
    // About one crest in six starts with no emblem (Q-DESK-563 allows none).
    emblem: emblems.length === 0 || random() < 1 / 6 ? null : pick(emblems).id,
    crestColor: crestColor.id,
    borderColor: borderColor.id,
    textColor,
    bannerCut: pick(cuts).id,
  });

  for (let tries = 0; tries < 50; tries += 1) {
    const crestColor = pick(colors);
    const borderColor = pick(colors);
    const fieldPattern = pick(patterns);
    const textColor = attempt(crestColor, borderColor, fieldPattern);
    if (textColor) {
      return build(crestColor, borderColor, fieldPattern, textColor);
    }
  }
  for (const crestColor of colors) {
    for (const borderColor of colors) {
      const fieldPattern = patterns[0];
      const textColor = attempt(crestColor, borderColor, fieldPattern);
      if (textColor) {
        return build(crestColor, borderColor, fieldPattern, textColor);
      }
    }
  }
  return null;
}
