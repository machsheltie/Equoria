/**
 * disciplineConfigListsOnlyAppliedTraits.test.mjs (Equoria-suky9, Equoria-i1t2k)
 *
 * Old contract (Equoria-suky9, 2026-12-08): the list named only Brave, so it was truthful but
 * incomplete. Old contract (2026-12-11, Codex round-1212a r2 F1): the list named the
 * discipline-bound traits (Biddable, Brave, Confident, Excitable, Fragile) and left out Heart,
 * Competitive, Fearful, Insecure, Skittish and Resilient as "same in every discipline"; this
 * guard scored with no rider, a luck roll fixed at 0.5 and one trait at a time, so it could
 * not see any of the six and passed.
 *
 * Ruling (owner Q-DESK-599 A, 2026-12-11): a show's trait list names EVERY trait that changes
 * the score there, built from the same rules the scorer uses. A trait that follows the rider
 * (Competitive, Fearful, Insecure), a roll (Heart, Skittish) or another trait's penalty
 * (Resilient) changes the score there, so the list names it.
 *
 * GET /competition/disciplines sends each discipline's `beneficial` and `detrimental` trait
 * lists. A list is a promise to the player that the trait matters in that discipline, so it
 * names a trait exactly where the live scorer lets that trait move the score.
 *
 * Real scorer (scoreShowEntries), no mocks. For every discipline the same horse is scored
 * with and without each roster trait across the situations that make a trait act: no rider
 * and a rider of each personality (Competitive rewards a Competitive rider; Fearful and
 * Insecure take points with a Daring or Competitive one), luck and startle rolls that are low,
 * middle and high (Heart needs a low luck roll, Skittish a low startle roll), a Steady and a
 * Nervous horse (Confident), and with each negative trait already on the horse (Resilient
 * needs a penalty to cancel). A trait that raises the score in any of them must be in
 * `beneficial`, one that lowers it in `detrimental`, and nothing else is listed.
 */
import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { getTraitDefinition, traitRosterIds } from '../../traits/index.mjs';

const stats = Object.fromEntries(
  [
    'speed',
    'stamina',
    'agility',
    'balance',
    'precision',
    'intelligence',
    'boldness',
    'strength',
    'flexibility',
    'obedience',
    'focus',
  ].map(stat => [stat, 100]),
);

const traitType = trait => getTraitDefinition(trait)?.type;

/** Every rider situation: none, then one rider of each personality (a working Rookie). */
const riderPersonalities = ['daring', 'methodical', 'intuitive', 'competitive'];
const riders = [
  null,
  ...riderPersonalities.map(personality => ({
    id: 9,
    firstName: 'TestFixture',
    lastName: `${personality}-rider`,
    personality,
    starLevel: 'rookie',
    prestige: 0,
    retired: false,
  })),
];

/**
 * Constant rng answers. 0 gives the lowest luck roll (+1%, which Heart lifts) and a startle
 * roll below the startle chance (Skittish startles); 0.5 gives +6% and no startle; 0.99 gives
 * the top luck roll and no startle.
 */
const rngs = [0, 0.5, 0.99];

/** A Steady horse and a Nervous one (Confident acts only on a Nervous horse). */
const temperaments = ['Steady', 'Nervous'];

const negativeTraits = traitRosterIds.filter(trait => traitType(trait) === 'negative');

/** The horse carries nothing, or one negative trait (a penalty for Resilient to cancel). */
const companionSets = [[], ...negativeTraits.map(trait => [trait])];

/** One entry's score through the real scorer. */
function score({ discipline, traits, temperament, rider, rngValue }) {
  const epigeneticModifiers = {
    positive: traits.filter(trait => traitType(trait) === 'positive'),
    negative: traits.filter(trait => traitType(trait) === 'negative'),
    hidden: [],
    dormant: [],
  };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-i1t2k-config',
          temperament,
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...stats,
        },
      },
    ],
    assignmentByHorseId: rider === null ? new Map() : new Map([[1, { riderId: rider.id, rider }]]),
    rng: () => rngValue,
  });
  return result.score;
}

/**
 * How each roster trait moves the score of one discipline over every situation above:
 * a Map from trait to the set of directions seen (+1 raises, -1 lowers). A trait that never
 * moves the score is absent.
 */
function directionsSeen(discipline) {
  const seen = new Map();
  for (const rider of riders) {
    for (const rngValue of rngs) {
      for (const temperament of temperaments) {
        for (const companions of companionSets) {
          const situation = { discipline, temperament, rider, rngValue };
          const without = score({ ...situation, traits: companions });
          for (const trait of traitRosterIds) {
            if (companions.includes(trait)) {
              continue;
            }
            const withTrait = score({ ...situation, traits: [...companions, trait] });
            if (withTrait !== without) {
              seen.set(trait, (seen.get(trait) ?? new Set()).add(Math.sign(withTrait - without)));
            }
          }
        }
      }
    }
  }
  return seen;
}

const sorted = list => [...list].sort();

describe('the public discipline config names every trait that changes the score there', () => {
  it.each(competitionDisciplines)('%s: the lists equal what the scorer does', discipline => {
    const { beneficial, detrimental } = getDisciplineConfig(discipline);
    const seen = directionsSeen(discipline);
    const raises = [...seen].filter(([, signs]) => signs.has(1) && !signs.has(-1)).map(([trait]) => trait);
    const lowers = [...seen].filter(([, signs]) => signs.has(-1) && !signs.has(1)).map(([trait]) => trait);
    const both = [...seen].filter(([, signs]) => signs.size > 1).map(([trait]) => trait);
    expect({ discipline, both }).toEqual({ discipline, both: [] });
    expect({ discipline, beneficial: sorted(beneficial), detrimental: sorted(detrimental) }).toEqual({
      discipline,
      beneficial: sorted(raises),
      detrimental: sorted(lowers),
    });
  });

  it('the probes see all six traits the ruling added moving the score (the guard is not vacuous)', () => {
    const seen = directionsSeen('Dressage');
    for (const trait of ['heart', 'competitive', 'fearful', 'insecure', 'skittish', 'resilient']) {
      expect([trait, seen.has(trait)]).toEqual([trait, true]);
    }
  });

  it('names Biddable, Excitable, Fragile and Brave somewhere (the ruling Q-DESK-599 named them)', () => {
    const everything = competitionDisciplines.flatMap(discipline => {
      const { beneficial, detrimental } = getDisciplineConfig(discipline);
      return [...beneficial, ...detrimental];
    });
    for (const trait of ['biddable', 'excitable', 'fragile', 'brave']) {
      expect([trait, everything.includes(trait)]).toEqual([trait, true]);
    }
  });

  it('lists only roster traits', () => {
    for (const discipline of competitionDisciplines) {
      const { beneficial, detrimental } = getDisciplineConfig(discipline);
      for (const trait of [...beneficial, ...detrimental]) {
        expect([discipline, trait, getTraitDefinition(trait) !== null]).toEqual([discipline, trait, true]);
      }
    }
  });
});
