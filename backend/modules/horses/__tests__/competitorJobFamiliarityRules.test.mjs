/**
 * Equoria-prcv0 (owner ruling Q-DESK-977 A): the Competitor job adds 1 familiarity a day for
 * a rider or trainer pair, still never more than 5 a day, and nothing for a groom (groom
 * familiarity counts in Conformation Shows, Q-DESK-480). Pure rule: dailyFamiliarityGain.
 */

import { describe, it, expect } from '@jest/globals';
import { groomPersonalityValues, horseTemperamentValues } from '../../../constants/schema.mjs';
import { trainerCompatibility } from '../../../constants/trainerCompatibility.mjs';
import { dailyFamiliarityGain } from '../services/staffFamiliarityRules.mjs';

const day = ({ traits = [], dayNumber = 20, ...input }) =>
  dailyFamiliarityGain({ activeTraits: new Set(traits), dayNumber, ...input });
const points = result => result.breakdown.map(line => [line.key, line.points]);
const neutral = {
  rider: { kind: 'rider', staffPersonality: 'methodical', horseTemperament: 'Calm' },
  trainer: { kind: 'trainer', staffPersonality: 'focused', horseTemperament: 'Calm' },
};
const suitedTrainer = { kind: 'trainer', staffPersonality: 'patient', horseTemperament: 'Stubborn' };

describe('familiarity with the Competitor job', () => {
  it.each(['rider', 'trainer'])('a neutral %s day is 3 with the job and 2 without', kind => {
    const without = day(neutral[kind]);
    const competitor = day({ ...neutral[kind], competitorJob: true });
    expect(without.gain).toBe(2);
    expect(competitor.gain).toBe(3);
    expect(points(competitor)).toEqual([
      ['timeTogether', 2],
      ['competitor', 1],
    ]);
    expect(competitor.breakdown[1].label).toBe('Competitor');
  });

  it('a day already at 5 stays 5 and says so', () => {
    const result = day({ ...suitedTrainer, traits: ['affectionate'], competitorJob: true });
    expect(result.gain).toBe(5);
    expect(points(result).slice(-2)).toEqual([
      ['competitor', 1],
      ['dailyLimit', -1],
    ]);
  });

  it('a day already over 5 carries one limit line', () => {
    const result = day({
      ...suitedTrainer,
      traits: ['affectionate', 'insecure'],
      dayNumber: 1,
      competitorJob: true,
    });
    expect(result.gain).toBe(5);
    expect(result.breakdown.filter(line => line.key === 'dailyLimit').map(l => l.points)).toEqual([-2]);
  });

  it('a clashing day that comes to nothing still gains the 1', () => {
    const clash = {
      kind: 'rider',
      staffPersonality: 'daring',
      horseTemperament: 'Calm',
      traits: ['fearful', 'skittish'],
    };
    expect(day(clash).gain).toBe(0);
    expect(day({ ...clash, competitorJob: true }).gain).toBe(1);
  });

  it('every mix: a rider or trainer day is one more, up to 5; a groom day is unchanged', () => {
    const traits = [
      'insecure',
      'excitable',
      'brave',
      'skittish',
      'confident',
      'affectionate',
      'playful',
      'adaptable',
      'resilient',
      'aloof',
      'fearful',
    ];
    const personalities = {
      rider: ['daring', 'competitive', 'methodical'],
      trainer: Object.keys(trainerCompatibility),
      groom: [...groomPersonalityValues],
    };
    const wrong = [];
    for (let mix = 0; mix < 2 ** traits.length; mix += 1) {
      const activeTraits = new Set(traits.filter((_, i) => mix & (1 << i)));
      for (const [kind, list] of Object.entries(personalities)) {
        for (const staffPersonality of list) {
          for (const horseTemperament of horseTemperamentValues) {
            const input = {
              kind,
              staffPersonality,
              horseTemperament,
              activeTraits,
              dayNumber: 1,
              foalEnrichment: true,
            };
            const without = dailyFamiliarityGain(input);
            const competitor = dailyFamiliarityGain({ ...input, competitorJob: true });
            const sum = competitor.breakdown.reduce((n, line) => n + line.points, 0);
            const limits = competitor.breakdown.filter(line => line.key === 'dailyLimit').length;
            const raw = without.breakdown
              .filter(line => line.key !== 'dailyLimit')
              .reduce((n, line) => n + line.points, 0);
            const right =
              sum === competitor.gain &&
              limits <= 1 &&
              (kind === 'groom'
                ? JSON.stringify(competitor) === JSON.stringify(without)
                : competitor.gain === Math.min(5, Math.max(0, raw) + 1));
            if (!right) {
              wrong.push({ kind, staffPersonality, horseTemperament, traits: [...activeTraits] });
            }
          }
        }
      }
    }
    expect(wrong.slice(0, 3)).toEqual([]);
  });
});
