/**
 * conformationTackScoring.test.mjs (Equoria-2ioxx)
 *
 * Pure: the conformation show scorer with halter and lead rope points. No database.
 */

import { describe, test, expect } from '@jest/globals';
import { calculateConformationShowScore } from '../services/conformationShowService.mjs';
import { conformationTackPoints } from '../rules/tackScoring.mjs';

// Since Equoria-k1p62.9 (owner rulings Q-G6, Q-G6-FINAL, Q-DESK-478..483) the
// scorer takes one entry's inputs as frozen at the run; the halter and lead rope
// points are read from the horse's tack then (conformationTackPoints). Old
// contract: calculateConformationShowScore(horse, groom, className) read the tack
// itself. The 2ioxx rulings below are unchanged. Health and luck are held at 0%
// here so the flat points show exactly.
const entryWith = (tack, overrides = {}) => ({
  conformation: 72.5,
  movement: 69.5,
  temperamentPoints: 10,
  bond: 50,
  showHandling: { points: 17.5 },
  turnout: { points: 20 },
  readiness: { familiarityPoints: 6, foalPoints: 5 },
  tackPoints: conformationTackPoints(tack),
  healthPercent: 0,
  luckPercent: 0,
  ...overrides,
});

// ---------------------------------------------------------------------------
// Equoria-2ioxx: halters and lead ropes in Conformation Shows
// Owner rulings 2026-12-08: the Show Halter and the Show Lead Rope count "as
// strong as regular tack", +5 each (Q-DESK-531 B); a Basic Halter +2
// (Q-DESK-530). Like a saddle and bridle in a ridden show, they are flat points
// on top of the judged score, so a horse already judged 100 still gains them.
// ---------------------------------------------------------------------------

describe('calculateConformationShowScore — halter and lead rope points (Equoria-2ioxx)', () => {
  const scoreWith = tack => calculateConformationShowScore(entryWith(tack));

  test('adds +5 for the Show Halter, +5 for the Show Lead Rope and +2 for a Basic Halter', () => {
    const bare = scoreWith(undefined).finalScore;
    expect(scoreWith({}).finalScore).toBe(bare);
    expect(scoreWith({ halter: 'show-halter' }).finalScore).toBe(bare + 5);
    expect(scoreWith({ leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 5);
    expect(scoreWith({ halter: 'show-halter', leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 10);
    expect(scoreWith({ halter: 'leather-halter' }).finalScore).toBe(bare + 2);
    expect(scoreWith({ halter: 'crafted-basic-halter', leadRope: 'show-lead-rope' }).finalScore).toBe(bare + 7);
  });

  test('a themed Halter scores exactly as the ordinary Handcrafted Halter (Equoria-hmm14.3)', () => {
    const ordinary = scoreWith({ halter: 'crafted-basic-halter' });
    expect(ordinary.tackPoints).toBe(2);
    expect(scoreWith({ halter: 'crafted-basic-halter-snowflakeLace' })).toEqual(ordinary);
  });

  test('ridden tack and decorations add nothing to a conformation score', () => {
    const bare = scoreWith(undefined).finalScore;
    expect(
      scoreWith({ saddle: 'dressage-saddle', bridle: 'all-purpose-bridle', decorations: ['show-ribbon'] }).finalScore,
    ).toBe(bare);
  });

  test('reports the tack points in the breakdown', () => {
    expect(scoreWith({ halter: 'show-halter' }).tackPoints).toBe(5);
    expect(scoreWith(undefined).tackPoints).toBe(0);
  });

  test('a horse judged at the top still gains its tack points', () => {
    // Every judged part at its maximum (the Items slice pays 0 until it has content).
    const perfect = tack =>
      calculateConformationShowScore(
        entryWith(tack, {
          conformation: 100,
          movement: 100,
          bond: 100,
          showHandling: { points: 35 },
          turnout: { points: 35 },
          readiness: { familiarityPoints: 10, foalPoints: 10 },
        }),
      );
    const judged = perfect({});
    expect(judged.base).toBeCloseTo(98.5, 10);
    expect(judged.finalScore).toBe(Math.round(judged.base));
    expect(perfect({ halter: 'show-halter', leadRope: 'show-lead-rope' }).finalScore).toBe(
      Math.round(judged.base + 10),
    );
  });
});
