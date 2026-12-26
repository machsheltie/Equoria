/**
 * The eight jobs a Premium player may choose from, one at a time (Equoria-1q1bz.1; Q-DESK-978).
 * `key` is what `PlayerJob.job` stores; players only ever read `name`. The key `breeder` is the
 * Breeding Specialist (Q-DESK-630).
 *
 * A job is `open` once its work is built (Q-DESK-1046 A). The change that builds it opens it.
 */

export const playerJobList = Object.freeze(
  [
    { key: 'seamstress', name: 'Seamstress', open: false },
    { key: 'leathersmith', name: 'Leathersmith', open: false },
    { key: 'herbalist', name: 'Herbalist', open: false },
    { key: 'farrier', name: 'Farrier', open: false },
    { key: 'competitor', name: 'Competitor', open: false },
    { key: 'breeder', name: 'Breeding Specialist', open: false },
    { key: 'veterinarian', name: 'Veterinarian', open: false },
    { key: 'trainer', name: 'Trainer', open: false },
  ].map(Object.freeze),
);
