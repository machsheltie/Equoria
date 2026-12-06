import { getDisciplineStats, isKnownDiscipline } from './disciplineRules.mjs';

// Discipline metadata returned by GET /competition/disciplines. The scorer
// reads its own ruled modifiers, and the stat triples come from disciplineRules.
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
    beneficial: ['brave', 'focused'],
    detrimental: ['fearful'],
  },
  'Barrel Racing': {
    beneficial: ['focused', 'brave'],
    detrimental: [],
  },
  Roping: {
    beneficial: ['focused'],
    detrimental: [],
  },
  'Team Penning': {
    beneficial: ['resilient', 'focused'],
    detrimental: [],
  },
  Rodeo: {
    beneficial: ['brave', 'resilient'],
    detrimental: ['fearful'],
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
    beneficial: ['resilient', 'focused'],
    detrimental: [],
  },
  Eventing: {
    beneficial: ['brave', 'resilient', 'focused'],
    detrimental: ['fearful'],
  },
  Dressage: {
    beneficial: ['focused', 'peopleTrusting'],
    detrimental: [],
  },
  'Show Jumping': {
    beneficial: ['brave', 'focused'],
    detrimental: ['fearful'],
  },
  Vaulting: {
    beneficial: ['peopleTrusting'],
    detrimental: [],
  },
  Polo: {
    beneficial: ['brave', 'focused'],
    detrimental: ['fearful'],
  },
  'Cross Country': {
    beneficial: ['brave', 'resilient'],
    detrimental: ['fearful'],
  },
  'Combined Driving': {
    beneficial: ['peopleTrusting', 'resilient', 'focused'],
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
    beneficial: ['resilient', 'brave'],
    detrimental: ['fearful'],
  },
  Racing: {
    beneficial: ['focused', 'brave', 'resilient'],
    detrimental: [],
  },
  'Harness Racing': {
    beneficial: ['resilient', 'focused'],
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
    beneficial: [...beneficial],
    detrimental: [...detrimental],
    stats: [...getDisciplineStats(discipline)],
  };
}
