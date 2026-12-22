/**
 * Reading `CompetitionResult.statGains`, one rule for every read of the column.
 *
 * It lives in the users module because the competition module already imports from this
 * one, and its own results reads use it through the barrel.
 */

/**
 * `statGains` as an object. The executors store an object;
 * the retired resultModelService.saveResult (deleted, Equoria-wb427) stored a JSON
 * string; rows it wrote may still exist, so a string is parsed.
 * Anything unparseable reads as nothing.
 */
export function statGainsObject(raw) {
  if (typeof raw !== 'string') {
    return raw;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * The stat gain stored on a ridden result, or null. `statGains` also carries
 * conformation awards, and legacy rows may hold anything, so the shape is
 * checked before it is trusted.
 *
 * @param {unknown} raw - CompetitionResult.statGains.
 * @returns {{ stat: string, gain: number } | null}
 */
export function readStatGain(raw) {
  const value = statGainsObject(raw);
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.stat !== 'string' ||
    !Number.isInteger(value.gain)
  ) {
    return null;
  }
  return { stat: value.stat, gain: value.gain };
}
