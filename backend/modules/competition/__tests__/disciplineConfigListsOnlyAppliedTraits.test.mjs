/**
 * disciplineConfigListsOnlyAppliedTraits.test.mjs (Equoria-suky9)
 *
 * Old contract (Equoria-suky9, 2026-12-08): the list named only Brave, so it was truthful but
 * incomplete. New ruling (owner Q-DESK-599 A, 2026-12-11): a show's trait list names EVERY
 * trait that changes the score there (Biddable, Excitable, Fragile, Confident as well as
 * Brave), built from the same rules the scorer uses. So this file now holds the list to the
 * real scorer both ways: nothing listed that does not move the score, nothing that moves it
 * left out.
 *
 * GET /competition/disciplines sends each discipline's `beneficial` and `detrimental` trait
 * lists. A list is a promise to the player that the trait matters in that discipline, so it
 * may name a trait only where the live scorer applies that trait there (bead acceptance:
 * an advertised effect needs a real consumer; explanations come from what is applied).
 *
 * Old contract: People Trusting and Focused were listed as beneficial in most disciplines
 * though no show rule ever applied either (Focused is a training effect, People Trusting a
 * familiarity one). Brave was the one generated, truthful entry.
 *
 * Real scorer (scoreShowEntries), no mocks: for every discipline and every listed trait, the
 * same horse with that one trait active must score above (beneficial) or below
 * (detrimental) the horse without it.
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
    'flexibility',
    'obedience',
    'focus',
  ].map(stat => [stat, 100]),
);

/** One entry's score: given temperament, health Good, no rider, luck pinned to +6%. */
function score(discipline, traits, temperament = 'Steady') {
  const definitionType = trait => getTraitDefinition(trait)?.type;
  const epigeneticModifiers = {
    positive: traits.filter(t => definitionType(t) === 'positive'),
    negative: traits.filter(t => definitionType(t) === 'negative'),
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
          name: 'TestFixture-suky9-config',
          temperament,
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...stats,
        },
      },
    ],
    assignmentByHorseId: new Map(),
    rng: () => 0.5,
  });
  return result.score;
}

/**
 * What one active trait does to the score of a horse of each probe temperament, found by
 * running the real scorer: +1 raises it, -1 lowers it, 0 leaves it. Two temperaments because
 * Confident acts only on a Nervous horse; no rider and a fixed luck roll, so a trait that
 * follows a rider or a roll (Heart, Competitive, Fearful, Insecure, Skittish, Resilient) does
 * not move the score here and is not tied to a discipline.
 */
const probeTemperaments = ['Steady', 'Nervous'];

function direction(discipline, trait) {
  let result = 0;
  for (const temperament of probeTemperaments) {
    const plain = score(discipline, [], temperament);
    const withTrait = score(discipline, [trait], temperament);
    if (withTrait !== plain) {
      result = Math.sign(withTrait - plain);
    }
  }
  return result;
}

describe('the public discipline config names every trait that changes the score there', () => {
  it.each(competitionDisciplines)('%s: the lists equal what the scorer does', discipline => {
    const { beneficial, detrimental } = getDisciplineConfig(discipline);
    const raises = traitRosterIds.filter(trait => direction(discipline, trait) > 0);
    const lowers = traitRosterIds.filter(trait => direction(discipline, trait) < 0);
    expect({ discipline, beneficial: [...beneficial].sort(), detrimental: [...detrimental].sort() }).toEqual({
      discipline,
      beneficial: raises.sort(),
      detrimental: lowers.sort(),
    });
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
