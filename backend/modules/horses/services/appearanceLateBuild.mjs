/**
 * appearanceLateBuild.mjs
 *
 * What the late (backfill) builders of the appearance records share
 * (Equoria-yn6py, Equoria-okhvz): nothing is drawn for a foal whose number was
 * not given, such a foal goes on waiting, and whatever a build throws becomes a
 * problem entry.
 */

const lateSeedMissing = 'lateSeedMissing';

// The caller gives the horse's number: 0 or more alone, or above zero as the
// end of its text after a colon.
const horseNumberAtEnd = /(^|:)[1-9]\d*$/;
const namesAHorse = horseId =>
  horseId === 0 ||
  horseId === '0' ||
  ((typeof horseId === 'string' || typeof horseId === 'number') && horseNumberAtEnd.test(horseId));

/**
 * Whether every problem is a reason to finish a foal's block later: a parent
 * without a usable one (`parentCode`), or a late build without the horse's number.
 */
export const onlyWaits = (problems, parentCode) =>
  problems.length > 0 &&
  problems.every(problem => [parentCode, lateSeedMissing].includes(problem?.code));

/**
 * A late build. Without the horse's number `build` gets no draws and the foal
 * goes on waiting: every such foal would otherwise get the same draws for good.
 * A foal that waits for a parent says so first: nothing would be drawn anyway.
 *
 * @param {unknown} horseId - the horse's number, or a text ending in it
 * @param {{ draws: () => unknown, build: (draws: any) => any,
 *   waits: (built: any) => boolean,
 *   quarantine: (kind: string, problems: object[]) => any }} steps
 */
export function lateBuild(horseId, { draws, build, waits, quarantine }) {
  const seeded = namesAHorse(horseId);
  const built = build(seeded ? draws() : undefined);
  return seeded || waits(built) ? built : quarantine('inherited', [{ code: lateSeedMissing }]);
}

/** The problem entry for whatever a build threw. Never throws. */
export function buildFailedProblem(error) {
  try {
    return { code: 'buildFailed', message: String(error?.message ?? error) };
  } catch {
    // What was thrown has no text of its own.
    return { code: 'buildFailed', message: 'unreadableError' };
  }
}
