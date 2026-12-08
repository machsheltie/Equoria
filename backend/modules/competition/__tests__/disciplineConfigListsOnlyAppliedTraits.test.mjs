/**
 * disciplineConfigListsOnlyAppliedTraits.test.mjs (Equoria-suky9)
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
import { getTraitDefinition } from '../../traits/index.mjs';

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

/** One entry's score: Steady temperament, health Good, no rider, luck pinned to +6%. */
function score(discipline, traits) {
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
          temperament: 'Steady',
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

describe('the public discipline config names a trait only where the scorer applies it', () => {
  it.each(competitionDisciplines)('%s', discipline => {
    const { beneficial, detrimental } = getDisciplineConfig(discipline);
    const plain = score(discipline, []);
    for (const trait of beneficial) {
      expect([discipline, 'beneficial', trait, score(discipline, [trait]) > plain]).toEqual([
        discipline,
        'beneficial',
        trait,
        true,
      ]);
    }
    for (const trait of detrimental) {
      expect([discipline, 'detrimental', trait, score(discipline, [trait]) < plain]).toEqual([
        discipline,
        'detrimental',
        trait,
        true,
      ]);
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
