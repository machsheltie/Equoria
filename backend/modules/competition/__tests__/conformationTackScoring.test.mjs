/**
 * conformationTackScoring.test.mjs (Equoria-2ioxx)
 *
 * Pure: the conformation show scorer with halter and lead rope points. No database.
 */

import { describe, test, expect } from '@jest/globals';
import { calculateConformationShowScore } from '../services/conformationShowService.mjs';
import { conformationClasses } from '../../../constants/schema.mjs';

const fullConformationScores = {
  head: 70,
  neck: 80,
  shoulders: 60,
  back: 75,
  hindquarters: 65,
  legs: 85,
  hooves: 70,
  topline: 75,
};

// ---------------------------------------------------------------------------
// Equoria-2ioxx: halters and lead ropes in Conformation Shows
// Owner rulings 2026-12-08: the Show Halter and the Show Lead Rope count "as
// strong as regular tack", +5 each (Q-DESK-531 B); a Basic Halter +2
// (Q-DESK-530). Like a saddle and bridle in a ridden show, they are flat points
// on top of the judged score, so a horse already judged 100 still gains them.
// ---------------------------------------------------------------------------

describe('calculateConformationShowScore — halter and lead rope points (Equoria-2ioxx)', () => {
  const groom = { id: 11, name: 'Handler', showHandlingSkill: 'competent', personality: 'gentle' };
  const horseWith = tack => ({
    id: 2,
    name: 'Moonlit',
    conformationScores: fullConformationScores,
    bondScore: 50,
    temperament: 'calm',
    tack,
  });
  const scoreWith = tack => calculateConformationShowScore(horseWith(tack), groom, conformationClasses.MARES);

  test('adds +5 for the Show Halter, +5 for the Show Lead Rope and +2 for a Basic Halter', () => {
    const bare = scoreWith(undefined).finalScore;
    expect(scoreWith({}).finalScore).toBe(bare);
    expect(scoreWith({ halter: 'show-halter' }).finalScore).toBe(bare + 5);
    expect(scoreWith({ leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 5);
    expect(scoreWith({ halter: 'show-halter', leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 10);
    expect(scoreWith({ halter: 'leather-halter' }).finalScore).toBe(bare + 2);
    expect(scoreWith({ halter: 'crafted-basic-halter', leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 7);
  });

  test('ridden tack and decorations add nothing to a conformation score', () => {
    const bare = scoreWith(undefined).finalScore;
    expect(
      scoreWith({ saddle: 'dressage-saddle', bridle: 'all-purpose-bridle', decorations: ['show-ribbon'] }).finalScore,
    ).toBe(bare);
  });

  test('reports the tack points in the breakdown', () => {
    expect(scoreWith({ halter: 'show-halter' }).breakdown.tackPoints).toBe(5);
    expect(scoreWith(undefined).breakdown.tackPoints).toBe(0);
  });

  test('a horse judged 100 still gains its tack points', () => {
    const perfect = {
      id: 3,
      name: 'Perfect',
      conformationScores: Object.fromEntries(Object.keys(fullConformationScores).map(region => [region, 100])),
      bondScore: 100,
      temperament: 'nervous', // nervous + gentle → synergy 100
      tack: { halter: 'show-halter', leadRope: 'show-lead-rope' },
    };
    const master = { id: 12, name: 'Master', showHandlingSkill: 'master', personality: 'gentle' };
    expect(calculateConformationShowScore({ ...perfect, tack: {} }, master, conformationClasses.MARES).finalScore).toBe(
      100,
    );
    expect(calculateConformationShowScore(perfect, master, conformationClasses.MARES).finalScore).toBe(110);
  });
});
