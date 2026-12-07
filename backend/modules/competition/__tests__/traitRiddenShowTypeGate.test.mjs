/**
 * traitRiddenShowTypeGate.test.mjs (Equoria-tm61p)
 *
 * Owner ruling 2026-12-07 (Q-DESK-450): conformation and parade classes never use a
 * horse's normal traits, even when a show row carries a ridden discipline name.
 * Fragile, Biddable, Competitive and Excitable share one guard (isRiddenShowType in
 * disciplineRules.mjs): only ridden show types carry their discipline percent terms,
 * and ridden shows score identically to before.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, isRiddenShowType, temperamentMatrix } from '../rules/disciplineRules.mjs';
import { fragilePercent } from '../rules/fragilePenalty.mjs';
import { biddablePercent } from '../rules/biddableAffinity.mjs';
import { competitivePercent } from '../rules/competitiveRiderSynergy.mjs';
import { excitablePercent } from '../rules/excitablePenalty.mjs';

const flat = v => ({
  speed: v,
  stamina: v,
  agility: v,
  balance: v,
  precision: v,
  intelligence: v,
  boldness: v,
  flexibility: v,
  obedience: v,
  focus: v,
});

const rollFive = () => 0.4; // rollLuckPercent gives +5%

const competitiveRider = {
  id: 9,
  firstName: 'TestFixture',
  lastName: 'tm61p-rider',
  personality: 'competitive',
  starLevel: 'rookie',
  prestige: 0,
  retired: false,
};

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const allFourTraits = {
  positive: ['biddable', 'competitive'],
  negative: ['fragile', 'excitable'],
  hidden: [],
  dormant: [],
};

function scoreOne(show, epigeneticModifiers, withRider = false) {
  const assignmentByHorseId = withRider
    ? new Map([[1, { riderId: competitiveRider.id, rider: competitiveRider }]])
    : new Map();
  const [result] = scoreShowEntries({
    show: { id: 0, ...show },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-tm61p-unit',
          temperament: 'Calm',
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId,
    rng: rollFive,
  });
  return result;
}

describe('shared isRiddenShowType guard (Equoria-tm61p)', () => {
  it('accepts ridden and omitted/null showType, and rejects parade, conformation and other values', () => {
    expect(isRiddenShowType('ridden')).toBe(true);
    expect(isRiddenShowType(undefined)).toBe(true);
    expect(isRiddenShowType(null)).toBe(true);
    expect(isRiddenShowType()).toBe(true);

    expect(isRiddenShowType('parade')).toBe(false);
    expect(isRiddenShowType('conformation')).toBe(false);
    expect(isRiddenShowType('')).toBe(false);
    expect(isRiddenShowType('Ridden')).toBe(false);
    expect(isRiddenShowType('exhibition')).toBe(false);
  });

  it('gates Fragile, Biddable, Competitive and Excitable consistently on showType', () => {
    for (const allowed of ['ridden', undefined, null]) {
      expect(fragilePercent('Eventing', true, allowed)).toBe(-1);
      expect(biddablePercent('Eventing', true, temperamentMatrix, allowed)).toBe(3);
      expect(competitivePercent('Eventing', true, competitiveRider, allowed)).toBe(3);
      expect(excitablePercent('Eventing', true, allowed)).toBe(-3);
    }

    for (const blocked of ['parade', 'conformation', '', 'Ridden']) {
      expect(fragilePercent('Eventing', true, blocked)).toBe(0);
      expect(biddablePercent('Eventing', true, temperamentMatrix, blocked)).toBe(0);
      expect(competitivePercent('Eventing', true, competitiveRider, blocked)).toBe(0);
      expect(excitablePercent('Eventing', true, blocked)).toBe(0);
    }
  });
});

describe('scoreShowEntries gates all four trait terms on ridden showType across all 24 disciplines', () => {
  it.each(competitionDisciplines)('%s: parade and conformation record 0 for all four traits', discipline => {
    for (const showType of ['parade', 'conformation']) {
      const plain = scoreOne({ discipline, showType }, none, true);
      const withTraits = scoreOne({ discipline, showType }, allFourTraits, true);
      expect(withTraits.breakdown).toMatchObject({
        fragilePercent: 0,
        biddablePercent: 0,
        competitivePercent: 0,
        excitablePercent: 0,
      });
      expect(withTraits.score).toBe(plain.score);
      expect(withTraits.breakdown).toEqual(plain.breakdown);
    }
  });

  it.each(competitionDisciplines)('%s: explicit ridden and default showType score identically', discipline => {
    const explicitRidden = scoreOne({ discipline, showType: 'ridden' }, allFourTraits, true);
    const defaultRidden = scoreOne({ discipline }, allFourTraits, true);
    expect(explicitRidden.score).toBe(defaultRidden.score);
    expect(explicitRidden.breakdown).toEqual(defaultRidden.breakdown);
  });
});
