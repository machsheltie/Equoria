/**
 * Horse Starter Stats Service
 *
 * Single source of truth for breed-derived starter stats. Every path that
 * hands a player a freshly rolled horse MUST go through `generateStoreStats`:
 * the Horse Trader store (modules/marketplace/controllers/marketplaceController.mjs
 * → buyStoreHorse), the signup breed-choice horse and the free starter horse
 * (modules/auth), and the performance test seed (seed/seedPerformanceData.mjs).
 * Random stats, or any other ad-hoc roller, are forbidden.
 *
 * Contract (owner rulings Q-DESK-639/640/641/642, 2026-12-14, and Q-DESK-948,
 * 2026-12-18; bead Equoria-10u77.1):
 *   - A horse has ten stats: precision, strength, speed, agility, intelligence,
 *     stamina, balance, flexibility, obedience, focus. Boldness and endurance
 *     are not rolled.
 *   - Every stat is a whole number from 1 to 20.
 *   - The natural total is drawn per horse from a bell curve centred on 160
 *     (spread 6, kept between 140 and 180), so most horses total 150-170.
 *   - Each breed keeps its shape: `backend/data/breedStarterStats.json` holds a
 *     mean per stat. Each stat gets a random push (the profile `std`, 4.4), the
 *     pushes are balanced so they cancel, and the whole horse is shifted so the
 *     ten stats sum to the drawn total exactly.
 *   - A horse with any stat outside 1-20 is thrown away and rolled again. There
 *     is no clamping and no pushing of leftover points onto other stats, so
 *     nothing piles up at 20 or at 1.
 *
 * @module services/horseStarterStats
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

import logger from '../../../utils/logger.mjs';

const __filename__ = fileURLToPath(import.meta.url);
const __dirname__ = dirname(__filename__);
// Equoria-rg7s4: canonical data file is backend/data/breedStarterStats.json.
// This loader lives at backend/modules/horses/services/, so reaching it is
// three levels up ('..','..','..') then 'data'.
const breedStarterStatsPath = resolve(
  __dirname__,
  '..',
  '..',
  '..',
  'data',
  'breedStarterStats.json',
);

let breedStarterStatsByName = {};
try {
  breedStarterStatsByName = JSON.parse(readFileSync(breedStarterStatsPath, 'utf8'));
} catch (err) {
  // Loading this file is required for store purchases, signup horses AND
  // perf-seed runs. Log loudly at boot so the failure is obvious in deployment
  // logs rather than silent until the first roll.
  logger.error(
    `[horseStarterStats] FATAL: Failed to load breedStarterStats.json (${breedStarterStatsPath}): ${err.message}. ` +
      'Every starter-horse roll will throw until this file is readable.',
  );
}

/**
 * The ten stats of a horse, in canonical order (Equoria-10u77.1). Any consumer
 * that hardcodes a different order is a bug.
 */
export const statKeys = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];

/** Every starter stat is a whole number from 1 to 20 (owner ruling Q-DESK-948). */
export const starterStatMinimum = 1;
export const starterStatMaximum = 20;

/**
 * The natural total: drawn per horse from Normal(160, 6), kept between 140 and
 * 180, so about 90% of horses total 150-170 (owner ruling Q-DESK-948).
 */
export const starterTotalMean = 160;
export const starterTotalSd = 6;
export const starterTotalFloor = 140;
export const starterTotalCeiling = 180;

// Rejection limits. About 16 rolls are needed per horse on average; these are
// ceilings that exist only so a corrupt profile fails loudly instead of looping.
const maxRollsPerTotal = 2000;
const maxTotalRedraws = 5;

/**
 * One draw from a standard normal distribution (Box-Muller).
 *
 * @param {() => number} random - uniform [0, 1) source
 * @returns {number}
 */
