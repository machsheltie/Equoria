/**
 * Equoria-rqyh2: Playful in the shared horse–staff familiarity rules (owner ruling
 * 2026-12-07, Q-DESK-444): an active Playful horse under 3 gains +1 more familiarity
 * with its groom on a day the groom does one of the foal care schedule's activities with
 * it. One line, once a day (the day is the unit the rules compute), inside the shared
 * daily formula and before its 0..5 clamp. Riders and trainers get nothing from it; a
 * hidden or dormant Playful is inert.
 *
 * Playful is a trait of its own, not a staff pairing, so Adaptable, Resilient and Aloof
 * (which act on staff-personality points only) never touch it.
 *
 * Pure rules; the real-database path is playfulGroomFamiliarity.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  playfulFamiliarityRule,
  playfulGroomPoints,
} from '../services/staffFamiliarityRules.mjs';
import { getTraitDefinition } from '../../traits/index.mjs';

const traits = (...names) => new Set(names);
const gain = input =>
  dailyFamiliarityGain({
    kind: 'groom',
    staffPersonality: 'gentle',
    dayNumber: 30,
    horseTemperament: 'Independent',
    activeTraits: traits(),
    foalEnrichment: false,
    ...input,
  });
const keys = result => result.breakdown.map(line => line.key);
const pointsTotal = result => result.breakdown.reduce((sum, line) => sum + line.points, 0);

describe('Playful is the owner trait and number', () => {
  it('is a canonical, positive, Common roster trait labelled "Playful"', () => {
    expect(getTraitDefinition('playful')).toMatchObject({
      label: 'Playful',
      type: 'positive',
      rarity: 'common',
    });
  });

  it('is +1 for the groom pair', () => {
    expect(playfulFamiliarityRule).toEqual({ trait: 'playful', points: 1 });
  });
});

describe('an active Playful foal on an enrichment day with its groom', () => {
  it('gains 3 (base 2, Playful +1), on its own line with the authored label', () => {
    const result = gain({ activeTraits: traits('playful'), foalEnrichment: true });
    expect(result.gain).toBe(3);
    expect(result.breakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'playful', label: 'Playful', points: 1 },
    ]);
    expect(pointsTotal(result)).toBe(result.gain);
  });

  it('comes before the 0..5 clamp: a day that would be 6 is held at 5', () => {
    // Spirited suits an Energetic groom (+1); Affectionate +2; Playful +1; base 2 = 6.
    const result = gain({
      staffPersonality: 'energetic',
      horseTemperament: 'Spirited',
      activeTraits: traits('playful', 'affectionate'),
      foalEnrichment: true,
    });
    expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'affectionate', 'playful', 'dailyLimit']);
    expect(result.gain).toBe(5);
    expect(result.breakdown.at(-1)).toEqual({ key: 'dailyLimit', label: 'Daily limit', points: -1 });
    expect(pointsTotal(result)).toBe(5);
  });

  it('is never touched by Adaptable, Resilient or Aloof (it is not a staff pairing)', () => {
    const aloof = gain({ activeTraits: traits('playful', 'aloof'), foalEnrichment: true });
    expect(aloof.gain).toBe(3);
    expect(keys(aloof)).toEqual(['timeTogether', 'playful']);

    const adaptable = gain({ activeTraits: traits('playful', 'adaptable'), foalEnrichment: true });
    expect(adaptable.gain).toBe(3);
    expect(keys(adaptable)).toEqual(['timeTogether', 'playful']);
  });

  it('can lift a day that a clash pulled down, inside the same formula', () => {
    // Excitable with an Energetic groom: base 2, Excitable -1, Playful +1 = 2.
    const result = gain({
      staffPersonality: 'energetic',
      activeTraits: traits('playful', 'excitable'),
      foalEnrichment: true,
    });
    expect(keys(result)).toEqual(['timeTogether', 'excitable', 'playful']);
    expect(result.gain).toBe(2);
  });
});

describe('Playful gives nothing outside its rule', () => {
  it('nothing on a day without a foal enrichment activity (a grown horse, or no flag)', () => {
    for (const foalEnrichment of [false, undefined, null, 1, 'true']) {
      const result = gain({ activeTraits: traits('playful'), foalEnrichment });
      expect(result.gain).toBe(2);
      expect(keys(result)).toEqual(['timeTogether']);
    }
    expect(playfulGroomPoints({ kind: 'groom', activeTraits: traits('playful') })).toBe(0);
  });

  it('nothing without an active Playful: the enrichment day is exactly its other lines', () => {
    const affectionate = gain({ activeTraits: traits('affectionate'), foalEnrichment: true });
    expect(affectionate.gain).toBe(4);
    expect(affectionate.breakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'affectionate', label: 'Affectionate', points: 2 },
    ]);

    const plain = gain({ activeTraits: traits(), foalEnrichment: true });
    expect(plain.gain).toBe(2);
    expect(plain.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together', points: 2 }]);
  });

  it('nothing for a hidden or dormant Playful', () => {
    const hidden = activeTraitSet({ positive: [], negative: [], hidden: ['playful'] });
    const dormant = activeTraitSet({ positive: ['playful'], negative: [], dormant: ['playful'] });
    for (const activeTraits of [hidden, dormant]) {
      const result = gain({ activeTraits, foalEnrichment: true });
      expect(result.gain).toBe(2);
      expect(keys(result)).toEqual(['timeTogether']);
    }
  });

  it('nothing for riders or trainers, even with the flag', () => {
    for (const kind of ['rider', 'trainer']) {
      const result = dailyFamiliarityGain({
        kind,
        staffPersonality: null,
        horseTemperament: null,
        activeTraits: traits('playful'),
        dayNumber: 30,
        foalEnrichment: true,
      });
      expect(keys(result)).not.toContain('playful');
      expect(playfulGroomPoints({ kind, activeTraits: traits('playful'), foalEnrichment: true })).toBe(0);
    }
  });
});
