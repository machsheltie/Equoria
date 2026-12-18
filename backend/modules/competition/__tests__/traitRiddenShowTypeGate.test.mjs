/**
 * traitRiddenShowTypeGate.test.mjs (Equoria-tm61p, Equoria-nt94k)
 *
 * Owner ruling 2026-12-07 (Q-DESK-450): conformation and parade classes never use a
 * horse's normal traits, even when a show row carries a ridden discipline name.
 * Fragile, Biddable, Competitive and Excitable share one guard (isRiddenShowType in
 * disciplineRules.mjs) and one options-object signature ({ discipline, active, showType }):
 * only ridden show types carry their discipline percent terms, unknown showType values
 * throw instead of silently dropping effects, and legacy/misordered calls throw TypeError
 * instead of silently returning 0. Ridden shows score identically to before.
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
  strength: v,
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

describe('shared isRiddenShowType guard (Equoria-tm61p, Equoria-nt94k)', () => {
  // Old contract (tm61p): isRiddenShowType returned false for unknown values like '',
  // 'Ridden' and 'exhibition'. New contract (Equoria-nt94k): known values are 'ridden',
  // 'conformation', 'parade', null and undefined; any other value throws a clear Error
  // instead of silently dropping trait effects.
  it('accepts ridden and omitted/null showType, returns false for parade and conformation, and throws on unknown values', () => {
    expect(isRiddenShowType('ridden')).toBe(true);
    expect(isRiddenShowType(undefined)).toBe(true);
    expect(isRiddenShowType(null)).toBe(true);
    expect(isRiddenShowType()).toBe(true);

    expect(isRiddenShowType('parade')).toBe(false);
    expect(isRiddenShowType('conformation')).toBe(false);

    for (const unknown of ['', 'Ridden', 'exhibition', 'Parade', 123, true, {}]) {
      expect(() => isRiddenShowType(unknown)).toThrow(/Unknown showType/);
    }
  });

  it('gates Fragile, Biddable, Competitive and Excitable consistently with one options-object signature', () => {
    for (const allowed of ['ridden', undefined, null]) {
      expect(fragilePercent({ discipline: 'Eventing', active: true, showType: allowed })).toBe(-1);
      expect(
        biddablePercent({
          discipline: 'Eventing',
          active: true,
          showType: allowed,
          matrix: temperamentMatrix,
        }),
      ).toBe(3);
      expect(
        competitivePercent({
          discipline: 'Eventing',
          active: true,
          rider: competitiveRider,
          showType: allowed,
        }),
      ).toBe(3);
      expect(excitablePercent({ discipline: 'Eventing', active: true, showType: allowed })).toBe(-3);
    }

    for (const blocked of ['parade', 'conformation']) {
      expect(fragilePercent({ discipline: 'Eventing', active: true, showType: blocked })).toBe(0);
      expect(
        biddablePercent({
          discipline: 'Eventing',
          active: true,
          showType: blocked,
          matrix: temperamentMatrix,
        }),
      ).toBe(0);
      expect(
        competitivePercent({
          discipline: 'Eventing',
          active: true,
          rider: competitiveRider,
          showType: blocked,
        }),
      ).toBe(0);
      expect(excitablePercent({ discipline: 'Eventing', active: true, showType: blocked })).toBe(0);
    }

    for (const unknown of ['', 'Ridden', 'exhibition']) {
      for (const active of [true, false]) {
        expect(() => fragilePercent({ discipline: 'Eventing', active, showType: unknown })).toThrow(/Unknown showType/);
        expect(() =>
          biddablePercent({
            discipline: 'Eventing',
            active,
            showType: unknown,
            matrix: temperamentMatrix,
          }),
        ).toThrow(/Unknown showType/);
        expect(() =>
          competitivePercent({
            discipline: 'Eventing',
            active,
            rider: competitiveRider,
            showType: unknown,
          }),
        ).toThrow(/Unknown showType/);
        expect(() => excitablePercent({ discipline: 'Eventing', active, showType: unknown })).toThrow(
          /Unknown showType/,
        );
      }
    }
  });

  it('rejects misordered or legacy positional calls instead of silently zeroing Biddable or other traits', () => {
    // Previously, passing showType as the 3rd arg to Biddable treated 'ridden' as the
    // temperament matrix and silently returned 0 even in ridden shows.
    expect(() => biddablePercent('Eventing', true, 'ridden')).toThrow(TypeError);
    expect(() => biddablePercent('Eventing', true, temperamentMatrix, 'ridden')).toThrow(TypeError);
    expect(() => fragilePercent('Eventing', true, 'ridden')).toThrow(TypeError);
    expect(() => competitivePercent('Eventing', true, competitiveRider, 'ridden')).toThrow(TypeError);
    expect(() => excitablePercent('Eventing', true, 'ridden')).toThrow(TypeError);

    // Non-object, missing, array, stray trailing arg, missing active, or unknown key.
    for (const fn of [fragilePercent, biddablePercent, competitivePercent, excitablePercent]) {
      expect(() => fn()).toThrow(TypeError);
      expect(() => fn(null)).toThrow(TypeError);
      expect(() => fn(['Eventing', true])).toThrow(TypeError);
      expect(() => fn({ discipline: 'Eventing', active: true }, 'parade')).toThrow(TypeError);
      expect(() => fn({ discipline: 'Eventing' })).toThrow(TypeError);
      expect(() => fn({ discipline: 'Eventing', active: true, showtype: 'parade' })).toThrow(TypeError);
    }

    expect(() => biddablePercent({ discipline: 'Eventing', active: true, matrix: 'ridden' })).toThrow(TypeError);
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

  it('throws on an unknown showType whether horses have traits, have none, or entries is empty', () => {
    for (const unknown of ['', 'Ridden', 'exhibition']) {
      expect(() => scoreOne({ discipline: 'Eventing', showType: unknown }, allFourTraits, true)).toThrow(
        /Unknown showType/,
      );
      expect(() => scoreOne({ discipline: 'Eventing', showType: unknown }, none, false)).toThrow(/Unknown showType/);
      expect(() =>
        scoreShowEntries({
          show: { id: 0, discipline: 'Eventing', showType: unknown },
          entries: [],
          assignmentByHorseId: new Map(),
          rng: rollFive,
        }),
      ).toThrow(/Unknown showType/);
    }
  });
});
