/**
 * showTraitRules.test.mjs (Equoria-suky9, Equoria-i1t2k; owner ruling Q-DESK-599 A)
 *
 * The public discipline lists come from the rule functions the scorer uses. This file holds
 * the rule table to the rest of the game: every trait the trait effect matrix says changes a
 * ridden show score has a rule in the table, so a scoring trait added to the matrix without
 * one fails here and cannot be left out of the lists by accident. The behaviour check against
 * the real scorer is disciplineConfigListsOnlyAppliedTraits.test.mjs.
 *
 * Old contract: Heart, Competitive, Fearful, Insecure, Skittish and Resilient were named in
 * `showTraitsNotTiedToDiscipline` with a reason and left out of every list because their
 * effect is the same in every discipline. Ruling Q-DESK-599 A (2026-12-11): a show's list
 * names every trait that changes the score there, so they are in the table and in the lists.
 */
import { describe, it, expect } from '@jest/globals';
import { traitEffectMatrix } from '../../traits/index.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { disciplineShowTraitRules, showTraitLists } from '../rules/showTraitRules.mjs';

const scoringTraits = Object.entries(traitEffectMatrix)
  .filter(([, row]) => row.effects.some(effect => effect.loop === 'riddenShowScoring'))
  .map(([trait]) => trait)
  .sort();

describe('the show trait rules account for every scoring trait', () => {
  it('has exactly one rule for each trait the matrix says changes a ridden score', () => {
    const ruled = disciplineShowTraitRules.map(rule => rule.trait);
    expect(new Set(ruled).size).toBe(ruled.length);
    expect([...ruled].sort()).toEqual(scoringTraits);
  });

  it('gives each rule an effect read from the scorer, as a number of percent points', () => {
    for (const rule of disciplineShowTraitRules) {
      expect([rule.trait, typeof rule.effectIn]).toEqual([rule.trait, 'function']);
      for (const discipline of competitionDisciplines) {
        expect([rule.trait, discipline, Number.isFinite(rule.effectIn(discipline))]).toEqual([
          rule.trait,
          discipline,
          true,
        ]);
      }
    }
  });

  it('names the traits that act the same in every discipline in all 24 lists, with the right sign', () => {
    for (const discipline of competitionDisciplines) {
      const { favored, penalized } = showTraitLists(discipline);
      for (const trait of ['heart', 'competitive', 'resilient']) {
        expect([discipline, trait, favored.includes(trait)]).toEqual([discipline, trait, true]);
      }
      for (const trait of ['fearful', 'insecure', 'skittish']) {
        expect([discipline, trait, penalized.includes(trait)]).toEqual([discipline, trait, true]);
      }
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
