/**
 * The Welara's genes against its two parent breeds, and what its foals get of them (Equoria-fyw3w with Equoria-6d9vi; owner
 * rulings Q-DESK-813 and Q-DESK-969 A). The real breed files and the real birth code, no database; welara.integration.test.mjs
 * bears foals in the real game, and welaraCoatColors.test.mjs holds the colors of new horses.
 */
import { describe, it, expect } from '@jest/globals';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalInput, founderPair, olderHorse } from './birthAppearanceTestUtils.mjs';
import { foalPairs, readBreed } from './coatStreamSuite.mjs';
import { pairsPickedAt, plainPairsOfWelara } from './welaraFallback.mjs';

describe('Welara: the genes of its parent breeds (Q-DESK-813)', () => {
  const allelesOf = (profile, locus) => profile.allowedAlleles[locus].flatMap(pair => pair.split('/'));
  const parents = ['Welsh Cob Section D', 'Arabian'].map(name => readBreed(name).profile);
  const { profile } = readBreed('Welara');

  it('has every Dun pair from a parent breed', () => {
    const fromParents = parents.flatMap(parent => parent.allowedAlleles.D_Dun);
    expect(profile.allowedAlleles.D_Dun.filter(pair => !fromParents.includes(pair))).toEqual([]);
  });

  it('has one gene that no parent file has, Silver, which a lab study found in the Welsh Pony (Q-DESK-969 A)', () => {
    const notInAParent = Object.keys(profile.allowedAlleles).flatMap(locus => {
      const fromParents = parents.flatMap(parent => allelesOf(parent, locus));
      const own = new Set(allelesOf(profile, locus).filter(allele => !fromParents.includes(allele)));
      return [...own].map(allele => `${locus} ${allele}`);
    });
    expect(notInAParent).toEqual(['Z_Silver Z']);
  });
});

describe('Welara foals and the new genes (Equoria-fyw3w)', () => {
  const { profile } = readBreed('Welara');

  it.each([
    ['D_Dun', 'D/nd1', ['D/D', 'D/nd1', 'nd1/nd1']],
    ['Z_Silver', 'Z/n', ['Z/Z', 'Z/n', 'n/n']],
    ['W_DominantWhite', 'W20/w', ['W20/W20', 'W20/w', 'w/w']],
    // Two W3 are never born (q430).
    ['W_DominantWhite', 'W3/w', ['W3/w', 'w/w']],
  ])('two parents with %s %s have foals with %j, in the live rule and in the new birth code', (locus, pair, born) => {
    expect(foalPairs(profile, locus, pair, 20270105)).toEqual(born);
    const { sire, dam } = founderPair('Welara', 0x250);
    const parents = { sire: olderHorse(sire, { [locus]: pair }), dam: olderHorse(dam, { [locus]: pair }) };
    const births = Array.from({ length: 80 }, (_, i) => foalBirthAppearance(foalInput('Welara', parents, 0x900 + i)));
    expect(births.filter(birth => birth.source !== 'new')).toEqual([]);
    expect([...new Set(births.map(birth => birth.colorGenotype[locus]))].sort()).toEqual(born);
  });

  it('a white parent and one with W20 can have a foal with both, in the live rule and in the new birth code', () => {
    const genes = [{ W_DominantWhite: 'W3/w' }, { W_DominantWhite: 'W20/w' }];
    const born = ['W20/w', 'W3/W20', 'W3/w', 'w/w'];
    const rng = seededRng(20270106);
    const live = Array.from({ length: 400 }, () => inheritColorGenotype(...genes, profile, rng).W_DominantWhite);
    expect([...new Set(live)].sort()).toEqual(born);
    const { sire, dam } = founderPair('Welara', 0x260);
    const parents = { sire: olderHorse(sire, genes[0]), dam: olderHorse(dam, genes[1]) };
    const births = Array.from({ length: 80 }, (_, i) => foalBirthAppearance(foalInput('Welara', parents, 0xa00 + i)));
    expect([...new Set(births.map(birth => birth.colorGenotype.W_DominantWhite))].sort()).toEqual(born);
  });

  it('two parents without the new genes never have a foal with one', () => {
    const parent = { Cr_Cream: 'n/Cr', G_Gray: 'G/g', Rn_Roan: 'Rn/rn', E_Extension: 'E/e', A_Agouti: 'At/a' };
    const rng = seededRng(20270107);
    for (let i = 0; i < 400; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      expect([foal.D_Dun, foal.Z_Silver, foal.W_DominantWhite]).toEqual(['nd2/nd2', 'n/n', 'w/w']);
    }
  });

  it.each([
    ['a sire', null],
    ['a sire', {}],
    ['a dam', null],
    ['a dam', {}],
  ])('a foal of %s with the genes %j gets the genes of a new Welara, not of any horse', (who, missing) => {
    const withGenes = { E_Extension: 'E/e' };
    const parents = who === 'a sire' ? [missing, withGenes] : [withGenes, missing];
    const foal = inheritColorGenotype(...parents, profile, () => 0.998);
    expect(foal).toEqual(pairsPickedAt(profile, 0.998));
    expect(foal).toMatchObject(plainPairsOfWelara);
  });
});
