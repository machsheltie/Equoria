/**
 * Every purebred Fjord and Heck horse foal is dun, and every purebred Camargue foal is grey (Equoria-dklvd.2).
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1286): no breed has colors that only its foals can have.
 * New horses of these breeds always have the gene, but some have it once, so two of them could have a foal without it, and
 * older owned horses without it could too.
 *
 * The rule is in the breed's file: every pair without the gene is in disallowedCombinations. Each pair of parents of the
 * gene is bred, through the inheritance of today and through the new genetics. Parents that can give the gene give it as
 * before; two parents without it have a foal with the first pair of the file.
 */
import { describe, it, expect } from '@jest/globals';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { canonicalAllelePair } from '../services/allelePairRules.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalInput, founderPair, olderHorse } from './birthAppearanceTestUtils.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { plainNamesFor } from './plainCoatNames.mjs';

const dunRule = { locus: 'D_Dun', needed: 'D', others: ['nd1', 'nd2'], first: 'D/D', colors: /Dun$|^Grulla$/ };
const rules = [
  ['Fjord horse', dunRule],
  ['Heck horse', dunRule],
  ['Camargue horse', { locus: 'G_Gray', needed: 'G', others: ['g'], first: 'G/g', colors: / Grey$/ }],
];
const bases = ['E/E', 'E/e', 'e/e'].flatMap(E_Extension =>
  ['A+/a', 'A/a', 'At/a', 'a/a'].map(A_Agouti => ({ E_Extension, A_Agouti })),
);

/** Every pair of parents: [sire's pair, dam's pair]. */
function parentPairs({ needed, others }) {
  const alleles = [needed, ...others];
  const pairs = alleles.flatMap((first, i) => alleles.slice(i).map(second => `${first}/${second}`));
  return pairs.flatMap(sire => pairs.map(dam => [sire, dam]));
}

/** The pairs with the needed gene that these parents can give, or the first pair of the breed when they can give none. */
function expectedPairs({ locus, needed, first }, sirePair, damPair) {
  const given = sirePair
    .split('/')
    .flatMap(fromSire => damPair.split('/').map(fromDam => [fromSire, fromDam]))
    .filter(pair => pair.includes(needed))
    .map(pair => canonicalAllelePair(locus, pair.join('/')));
  return given.length > 0 ? [...new Set(given)].sort() : [first];
}

describe.each(rules)('%s foals', (breedName, rule) => {
  const { profile } = readBreed(breedName);
  const { locus, needed, colors } = rule;
  const couples = parentPairs(rule);

  it('get every pair with the gene that their parents can give, and no other, in the inheritance of today', () => {
    const rng = seededRng(20312001);
    for (const [sire, dam] of couples) {
      const born = new Set();
      // The same half of each parent at every try: a refused pair is refused until the tries run out.
      for (const [sireDraw, damDraw] of [
        [0, 0],
        [0, 0.5],
        [0.5, 0],
        [0.5, 0.5],
      ]) {
        let draws = 0;
        const stubborn = () => (draws++ % 2 === 0 ? sireDraw : damDraw);
        born.add(inheritColorGenotype({ [locus]: sire }, { [locus]: dam }, profile, stubborn)[locus]);
      }
      for (let i = 0; i < 40; i++) {
        born.add(inheritColorGenotype({ [locus]: sire }, { [locus]: dam }, profile, rng)[locus]);
      }
      expect([sire, dam, [...born].sort()]).toEqual([sire, dam, expectedPairs(rule, sire, dam)]);
    }
  });

  it('show the color of the gene, from parents of any base color', () => {
    const rng = seededRng(20312002);
    const wrong = new Set();
    for (const [sirePair, damPair] of couples) {
      for (const sireBase of bases) {
        for (const damBase of bases) {
          const foal = inheritColorGenotype(
            { ...sireBase, [locus]: sirePair },
            { ...damBase, [locus]: damPair },
            profile,
            rng,
          );
          const { colorName } = calculateBreedPhenotype(foal, profile, rng);
          if (!colors.test(colorName) || !plainNamesFor(foal).includes(colorName)) {
            wrong.add(`${sirePair} x ${damPair}: ${foal[locus]} ${colorName}`);
          }
        }
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('keep the rule in the new genetics, which leaves two parents without the gene to the inheritance of today', () => {
    const { sire, dam } = founderPair(breedName, 20312);
    const wrong = [];
    for (const [i, [sirePair, damPair]] of couples.entries()) {
      const parents = {
        sire: olderHorse(sire, { [locus]: sirePair }),
        dam: olderHorse(dam, { [locus]: damPair }),
      };
      const canGive = [sirePair, damPair].some(pair => pair.split('/').includes(needed));
      const how = canGive ? 'new null' : 'fallback breedRulesUnreachable';
      for (let n = 0; n < 12; n++) {
        const foal = foalBirthAppearance(foalInput(breedName, parents, 20312100 + i * 12 + n));
        const { colorGenotype, phenotype, source, fallbackReason } = foal;
        const pair = canonicalAllelePair(locus, colorGenotype[locus]);
        const isRight =
          expectedPairs(rule, sirePair, damPair).includes(pair) &&
          colors.test(phenotype.colorName) &&
          plainNamesFor(colorGenotype).includes(phenotype.colorName) &&
          `${source} ${fallbackReason}` === how;
        if (!isRight) {
          wrong.push(`${sirePair} x ${damPair}: ${pair} ${phenotype.colorName} ${source} ${fallbackReason}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  }, 120000);
});
// Named for one wide run, never to land (Equoria-dklvd.2).