export function sampleNormal(random = Math.random) {
  const u1 = random() || Number.EPSILON; // guard against log(0)
  const u2 = random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Round real values to whole numbers whose sum is exactly `total` (largest
 * remainder): floor every value, then give the missing points one each to the
 * values with the largest fractional parts.
 *
 * @param {number[]} values - real values summing to `total` (within float error)
 * @param {number} total - integer target sum
 * @returns {number[]}
 */
function roundToTotal(values, total) {
  const floors = values.map(v => Math.floor(v));
  const missing = total - floors.reduce((s, v) => s + v, 0);
  const byRemainder = values
    .map((v, index) => ({ index, remainder: v - Math.floor(v) }))
    .sort((a, b) => b.remainder - a.remainder);
  const result = [...floors];
  for (let i = 0; i < missing && i < byRemainder.length; i++) {
    result[byRemainder[i].index] += 1;
  }
  return result;
}

/**
 * Generate a complete ten-stat object for a horse of the given breed.
 *
 * Every breed in the DB MUST have a matching profile in
 * `backend/data/breedStarterStats.json`. Lookup miss = data bug = throw with
 * statusCode 500 so the failure is visible at the API layer rather than
 * silently shipping a horse with random stats.
 *
 * @param {string} breedName - Breed display name (must match JSON key exactly)
 * @param {{ random?: () => number }} [options] - `random`: uniform [0, 1)
 *   source for every draw (defaults to Math.random; tests pass a seeded one)
 * @returns {Record<string, number>} object keyed by statKeys, each a whole
 *   number in [starterStatMinimum, starterStatMaximum]
 * @throws {Error} (statusCode=500) on missing breed name, missing or incomplete
 *   profile, or a profile that cannot produce a valid horse
 */
export function generateStoreStats(breedName, { random = Math.random } = {}) {
  if (!breedName) {
    throw Object.assign(new Error('Breed name is required to generate store horse stats'), {
      statusCode: 500,
    });
  }

  const profile = breedStarterStatsByName[breedName];
  if (!profile) {
    throw Object.assign(
      new Error(
        `No starter-stats profile found for breed "${breedName}". ` +
          'Every breed must have an entry in backend/data/breedStarterStats.json — ' +
          'check that the DB breed name matches the JSON key exactly.',
      ),
      { statusCode: 500 },
    );
  }

  const missingKeys = statKeys.filter(k => {
    const s = profile[k];
    return !s || typeof s.mean !== 'number';
  });
  if (missingKeys.length > 0) {
    throw Object.assign(
      new Error(
        `breedStarterStats.json profile for "${breedName}" is incomplete ` +
          `(missing: ${missingKeys.join(', ')}). All ${statKeys.length} stats must be present.`,
      ),
      { statusCode: 500 },
    );
  }

  const means = statKeys.map(k => profile[k].mean);
  const sigmas = statKeys.map(k => profile[k].std ?? profile[k].stdDev ?? 4.4);

  for (let redraw = 0; redraw < maxTotalRedraws; redraw++) {
    const total = Math.min(
      starterTotalCeiling,
      Math.max(
        starterTotalFloor,
        Math.round(starterTotalMean + starterTotalSd * sampleNormal(random)),
      ),
    );

    for (let attempt = 0; attempt < maxRollsPerTotal; attempt++) {
      // A random push per stat, balanced so the pushes cancel out.
      const pushes = sigmas.map(sigma => sigma * sampleNormal(random));
      const pushAverage = pushes.reduce((s, v) => s + v, 0) / pushes.length;
      const raw = means.map((mean, i) => mean + pushes[i] - pushAverage);
      // Shift the whole horse equally so the ten stats sum to the drawn total.
      const shift = (total - raw.reduce((s, v) => s + v, 0)) / raw.length;
      const rounded = roundToTotal(
        raw.map(v => v + shift),
        total,
      );
      if (rounded.every(v => v >= starterStatMinimum && v <= starterStatMaximum)) {
        return Object.fromEntries(statKeys.map((k, i) => [k, rounded[i]]));
      }
    }
  }

  throw Object.assign(
    new Error(
      `Could not roll a valid starter horse for breed "${breedName}" ` +
        `(ten whole stats from ${starterStatMinimum} to ${starterStatMaximum}). ` +
        'Check the breed profile in backend/data/breedStarterStats.json.',
    ),
    { statusCode: 500 },
  );
}
