/**
 * The hard-coded seal brown modifier list the breed coat tests share (Equoria-ivjec), held to the real namer.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { absentSealBrownModifierNames, sealBrownModifierNames } from './sealBrownModifierNames.mjs';

// Every value of each locus the namer reads for a seal brown base.
const namerLoci = {
  E_Extension: ['E/e', 'E/E'],
  A_Agouti: ['At/a', 'At/At'],
  Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
  Prl_Pearl: ['n/n', 'n/prl', 'prl/prl'],
  Sdp_Snowdrop: ['n/n', 'n/sdp', 'sdp/sdp'],
  Sun_Sunshine: ['n/n', 'n/sun', 'sun/sun'],
  D_Dun: ['nd1/nd1', 'nd2/nd2', 'D/nd2'],
  Z_Silver: ['n/n', 'Z/n'],
  Ch_Champagne: ['n/n', 'Ch/n'],
  MFSD12_Mushroom: ['N/N', 'M/N', 'M/M'],
};

describe('seal brown modifier names (Equoria-ivjec)', () => {
  const named = new Set();

  beforeAll(() => {
    let genotypes = [{}];
    for (const [locus, pairs] of Object.entries(namerLoci)) {
      genotypes = genotypes.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));
    }
    for (const genotype of genotypes) {
      expect(getBaseColor(genotype)).toBe('sealBrown');
      for (const roanShows of [false, true]) {
        named.add(dilutedColorName(genotype, roanShows));
      }
    }
    named.delete('Seal Brown');
  });

  it('lists every name the real namer produces: a name added to the namer fails here until it is listed', () => {
    expect([...named].filter(name => !sealBrownModifierNames.includes(name)).sort()).toEqual([]);
  });

  it('lists no stale name: every listed name is one the real namer produces', () => {
    expect(sealBrownModifierNames.filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('holds exactly 33 names, each once', () => {
    expect(sealBrownModifierNames).toHaveLength(33);
    expect(new Set(sealBrownModifierNames).size).toBe(33);
  });

  it('gives a breed every name it does not roll as absent', () => {
    const absent = absentSealBrownModifierNames(['Seal Dun', 'Seal Brown Roan']);
    expect(absent).toHaveLength(31);
    expect(absent).not.toContain('Seal Dun');
    expect(absent).not.toContain('Seal Brown Roan');
  });

  it('refuses a rolling name that is not in the list, so a misspelling cannot pass as a check', () => {
    expect(() => absentSealBrownModifierNames(['Seal Bukskin'])).toThrow('Seal Bukskin');
  });
});
// throwaway: run by name for Equoria-lvdh1
