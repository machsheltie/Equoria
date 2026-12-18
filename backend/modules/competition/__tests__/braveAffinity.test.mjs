/**
 * braveAffinity.test.mjs (Equoria-s5zpx)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A): Brave (Common, positive) scores +3% in a ridden
 * show only where the owner's temperament matrix marks Bold as good (+1), and 0% where Bold
 * is Neutral (0) or Negative (-1). Eligibility is read from the live matrix, never from a
 * second Brave list. Hidden or dormant Brave is inert, the term is applied once in the live
 * scorer (scoreShowEntries), and conformation and parade never use a horse's normal traits
 * (Q-DESK-450).
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. Health is Good (0%) and the rng is fixed to roll 5 (+5% luck):
 * score = round(100 x (1 + (5 + temperament + brave) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentMatrix, temperamentPercent } from '../rules/disciplineRules.mjs';
import { braveBonusPercent, bravePercent, braveTemperamentColumn, hasActiveBrave } from '../rules/braveAffinity.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { scoringHorseSelect } from '../shows/showOrdering.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { conformationEntryInputs } from './helpers/conformationEntryInputs.mjs';
import { getTraitDefinition, playerTraitDefinition, traitRosterIds } from '../../traits/index.mjs';

const flat = v => ({
  speed: v,
  stamina: v,
  agility: v,
  balance: v,
  precision: v,
  intelligence: v,
  boldness: v,
  strength: v,
  flexibility: v,
  obedience: v,
  focus: v,
});

const rollFive = () => 0.4; // rollLuckPercent gives 5
const temperament = 'Calm';

function scoreOne(discipline, epigeneticModifiers, showType) {
  const rngCalls = { count: 0 };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline, ...(showType === undefined ? {} : { showType }) },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-brave',
          temperament,
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId: new Map(),
    rng: () => {
      rngCalls.count += 1;
      return rollFive();
    },
  });
  return { ...result, rngCalls };
}

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: ['brave'], negative: [], hidden: [], dormant: [] };
const boldPositive = competitionDisciplines.filter(d => temperamentMatrix[d].Bold === 1);
const boldNotPositive = competitionDisciplines.filter(d => temperamentMatrix[d].Bold !== 1);

function expectedScore(discipline, braveTerm) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + braveTerm) / 100));
}

describe('Brave is the canonical trait; the old Bold trait key is gone', () => {
  it('is a canonical, positive, Common trait named Brave', () => {
    expect(getTraitDefinition('brave')).toMatchObject({ label: 'Brave', type: 'positive', rarity: 'common' });
  });

  it('no roster trait is keyed bold, in any case', () => {
    expect(traitRosterIds.filter(id => id.toLowerCase() === 'bold')).toEqual([]);
    expect(getTraitDefinition('bold')).toBeNull();
  });

  // Old contract: the numeric boldness stat was read by the ridden scorer (Cutting, Rodeo, Eventing,
  // Show Jumping, Polo, Cross Country and Steeplechase weighed it). New ruling (Equoria-10u77.3,
  // CHAT-1208-TEN-STAT): Boldness is not a performance stat; the scorer reads Strength instead.
  // The Brave +3% still reads the discipline's Bold temperament cell, never a stat.
  it('the ridden scorer reads the ten approved stats: Strength in, the numeric boldness stat out', () => {
    expect(scoringHorseSelect.strength).toBe(true);
    expect(scoringHorseSelect.boldness).toBeUndefined();
  });

  it("Brave's player definition makes no stress or refusal claim", () => {
    const text = JSON.stringify(playerTraitDefinition('brave'));
    expect(text).not.toMatch(/stress|refus/i);
  });
});

describe('Brave follows the Bold column of the live matrix', () => {
  it('reads the Bold column', () => {
    expect(braveTemperamentColumn).toBe('Bold');
    expect(braveBonusPercent).toBe(3);
  });

  it('the live matrix has disciplines on both sides, so the table below is not vacuous', () => {
    expect(boldPositive.length).toBeGreaterThan(0);
    expect(boldNotPositive.length).toBeGreaterThan(0);
    expect(boldPositive.length + boldNotPositive.length).toBe(24);
  });

  it('a changed matrix changes eligibility with no Brave list to edit', () => {
    expect(temperamentMatrix.Dressage.Bold).not.toBe(1);
    expect(bravePercent({ discipline: 'Dressage', active: true })).toBe(0);
    const raised = { ...temperamentMatrix, Dressage: { ...temperamentMatrix.Dressage, Bold: 1 } };
    expect(bravePercent({ discipline: 'Dressage', active: true, matrix: raised })).toBe(3);

    expect(temperamentMatrix.Roping.Bold).toBe(1);
    expect(bravePercent({ discipline: 'Roping', active: true })).toBe(3);
    const dropped = { ...temperamentMatrix, Roping: { ...temperamentMatrix.Roping, Bold: 0 } };
    expect(bravePercent({ discipline: 'Roping', active: true, matrix: dropped })).toBe(0);
  });

  it('Bold Neutral (0) and Negative (-1) both give 0', () => {
    for (const bold of [0, -1]) {
      const matrix = { Roping: { ...temperamentMatrix.Roping, Bold: bold } };
      expect(bravePercent({ discipline: 'Roping', active: true, matrix })).toBe(0);
    }
  });

  it('the public discipline list names Brave exactly where Bold is +1', () => {
    for (const discipline of competitionDisciplines) {
      const listed = getDisciplineConfig(discipline).beneficial.filter(t => t === 'brave');
      expect([discipline, listed]).toEqual([discipline, temperamentMatrix[discipline].Bold === 1 ? ['brave'] : []]);
    }
  });
});

describe('active Brave, every canonical discipline (table driven)', () => {
  it.each(competitionDisciplines)('%s', discipline => {
    const term = temperamentMatrix[discipline].Bold === 1 ? 3 : 0;
    const plain = scoreOne(discipline, none);
    const brave = scoreOne(discipline, active);
    expect(brave.breakdown.bravePercent).toBe(term);
    expect(plain.breakdown.bravePercent).toBe(0);
    expect(brave.score).toBe(expectedScore(discipline, term));
    expect(plain.score).toBe(expectedScore(discipline, 0));
    // The rest of the breakdown is untouched.
    const { bravePercent: _a, ...braveRest } = brave.breakdown;
    const { bravePercent: _b, ...plainRest } = plain.breakdown;
    expect(braveRest).toEqual(plainRest);
  });
});

describe('Brave that is not active is inert in every Bold-positive discipline', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Brave': { positive: [], negative: [], hidden: ['brave'], dormant: [] },
    'dormant Brave': { positive: [], negative: [], hidden: [], dormant: ['brave'] },
    'Brave listed both hidden and positive (corrupt row)': {
      positive: ['brave'],
      negative: [],
      hidden: ['brave'],
      dormant: [],
    },
    'Brave listed both dormant and positive (corrupt row)': {
      positive: ['brave'],
      negative: [],
      hidden: [],
      dormant: ['brave'],
    },
    'Brave in the negative list (wrong polarity)': { positive: [], negative: ['brave'], hidden: [], dormant: [] },
    'the retired bold key': { positive: ['bold'], negative: [], hidden: [], dormant: [] },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(boldPositive)(`${name}: %s`, discipline => {
      const { score, breakdown } = scoreOne(discipline, modifiers);
      expect(breakdown.bravePercent).toBe(0);
      expect(score).toBe(expectedScore(discipline, 0));
    });
  }
  it('hasActiveBrave is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveBrave(modifiers)).toBe(false);
    }
    expect(hasActiveBrave(active)).toBe(true);
  });
});

describe('the term is +3 once, in the percent sum', () => {
  it('draws one roll, records +3, and is not applied twice', () => {
    const { score, breakdown, rngCalls } = scoreOne('Show Jumping', active);
    expect(rngCalls.count).toBe(1);
    expect(breakdown.bravePercent).toBe(braveBonusPercent);
    expect(breakdown.luckPercent).toBe(5);
    expect(score).toBe(expectedScore('Show Jumping', 3));
  });

  it('a row that lists Brave twice still gets +3 once', () => {
    const twice = { positive: ['brave', 'brave'], negative: [], hidden: [], dormant: [] };
    const { score, breakdown } = scoreOne('Show Jumping', twice);
    expect(breakdown.bravePercent).toBe(3);
    expect(score).toBe(expectedScore('Show Jumping', 3));
  });

  // Old contract: a discipline outside the 24 scored on the flat five-stat base with this term at 0.
  // New ruling (Equoria-10u77.3): the scorer rejects it before any term is computed.
  it('a discipline outside the 24 is rejected by the scorer (was: a legacy discipline outside the 24 gets 0)', () => {
    expect(() => scoreOne('Legacy Trail Class', active)).toThrow(/unknown competition discipline/);
  });
});

describe('conformation and parade never use Brave (Q-DESK-450)', () => {
  it.each(boldPositive)('%s: parade and conformation record 0', discipline => {
    for (const showType of ['parade', 'conformation']) {
      expect(bravePercent({ discipline, active: true, showType })).toBe(0);
      const plain = scoreOne(discipline, none, showType);
      const brave = scoreOne(discipline, active, showType);
      expect(brave.breakdown.bravePercent).toBe(0);
      expect(brave.score).toBe(plain.score);
    }
    expect(bravePercent({ discipline, active: true, showType: 'ridden' })).toBe(3);
  });

  it('an unknown showType or a positional call throws instead of returning 0', () => {
    expect(() => bravePercent({ discipline: 'Roping', active: true, showType: 'trail' })).toThrow();
    expect(() => bravePercent('Roping', true)).toThrow(TypeError);
    expect(() => bravePercent({ discipline: 'Roping', active: 'yes' })).toThrow(TypeError);
  });

  it('a conformation score is the same with and without an active Brave', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-brave-conf',
      temperament: 'Bold',
      bondScore: 60,
      conformationScores: {
        head: 70,
        neck: 70,
        shoulders: 70,
        back: 70,
        legs: 70,
        hooves: 70,
        topline: 70,
        hindquarters: 70,
      },
      epigeneticModifiers: modifiers,
    });
    // Old contract: scored with a showHandlingSkill / personality groom (65/20/8/7).
    // Since Equoria-k1p62.9 (owner ruling Q-G6-FINAL) a horse's trait reaches a
    // conformation score only through a growth item of its groom that names it;
    // this groom's item names the horse's temperament, never the trait.
    const items = [{ kind: 'temperament', value: horse(none).temperament, sign: 'positive', revealed: false }];
    const score = h => calculateConformationShowScore(conformationEntryInputs(h, items));
    const plain = score(horse(none));
    const brave = score(horse(active));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(brave).toEqual(plain);
  });
});
