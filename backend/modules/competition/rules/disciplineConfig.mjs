import { getDisciplineStats, isKnownDiscipline } from './disciplineRules.mjs';
import { braveFavorsDiscipline, braveTraitKey } from './braveAffinity.mjs';

// Discipline metadata returned by GET /competition/disciplines. The scorer
// reads its own ruled modifiers, and the stat triples come from disciplineRules.
// Brave is never listed here by hand (Equoria-s5zpx, Q-DESK-513): it is added
// to `beneficial` exactly where the temperament matrix marks Bold as Positive,
// the same test the scorer applies, so the two cannot drift. Resilient is never
// listed (Equoria-2014i, Q-DESK-513): its only show effect is cancelling one
// negative-trait penalty, in any discipline, so no discipline favors it.
// Fearful is never listed (Equoria-04snf, Q-DESK-513): its only show effect is
// -3% with a Daring or Competitive rider, in any ridden discipline, so it
// follows the rider and no discipline is detrimental to it.
const traitsByDiscipline = {
  'Western Pleasure': {
    beneficial: ['peopleTrusting', 'focused'],
    detrimental: [],
  },
  Reining: {
    beneficial: ['focused'],
    detrimental: [],
  },
  Cutting: {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Barrel Racing': {
    beneficial: ['focused'],
    detrimental: [],
  },
  Roping: {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Team Penning': {
    beneficial: ['focused'],
    detrimental: [],
  },
  Rodeo: {
    beneficial: [],
    detrimental: [],
  },
  Hunter: {
    beneficial: [],
    detrimental: [],
  },
  Saddleseat: {
    beneficial: ['peopleTrusting', 'focused'],
    detrimental: [],
  },
  Endurance: {
    beneficial: ['focused'],
    detrimental: [],
  },
  Eventing: {
    beneficial: ['focused'],
    detrimental: [],
  },
  Dressage: {
    beneficial: ['focused', 'peopleTrusting'],
    detrimental: [],
  },
  'Show Jumping': {
    beneficial: ['focused'],
    detrimental: [],
  },
  Vaulting: {
    beneficial: ['peopleTrusting'],
    detrimental: [],
  },
  Polo: {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Cross Country': {
    beneficial: [],
    detrimental: [],
  },
  'Combined Driving': {
    beneficial: ['peopleTrusting', 'focused'],
    detrimental: [],
  },
  'Fine Harness': {
    beneficial: ['focused'],
    detrimental: [],
  },
  // Gaited is gated by the breed, never a trait (owner ruling 2026-10-19,
  // Equoria-uszhf): utils/gaitedBreed.mjs.
  Gaited: {
    beneficial: [],
    detrimental: [],
  },
  Gymkhana: {
    beneficial: ['focused'],
    detrimental: [],
  },
  Steeplechase: {
    beneficial: [],
    detrimental: [],
  },
  Racing: {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Harness Racing': {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Pleasure Driving': {
    beneficial: ['peopleTrusting', 'focused'],
    detrimental: [],
  },
};

/** Return the public configuration for one of the 24 competition disciplines. */
export function getDisciplineConfig(discipline) {
  if (!isKnownDiscipline(discipline)) {
    throw new Error(`Unknown discipline: ${discipline}`);
  }
  const { beneficial, detrimental } = traitsByDiscipline[discipline];
  return {
    beneficial: braveFavorsDiscipline(discipline)
      ? [...beneficial, braveTraitKey]
      : [...beneficial],
    detrimental: [...detrimental],
    stats: [...getDisciplineStats(discipline)],
  };
}
