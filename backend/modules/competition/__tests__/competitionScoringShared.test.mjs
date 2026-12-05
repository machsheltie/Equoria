/**
 * Rider scoring contract shared by the overnight scorer and the riders module.
 *
 * Riders own the combined bonus and caps. The scorer consumes the resulting
 * percentage and no longer exposes the retired rider flag-compatibility
 * helper (q300, Equoria-efs4j).
 */

import { describe, it, expect } from '@jest/globals';
import { existsSync } from 'fs';
import { resolve } from 'path';

import * as riders from '../../riders/index.mjs';
import * as competitionScoring from '../services/competitionScoring.mjs';
import * as competitionModule from '../index.mjs';

const ROOT = resolve(process.cwd());

describe('competitionScoring shared helper (Equoria-pqdte)', () => {
  it('computes and applies the combined rider bonus through the rider module (Equoria-2yb2b.1)', () => {
    expect(riders.computeRiderModifiers).toEqual(expect.any(Function));
    const { bonusPercent, penaltyPercent } = riders.computeRiderModifiers({
      rider: { starLevel: 'expert', prestige: 100, personality: 'methodical' },
      discipline: 'Dressage',
    });

    expect(bonusPercent).toBeCloseTo(0.1, 10);
    expect(penaltyPercent).toBe(0);
    expect(riders.applyRiderModifiers(100, bonusPercent, penaltyPercent)).toBeCloseTo(110, 10);
  });

  it('the rider flag-compat helper is gone with the flag store (Equoria-efs4j)', () => {
    expect(competitionScoring).not.toHaveProperty('applyRiderCompatibility');
    expect(competitionScoring.default).not.toHaveProperty('applyRiderCompatibility');
    expect(competitionModule).not.toHaveProperty('applyRiderCompatibility');
    expect(existsSync(resolve(ROOT, 'utils/riderFlagCompatibility.mjs'))).toBe(false);
  });

  it('SENTINEL: applyRiderModifiers still accepts inputs up to the (post-helper) caps', () => {
    // The rider module's standalone modifier accepts both published caps.
    expect(() => riders.applyRiderModifiers(100, 0.1, 0.08)).not.toThrow();
  });
});
