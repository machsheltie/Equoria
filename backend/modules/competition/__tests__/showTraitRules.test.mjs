/**
 * showTraitRules.test.mjs (Equoria-suky9, owner ruling Q-DESK-599 A)
 *
 * The public discipline lists come from the rule data the scorer uses. This file holds the
 * rule table to the rest of the game: every trait the trait effect matrix says changes a
 * ridden show score is either tied to a discipline (and so listed there) or named as not tied
 * to one, with a reason. A scoring trait added to the matrix without either fails here, so it
 * cannot be left out of the list by accident. The behaviour check against the real scorer is
 * disciplineConfigListsOnlyAppliedTraits.test.mjs.
 */
import { describe, it, expect } from '@jest/globals';
import { traitEffectMatrix } from '../../traits/index.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { disciplineShowTraitRules, showTraitLists, showTraitsNotTiedToDiscipline } from '../rules/showTraitRules.mjs';

const scoringTraits = Object.entries(traitEffectMatrix)
  .filter(([, row]) => row.effects.some(effect => effect.loop === 'riddenShowScoring'))
  .map(([trait]) => trait)
  .sort();

describe('the show trait rules account for every scoring trait', () => {
  it('ties each scoring trait to a discipline or says why not, never both', () => {
    const tied = disciplineShowTraitRules.map(rule => rule.trait);
    const notTied = Object.keys(showTraitsNotTiedToDiscipline);
    expect(tied.filter(trait => notTied.includes(trait))).toEqual([]);
    expect([...tied, ...notTied].sort()).toEqual(scoringTraits);
  });

  it('gives every untied trait a reason', () => {
    for (const [trait, reason] of Object.entries(showTraitsNotTiedToDiscipline)) {
      expect([trait, typeof reason === 'string' && reason.trim().length > 0]).toEqual([trait, true]);
    }
  });

  it('gives each rule a direction and a discipline test', () => {
    for (const rule of disciplineShowTraitRules) {
      expect([rule.trait, ['raises', 'lowers'].includes(rule.direction)]).toEqual([rule.trait, true]);
      expect([rule.trait, typeof rule.appliesIn]).toEqual([rule.trait, 'function']);
    }
  });

  it('builds a list for each of the 24 disciplines and rejects any other name', () => {
    expect(competitionDisciplines).toHaveLength(24);
    for (const discipline of competitionDisciplines) {
      const { favored, penalized } = showTraitLists(discipline);
      expect(favored.filter(trait => penalized.includes(trait))).toEqual([]);
    }
    expect(() => showTraitLists('Underwater Polo')).toThrow(/Unknown discipline/);
  });
});
