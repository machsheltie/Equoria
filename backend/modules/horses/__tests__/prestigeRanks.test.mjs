/**
 * Equoria-jyf8c.4: the Prestige words that more than one part of the game shares: the six
 * ranks in order, which kind of competition a result belongs to, and how far up the ladder
 * each event class counts. Pure functions, no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  credentialLevelOf,
  overallPrestigeScope,
  prestigeRankAtLeast,
  prestigeRanks,
  prestigeScopeOf,
} from '../../../constants/prestigeRanks.mjs';
import { competitionDisciplines } from '../../competition/index.mjs';
import { disciplineTypeOf } from '../../../utils/competitionEntryRules.mjs';
import { horsePrestigeRules } from '../services/horsePrestige.mjs';

describe('the six ranks', () => {
  it('are in the order of the Bible ladder, lowest first', () => {
    expect(prestigeRanks).toEqual(['recognized', 'accomplished', 'distinguished', 'elite', 'renowned', 'legendary']);
  });

  it('a rank is enough for itself and for every rank below it, and for none above', () => {
    prestigeRanks.forEach((held, heldAt) => {
      prestigeRanks.forEach((needed, neededAt) => {
        expect(prestigeRankAtLeast(held, needed)).toBe(heldAt >= neededAt);
      });
    });
  });

  it('a horse without a rank (null) is below Recognized', () => {
    expect(prestigeRankAtLeast(null, 'recognized')).toBe(false);
  });

  it.each([
    ['a held rank that was not read', undefined, 'elite'],
    ['a held rank the game does not know', 'champion', 'elite'],
    ['a needed rank that was not read', 'elite', undefined],
    ['a needed rank that is empty', 'elite', null],
    ['a needed rank the game does not know', 'elite', 'Elite'],
    ['a name every object has', 'toString', 'recognized'],
  ])('%s is an error, never a yes or a no', (_label, held, needed) => {
    expect(() => prestigeRankAtLeast(held, needed)).toThrow(/unknown Prestige rank/i);
  });
});

describe('the kind of competition a result belongs to', () => {
  it('a ridden result belongs to its own discipline', () => {
    expect(prestigeScopeOf({ showType: 'ridden', discipline: 'Dressage' })).toEqual({
      scopeKey: 'ridden/Dressage',
      showType: 'ridden',
      discipline: 'Dressage',
    });
  });

  it.each(['Dressage', 'Conformation', null])(
    'every Conformation Show is one kind, also with the discipline text %s',
    discipline => {
      expect(prestigeScopeOf({ showType: 'conformation', discipline })).toEqual({
        scopeKey: 'conformation/Conformation',
        showType: 'conformation',
        discipline: 'Conformation',
      });
    },
  );

  it.each(['Dressage', 'Reining'])('every Parade is one kind, also in %s', discipline => {
    expect(prestigeScopeOf({ showType: 'parade', discipline })).toEqual({
      scopeKey: 'parade/Parade',
      showType: 'parade',
      discipline: 'Parade',
    });
  });

  it('agrees with the entry rules on the kind of every show the game can hold', () => {
    expect(competitionDisciplines).toHaveLength(24);
    for (const showType of ['ridden', 'conformation', 'parade']) {
      for (const discipline of competitionDisciplines) {
        const show = { showType, discipline };
        expect(prestigeScopeOf(show).discipline).toBe(disciplineTypeOf(show));
      }
    }
  });

  it('all 24 ridden disciplines are a kind of their own', () => {
    const keys = competitionDisciplines.map(discipline => prestigeScopeOf({ showType: 'ridden', discipline }).scopeKey);
    expect(new Set(keys).size).toBe(24);
    expect(keys).toEqual(competitionDisciplines.map(discipline => `ridden/${discipline}`));
  });

  it('the overall scope has no show type and no discipline, as the database asks', () => {
    expect(overallPrestigeScope).toEqual({ scopeKey: 'overall', showType: null, discipline: null });
  });

  it.each([
    ['no show type', { discipline: 'Dressage' }],
    ['an empty show type', { showType: null, discipline: null }],
    ['an unknown show type', { showType: 'exhibition', discipline: 'Dressage' }],
    ['a ridden result without a discipline', { showType: 'ridden', discipline: null }],
    ['a ridden result with a blank discipline', { showType: 'ridden', discipline: ' ' }],
    ['a misspelled ridden discipline', { showType: 'ridden', discipline: 'Dresage' }],
    ['a ridden discipline in the wrong case', { showType: 'ridden', discipline: 'dressage' }],
    ['a ridden result named after another kind', { showType: 'ridden', discipline: 'Conformation' }],
  ])('%s is an error, never the overall scope', (_label, row) => {
    expect(() => prestigeScopeOf(row)).toThrow(/Prestige scope/i);
  });
});

describe('how far up the ladder an event class counts', () => {
  it.each([
    ['regular', null],
    ['seasonalEvent', null],
    ['qualifier', 'qualifier'],
    ['championship', 'championship'],
    ['prestigeInvitational', 'major'],
    ['registryChampionship', 'major'],
    ['seasonalChampionship', 'major'],
  ])('%s counts as %s', (eventClass, level) => {
    expect(credentialLevelOf(eventClass)).toBe(level);
  });

  it('knows every class the Prestige points know', () => {
    for (const eventClass of Object.keys(horsePrestigeRules.eventClassWeights)) {
      expect(() => credentialLevelOf(eventClass)).not.toThrow();
    }
  });

  it.each([undefined, null, 'clubShowcase', 'toString'])('%s is an error, never regular', eventClass => {
    expect(() => credentialLevelOf(eventClass)).toThrow(/unknown Prestige event class/i);
  });
});
// title probe
