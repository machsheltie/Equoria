/**
 * coatShade.test.mjs
 *
 * Equoria-1fyfa (GEN-10): a shade a breed weights zero is never picked, by the
 * rolled path (every breed's new horses, owner ruling q277) or by the
 * genotype-hash path (no roll given). Pure function, real code.
 */

import { selectShade } from '../services/coatShade.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const shadeBias = { Bay: { dark: 0, standard: 0.6, light: 0.4 } };

describe('Equoria-1fyfa: a zero-weight coat shade is never picked', () => {
  it('genotype-hash selection never picks the zero-weight shade', () => {
    const picked = new Set();
    for (let hash = 0; hash < 500; hash++) {
      picked.add(selectShade('Bay', shadeBias, hash, null));
    }
    expect([...picked].sort()).toEqual(['light', 'standard']);
  });

  it('rolled selection never picks the zero-weight shade', () => {
    const rng = seededRng(0x10fa);
    const picked = new Set();
    for (let i = 0; i < 2000; i++) {
      picked.add(selectShade('Bay', shadeBias, 0, rng));
    }
    expect([...picked].sort()).toEqual(['light', 'standard']);
  });

  it('a negative weight is treated as zero', () => {
    const bias = { Bay: { dark: -0.2, standard: 1 } };
    for (let hash = 0; hash < 50; hash++) {
      expect(selectShade('Bay', bias, hash, null)).toBe('standard');
    }
  });

  it('a colour whose shades are all weighted zero falls back to standard', () => {
    expect(selectShade('Bay', { Bay: { dark: 0, light: 0 } }, 3, null)).toBe('standard');
  });

  it('a small positive weight stays pickable', () => {
    const bias = { Bay: { dark: 0.02, standard: 0.98 } };
    const picked = new Set();
    for (let hash = 0; hash < 200; hash++) {
      picked.add(selectShade('Bay', bias, hash, null));
    }
    expect(picked.has('dark')).toBe(true);
  });
});

describe('Equoria-5okvg: a rare shade keeps its stated odds', () => {
  const draw = (bias, total, seed) => {
    const rng = seededRng(seed);
    const counts = new Map();
    for (let i = 0; i < total; i++) {
      const shade = selectShade('Black', bias, 0, rng);
      counts.set(shade, (counts.get(shade) ?? 0) + 1);
    }
    return counts;
  };

  it('rolls a 0.0216 shade about 2.16% of the time, not the 10% a 10-slot scale would give', () => {
    const total = 200000;
    const counts = draw({ Black: { standard: 0.9784, faded: 0.0216 } }, total, 20261210);
    expect(Math.abs(counts.get('faded') / total - 0.0216)).toBeLessThan(0.002);
    expect(counts.get('standard') + counts.get('faded')).toBe(total);
  });

  it('leaves a map with no weight under 0.05 on the 10-slot scale (every other breed is unchanged)', () => {
    // 0.25 / 0.15 / 0.6 is 3 / 2 / 6 slots of 11 on the 10-slot scale.
    const bias = { Black: { a: 0.25, b: 0.15, c: 0.6 } };
    const picks = [];
    for (let hash = 0; hash < 11; hash++) {
      picks.push(selectShade('Black', bias, hash, null));
    }
    expect(picks).toEqual(['a', 'a', 'a', 'b', 'b', 'c', 'c', 'c', 'c', 'c', 'c']);
  });
});
