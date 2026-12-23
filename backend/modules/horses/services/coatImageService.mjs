/**
 * A horse's coat-color picture (Equoria-de7ts, Equoria-6877c).
 *
 * A pure lookup in data/coatImages.mjs: one picture per named color of a breed
 * (owner ruling 2026-12-23). It is stored in horses.imageUrl when the horse is
 * created.
 */
import { coatImages } from '../data/coatImages.mjs';

/** horses.imageUrl's column default: no picture chosen (the page shows the breed's). */
export const defaultHorseImageUrl = '/images/samplehorse.JPG';

/** imageUrl values that mean "no picture chosen". */
const noPictureUrls = new Set([defaultHorseImageUrl, '/images/samplehorse.jpg']);

/** True when the stored imageUrl is empty or the column default. */
export function hasNoChosenPicture(imageUrl) {
  return !imageUrl || noPictureUrls.has(imageUrl);
}

/**
 * The picture of this breed in this color, or null when it has none yet (the page
 * then shows the breed's single picture).
 *
 * @param {string|null|undefined} breedName
 * @param {{ colorName?: string }|null|undefined} phenotype
 * @returns {string|null}
 */
export function coatImageUrl(breedName, phenotype) {
  const colorName = phenotype?.colorName;
  if (typeof colorName !== 'string' || !Object.hasOwn(coatImages, breedName ?? '')) {
    return null;
  }
  const { folder, colors } = coatImages[breedName];
  return Object.hasOwn(colors, colorName) ? `${folder}/${colors[colorName]}` : null;
}
