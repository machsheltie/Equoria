/**
 * Weekly task catalog (Equoria-m1wpx).
 *
 * Owner rulings 2026-12-11 (Q-DESK-575, 576, 578): the only actions that may
 * become a weekly task are grooming, training, entering shows, shoeing, breeding
 * a mare, hosting a show, a color genetics test and finishing in the top three.
 * Sizes are small. Nothing here invents a new action: each kind points at a
 * play action that already exists, and tracking only observes the player.
 *
 * `taskClass` is the K-19 classification for the ruled baseline stable (one horse
 * aged 3 to 20 with a groom, a rider and a trainer, and the coins for the week's
 * ordinary costs): a `baseline` kind can be finished by that stable through its
 * own actions alone, up to `baselineMaxTarget`; an `extra` kind needs particular
 * stock, a breeding, a hosted show or a result, so it can never be what makes the
 * reward reachable.
 *
 * Player-facing text is authored here: kind keys never reach players (owner
 * ruling 2026-10-23, players never see code names).
 */

/** Every week has exactly this many tasks and any `weeklyUnlockCount` of them earn the reward (Q-DESK-573). */
export const weeklyTaskCount = 5;
export const weeklyUnlockCount = 4;

/** The population the unlock count is validated against (Q-DESK-578). Stored with each set. */
export const weeklyBaselineRule = 'oneHorseGroomRiderTrainerCoins';

/** The version of the allowed-kind list a published week was validated against (Q-DESK-575). */
export const weeklyTaskPoolVersion = 'allowedKinds-2026-12-11';

const plural = (count, one, many) => (count === 1 ? one : many);

const catalogEntries = [
  {
    kind: 'groomDays',
    area: 'care',
    taskClass: 'baseline',
    defaultTarget: 5,
    baselineMaxTarget: 5,
    maxTarget: 7,
    label: count => `Groom your horses on ${count} different ${plural(count, 'day', 'days')}`,
  },
  {
    kind: 'trainHorse',
    area: 'training',
    taskClass: 'baseline',
    defaultTarget: 1,
    baselineMaxTarget: 1,
    maxTarget: 3,
    label: count => (count === 1 ? 'Train a horse this week' : `Train ${count} horses this week`),
  },
  {
    kind: 'enterShows',
    area: 'competition',
    taskClass: 'baseline',
    defaultTarget: 3,
    baselineMaxTarget: 3,
    maxTarget: 5,
    label: count => (count === 1 ? 'Enter a show' : `Enter ${count} shows`),
  },
  {
    kind: 'shoeHorse',
    area: 'upkeep',
    taskClass: 'baseline',
    defaultTarget: 1,
    baselineMaxTarget: 1,
    maxTarget: 3,
    label: count => (count === 1 ? 'Have a horse shod' : `Have ${count} horses shod`),
  },
  {
    kind: 'breedMare',
    area: 'breeding',
    taskClass: 'extra',
    defaultTarget: 1,
    baselineMaxTarget: 0,
    maxTarget: 2,
    label: count => (count === 1 ? 'Breed a mare' : `Breed ${count} mares`),
  },
  {
    kind: 'hostShow',
    area: 'hosting',
    taskClass: 'extra',
    defaultTarget: 1,
    baselineMaxTarget: 0,
    maxTarget: 2,
    label: count => (count === 1 ? 'Host a show' : `Host ${count} shows`),
  },
  {
    kind: 'colorGeneticsTest',
    area: 'genetics',
    taskClass: 'extra',
    defaultTarget: 1,
    baselineMaxTarget: 0,
    maxTarget: 3,
    label: count =>
      count === 1
        ? "Have a horse's color genetics tested at the vet"
        : `Have ${count} horses' color genetics tested at the vet`,
  },
  {
    kind: 'topThreeFinish',
    area: 'results',
    taskClass: 'extra',
    defaultTarget: 1,
    baselineMaxTarget: 0,
    maxTarget: 3,
    label: count =>
      count === 1
        ? 'Finish in the top three at a show'
        : `Finish in the top three at ${count} shows`,
  },
];

/** The catalog, keyed by kind. Frozen. */
export const weeklyTaskCatalog = Object.freeze(
  Object.fromEntries(catalogEntries.map(entry => [entry.kind, Object.freeze(entry)])),
);

export const weeklyTaskKinds = Object.freeze(catalogEntries.map(entry => entry.kind));

/** Baseline kinds in fixed list order (one per ruled area: care, training, competition, upkeep). */
export const baselineWeeklyTaskKinds = Object.freeze(
  catalogEntries.filter(entry => entry.taskClass === 'baseline').map(entry => entry.kind),
);

/** Extra kinds in fixed rotation order. */
export const extraWeeklyTaskKinds = Object.freeze(
  catalogEntries.filter(entry => entry.taskClass === 'extra').map(entry => entry.kind),
);

export function isWeeklyTaskKind(kind) {
  return typeof kind === 'string' && Object.hasOwn(weeklyTaskCatalog, kind);
}

/**
 * True when the baseline stable can finish this task through its own actions alone.
 * @param {string} kind
 * @param {number} target
 */
export function isBaselineControllable(kind, target) {
  if (!isWeeklyTaskKind(kind)) {
    return false;
  }
  const entry = weeklyTaskCatalog[kind];
  return (
    entry.taskClass === 'baseline' &&
    Number.isInteger(target) &&
    target >= 1 &&
    target <= entry.baselineMaxTarget
  );
}

/**
 * The authored player-facing wording of one task.
 * @param {string} kind
 * @param {number} target
 * @returns {string}
 */
export function weeklyTaskLabel(kind, target) {
  if (!isWeeklyTaskKind(kind)) {
    throw new RangeError(`Unknown weekly task kind: ${String(kind)}`);
  }
  if (!Number.isInteger(target) || target < 1) {
    throw new RangeError('A weekly task target is a whole number of at least 1');
  }
  return weeklyTaskCatalog[kind].label(target);
}
