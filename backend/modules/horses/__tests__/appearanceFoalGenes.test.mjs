/**
 * appearanceFoalGenes.test.mjs
 *
 * Genetics switch-over piece 3 (Equoria-8xxnf.37): a foal's genes follow its
 * breed's rules exactly as the live game reads them, no fatal pair is born, and a
 * pairing that cannot work is answered, never thrown, so the foal can still be
 * born with the live inheritance.
 *
 * Real breed files and the live rule itself (enforceBreedRestrictions). Every random
 * source is seeded, so a run always sees the same foals; the sample sizes are set so
 * that a correct build would also pass on almost any other seed (each says how).
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { breedFoalGenes, withBayBandTokens } from '../services/appearanceFoalGenes.mjs';
import { readyParentGenome } from '../services/appearanceParentGenome.mjs';
import { isViableChromosome } from '../services/appearanceFoalViability.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { drawFounderCurls, getApprovedFounderCarrierRate } from '../services/appearanceFounderCarrierRates.mjs';
import { listFoundationGenerationUnits } from '../services/appearanceVariantRegistry.mjs';
import {
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  projectLegacyColorGenotype,
} from '../services/appearanceGenomeRecord.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { enforceBreedRestrictions, inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { buildInheritedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { drawInheritedBlackDistribution } from '../services/appearanceTendencyModel.mjs';
import {
  allelePairKey,
  buildDisallowedMap,
  canonicalAllelePair,
  lethalCombinations,
  splitAlleles,
} from '../services/allelePairRules.mjs';

const profiles = await loadBreedSourceProfiles();
let nextId = 1;
const row = (sex, colorGenotype, appearanceGenome = null) => ({
  id: nextId++,
  sex,
  colorGenotype,
  appearanceGenome,
});
/** A horse the game made: its genotype and the record stored beside it. */
const founder = (breed, sex, rng) => {
  const colorGenotype = generateGenotype(profiles.get(breed), rng);
  return row(sex, colorGenotype, buildAppearanceGenomeRecord(colorGenotype, sex));
};
const breedOne = (sire, dam, breed, rng, foalSex = 'Filly') =>
  breedFoalGenes({
    sire,
    dam,
    foalSex,
    breedName: breed,
    breedGeneticProfile: breed === null ? null : profiles.get(breed),
    rng,
  });
const pairsOf = genome => projectLegacyColorGenotype(genome).colorGenotype;

/** The bred foal's old-shape pairs; the test fails when the pair was refused. */
function foalPairs(sire, dam, breed, rng, foalSex) {
  const result = breedOne(sire, dam, breed, rng, foalSex);
  expect(result).toMatchObject({ status: 'bred' });
  return pairsOf(result.genome);
}

describe('a parent with an unknown arrangement has foals', () => {
  it.each(['American Paint Horse', 'Appaloosa'])('all 200 pairs of old-style %s parents', breed => {
    const rng = seededRng(37);
    for (let i = 0; i < 200; i++) {
      const result = breedOne(founder(breed, 'Stallion', rng), founder(breed, 'Mare', rng), breed, rng);
      expect(result).toMatchObject({ status: 'bred' });
      expect(buildGenomeNativeRecord(result.genome).status).toBe('built');
    }
  });
});

describe('the breed rules', () => {
  // Read from the files, so a breed that gets a forbidden pair later joins by itself.
  const forbidden = [...profiles].flatMap(([breed, profile]) =>
    Object.entries(profile.disallowedCombinations ?? {}).flatMap(([locus, pairs]) =>
      pairs.map(pair => ({ breed, locus, pair })),
    ),
  );
  const strictBreeds = [...new Set(forbidden.map(f => f.breed))];

  it('covers every breed with forbidden pairs', () => {
    expect(strictBreeds.length).toBeGreaterThanOrEqual(10);
  });

  // Without the rule a quarter of these foals hold the pair, so 200 foals without one cannot be luck.
  it.each(forbidden)('$breed: two carriers never give $pair', ({ breed, locus, pair }) => {
    const rng = seededRng(38);
    const [allele, secondAllele] = splitAlleles(pair);
    const wild = splitAlleles(generateGenotype(null, () => 0.5)[locus])[1];
    // Equoria-ivxf3 (owner ruling 2026-12-30, chat-1230-cream-draft: American Cream Drafts come only in Gold
    // Champagne and Gold Cream Champagne, foals too; it authorises changing this test). Old contract: a carrier
    // holds the pair's first gene beside the plain gene. No breed forbade two plain genes then; this one now
    // forbids no Champagne (n/n), and n/n x n/n parents can give nothing else. Carriers of such a pair hold one
    // plain gene and one copy of the breed's own gene.
    // Equoria-dklvd.2 and Equoria-dklvd.4 (owner ruling Q-DESK-1320, 2026-12-30: the four dun colors of the Konik are
    // passed on to foals; it authorises changing this test. The same rule for the Fjord horse is inferred from
    // Q-DESK-760 and the breed evidence). Old contract: both carriers hold the pair's first gene
    // beside the plain gene. With every pair of nd1 and nd2 forbidden, such a carrier (nd1/nd2) is itself forbidden and
    // has no foals. New contract: the sire holds the pair's first gene and the dam its second, each beside the first
    // gene that makes no forbidden pair with it: the plain gene, then the breed's own genes in the order of its file.
    const banned = buildDisallowedMap(profiles.get(breed))[locus];
    const candidates = [wild, ...profiles.get(breed).allowedAlleles[locus].flatMap(splitAlleles)];
    const carrier = (sex, held) => {
      const other = candidates.find(candidate => !banned.has(allelePairKey(`${held}/${candidate}`)));
      return row(sex, { ...generateGenotype(profiles.get(breed), rng), [locus]: `${held}/${other}` });
    };
    let carriers = 0;
    for (let i = 0; i < 200; i++) {
      const pairs = foalPairs(carrier('Stallion', allele), carrier('Mare', secondAllele), breed, rng);
      expect(allelePairKey(pairs[locus])).not.toBe(allelePairKey(pair));
      carriers += splitAlleles(pairs[locus]).includes(allele) ? 1 : 0;
    }
    // Some breeds forbid a pair of a gene they do not have at all: there no foal carries it either.
    const breedHasIt = profiles.get(breed).allowedAlleles[locus].some(p => splitAlleles(p).includes(allele));
    expect(carriers > 0).toBe(breedHasIt);
  });

  it.each(strictBreeds)('%s: ordinary parents never give a forbidden pair', breed => {
    const rng = seededRng(39);
    const map = buildDisallowedMap(profiles.get(breed));
    for (let i = 0; i < 300; i++) {
      const pairs = foalPairs(founder(breed, 'Stallion', rng), founder(breed, 'Mare', rng), breed, rng);
      for (const [locus, keys] of Object.entries(map)) {
        expect(keys.has(allelePairKey(pairs[locus]))).toBe(false);
      }
    }
  });

  it('a gene the foal’s breed does not have never reaches the foal', () => {
    const rng = seededRng(40);
    const profile = profiles.get('Thoroughbred');
    // Agouti is compared by its plain A or a; the seal and wild spellings are added later.
    const { A_Agouti: _agouti, ...allowedAlleles } = profile.allowedAlleles;
    const breedOnly = { ...profile, allowedAlleles };
    const reasons = new Set();
    let foreignParents = 0;
    let bred = 0;
    for (let i = 0; i < 300; i++) {
      const sire = founder('American Paint Horse', 'Stallion', rng);
      const result = breedOne(sire, founder('Thoroughbred', 'Mare', rng), 'Thoroughbred', rng);
      const parentPairs = pairsOf(readyParentGenome(sire).genome);
      const foreign = JSON.stringify(enforceBreedRestrictions(parentPairs, breedOnly)) !== JSON.stringify(parentPairs);
      foreignParents += foreign ? 1 : 0;
      if (result.status !== 'bred') {
        reasons.add(result.reason);
        continue;
      }
      bred += foreign ? 1 : 0;
      const pairs = pairsOf(result.genome);
      expect(enforceBreedRestrictions(pairs, breedOnly, buildDisallowedMap(profile))).toEqual(pairs);
    }
    expect(foreignParents).toBeGreaterThan(100);
    expect(bred).toBeGreaterThan(50);
    expect([...reasons].filter(reason => reason !== 'breedRulesUnreachable')).toEqual([]);
  });

  it.each([
    ['SW_SplashWhite', 'n', 'SW1', 'SW2', undefined, ['SW1/SW2', 'SW1/n', 'SW2/n', 'n/n']],
    ['W_DominantWhite', 'w', 'W4', 'W20', undefined, ['W20/w', 'W4/W20', 'W4/w', 'w/w']],
    // The control: a pair the breed forbids is still never born.
    ['W_DominantWhite', 'w', 'W4', 'W20', ['W4/W20'], ['W20/w', 'W4/w', 'w/w']],
  ])('%s: a pair that is not deadly stays when the breed has both genes (q428)', (locus, wild, a, b, rule, born) => {
    const breedGeneticProfile = {
      allowedAlleles: { [locus]: [`${wild}/${wild}`, `${a}/${wild}`, `${b}/${wild}`] },
      ...(rule && { disallowedCombinations: { [locus]: rule } }),
    };
    const sire = row('Stallion', { [locus]: `${a}/${wild}` });
    const dam = row('Mare', { [locus]: `${b}/${wild}` });
    const rng = seededRng(41);
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const { genome } = breedFoalGenes({ sire, dam, foalSex: 'Colt', breedGeneticProfile, rng });
      seen.add(allelePairKey(pairsOf(genome)[locus]));
    }
    expect([...seen].sort()).toEqual(born.map(allelePairKey).sort());
  });

  it.each(Object.entries(lethalCombinations).flatMap(([locus, pairs]) => [...pairs].map(pair => [locus, pair])))(
    'no foal is born with the fatal %s %s',
    (locus, pair) => {
      const rng = seededRng(42);
      const [allele] = splitAlleles(pair);
      const wild = locus === 'W_DominantWhite' ? 'w' : 'n';
      const carrier = { [locus]: `${allele}/${wild}` };
      for (let i = 0; i < 100; i++) {
        const pairs = foalPairs(row('Stallion', carrier), row('Mare', carrier), null, rng);
        expect(pairs[locus]).not.toBe(pair);
      }
    },
  );
});

/** Whether a breed's file lists the gene at all; null is a foal with no breed rules. */
const lists = (breed, locus, allele) =>
  breed === null || profiles.get(breed).allowedAlleles[locus]?.some(p => splitAlleles(p).includes(allele)) === true;

// Cream and Pearl are two variants of one gene, but the old genotype keeps them in two pairs. A foal with
// one from each parent is `Cr/n` + `prl/n` in the live game.
describe('Cream from one parent and Pearl from the other', () => {
  const breeds = [...profiles.keys()];
  const withCream = breeds.filter(breed => lists(breed, 'Cr_Cream', 'Cr'));
  const withPearl = breeds.filter(breed => lists(breed, 'Prl_Pearl', 'prl'));
  const withBoth = withCream.filter(breed => withPearl.includes(breed));
  const withOne = [
    ...withPearl.filter(breed => !withCream.includes(breed)),
    ...withCream.filter(breed => !withPearl.includes(breed)).slice(0, 12),
  ];
  const bothGenes = { Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' };
  const hasCream = pairs => splitAlleles(pairs.Cr_Cream).includes('Cr');
  const hasPearl = pairs => splitAlleles(pairs.Prl_Pearl).includes('prl');
  /** Two ordinary horses of the breed, one with these Cream copies and one with these Pearl copies. */
  const couple = (breed, cream, pearl, rng, creamSire = true) => {
    const genes = own => ({ ...generateGenotype(breed && profiles.get(breed), rng), ...own });
    const creamGenes = genes({ Cr_Cream: cream, Prl_Pearl: 'n/n' });
    const pearlGenes = genes({ Cr_Cream: 'n/n', Prl_Pearl: pearl });
    return [row('Stallion', creamSire ? creamGenes : pearlGenes), row('Mare', creamSire ? pearlGenes : creamGenes)];
  };

  it('covers every breed that lists both genes, and some that list one', () => {
    expect(withBoth.length).toBeGreaterThanOrEqual(12);
    expect(withPearl.length).toBeGreaterThan(withBoth.length);
    expect(withOne.length).toBeGreaterThan(12);
  });

  // 1,500 foals a side: the sampling error of the difference is 1.6 points, so 7 points is over four of them.
  it.each([null, ...withBoth])('%s: one copy each gives a foal with both as often as the live game', breed => {
    const rng = seededRng(53);
    const count = 1500;
    let live = 0;
    let bred = 0;
    for (let i = 0; i < count; i++) {
      const [sire, dam] = couple(breed, 'Cr/n', 'prl/n', rng, i % 2 === 0);
      const pairs = foalPairs(sire, dam, breed, rng);
      bred += hasCream(pairs) && hasPearl(pairs) ? 1 : 0;
      const old = inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, breed && profiles.get(breed), rng);
      live += hasCream(old) && hasPearl(old) ? 1 : 0;
    }
    expect(live / count).toBeGreaterThan(0.18);
    expect(Math.abs(bred - live) / count).toBeLessThan(0.07);
  });

  it.each([null, ...withBoth])('%s: two copies each always give a foal with both, spelled as today', breed => {
    const rng = seededRng(54);
    for (let i = 0; i < 100; i++) {
      const [sire, dam] = couple(breed, 'Cr/Cr', 'prl/prl', rng, i % 2 === 0);
      const old = inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, breed && profiles.get(breed), rng);
      expect(old).toMatchObject(bothGenes);
      const result = breedOne(sire, dam, breed, rng);
      expect(result.status).toBe('bred');
      const built = buildGenomeNativeRecord(result.genome);
      expect(built).toMatchObject({ status: 'built', colorGenotype: bothGenes });
    }
  });

  it.each(['e/e', 'E/E'])('such a foal (%s) has the name the live game gives it', extension => {
    const genes = own => ({ E_Extension: extension, A_Agouti: 'a/a', ...own });
    const sire = row('Stallion', genes({ Cr_Cream: 'Cr/Cr' }));
    const dam = row('Mare', genes({ Prl_Pearl: 'prl/prl' }));
    const { colorGenotype } = buildGenomeNativeRecord(breedOne(sire, dam, 'Lusitano', seededRng(55)).genome);
    const live = inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, profiles.get('Lusitano'), seededRng(55));
    const { colorName } = calculatePhenotype(colorGenotype);
    expect(colorName).toBe(calculatePhenotype(live).colorName);
    expect(colorName).toMatch(/Pearl/);
  });

  it('the stored foal still knows the genes sit on opposite copies: its own foals get one or the other', () => {
    const rng = seededRng(56);
    const [sire, dam] = couple(null, 'Cr/Cr', 'prl/prl', rng);
    const built = buildGenomeNativeRecord(breedOne(sire, dam, null, rng).genome);
    const parent = row('Filly', built.colorGenotype, built.record);
    expect(readyParentGenome(parent)).toMatchObject({ status: 'ready', source: 'stored' });
    const seen = { cream: 0, pearl: 0 };
    for (let i = 0; i < 200; i++) {
      const pairs = foalPairs(row('Stallion', { E_Extension: 'E/e' }), parent, null, rng);
      expect(hasCream(pairs)).toBe(!hasPearl(pairs));
      seen[hasCream(pairs) ? 'cream' : 'pearl'] += 1;
    }
    expect(Math.min(seen.cream, seen.pearl)).toBeGreaterThan(50);
  });

  it.each(withOne)('%s lists only one of the two, and its foals never get the other', breed => {
    const rng = seededRng(57);
    const creamBreed = lists(breed, 'Cr_Cream', 'Cr');
    let listed = 0;
    for (let i = 0; i < 100; i++) {
      const [sire, dam] = couple(breed, 'Cr/n', 'prl/n', rng, i % 2 === 0);
      const pairs = foalPairs(sire, dam, breed, rng);
      expect(creamBreed ? hasPearl(pairs) : hasCream(pairs)).toBe(false);
      listed += (creamBreed ? hasCream(pairs) : hasPearl(pairs)) ? 1 : 0;
    }
    expect(listed).toBeGreaterThan(20);
    const [sire, dam] = couple(breed, 'Cr/Cr', 'prl/prl', rng);
    expect(breedOne(sire, dam, breed, rng)).toMatchObject({ status: 'refused', reason: 'breedRulesUnreachable' });
  });
});

// Some genes are drawn for new horses by the hidden founder code only, never by the breed file: the file is live,
// and the live game would show them at once. The foal's breed has them all the same.
describe('a gene the breed is approved to start with, though its file does not list it', () => {
  const curls = breed =>
    Array.from({ length: 100 }, (_, i) => drawFounderCurls(breed, () => i / 100))
      .filter(draw => draw !== null)
      .flatMap(({ copyA, copyB }) => [...copyA, ...copyB]);
  // Read from the founder code, so a gene approved later joins by itself.
  const founderOnly = [...profiles.keys()].flatMap(breed => [
    ...listFoundationGenerationUnits()
      .filter(({ unitId }) => getApprovedFounderCarrierRate(unitId, breed) !== null)
      .map(({ variantIds }) => ({ breed, variantIds })),
    ...[...new Set(curls(breed))].map(id => ({ breed, variantIds: [id] })),
  ]);
  const holds = (genome, variantIds) =>
    Object.values(genome.chromosomes).some(({ copies }) =>
      copies.some(copy => variantIds.every(id => copy.phasedVariants.some(call => call.variantId === id))),
    );
  /** A new horse from the hidden founder code, stored; drawn until it holds the genes, or until it does not. */
  const hiddenFounder = (breed, sex, rng, variantIds, wanted = true) => {
    for (let i = 0; i < 5000; i++) {
      const drawn = generateFounderAppearanceGenome({
        breedName: breed,
        breedGeneticProfile: profiles.get(breed),
        sex,
        rng,
      });
      if (drawn.status === 'generated' && holds(drawn.genome, variantIds) === wanted) {
        const built = buildGenomeNativeRecord(drawn.genome);
        expect(built.status).toBe('built');
        return row(sex, built.colorGenotype, built.record);
      }
    }
    throw new Error(`no such ${breed} founder in 5,000`);
  };
  const mushroom = ['MFSD12_Mu'];
  const mushroomPairs = (sire, dam, breed, rng, count) => {
    const seen = { 'M/M': 0, 'M/N': 0, 'N/N': 0 };
    for (let i = 0; i < count; i++) {
      seen[foalPairs(sire, dam, breed, rng).MFSD12_Mushroom] += 1;
    }
    return seen;
  };

  it('is Mushroom in Falabellas and the curls of the Curly horse, and the Falabella file still leaves it out', () => {
    expect(founderOnly.map(({ breed, variantIds }) => `${breed} ${variantIds}`).sort()).toEqual([
      'American Bashkir Curly CURLY_KRT25',
      'American Bashkir Curly CURLY_SP6',
      'Falabella MFSD12_Mu',
    ]);
    expect(profiles.get('Falabella').allowedAlleles.MFSD12_Mushroom).toEqual(['N/N']);
  });

  // At least half the foals of a carrier get it, so fewer than 60 of 200 would be over five sampling errors off.
  it.each(founderOnly)('$breed: $variantIds reaches foals of one carrier', ({ breed, variantIds }) => {
    const rng = seededRng(60);
    const sire = hiddenFounder(breed, 'Stallion', rng, variantIds);
    const dam = hiddenFounder(breed, 'Mare', rng, variantIds, false);
    let reached = 0;
    for (let i = 0; i < 200; i++) {
      const result = breedOne(sire, dam, breed, rng);
      expect(result.status).toBe('bred');
      reached += holds(result.genome, variantIds) ? 1 : 0;
    }
    expect(reached).toBeGreaterThan(60);
  });

  // 1,000 foals: the sampling error of a half is 1.6 points, so 7 points is over four of them.
  it.each([
    ['sire', 'Stallion'],
    ['dam', 'Mare'],
  ])('one Falabella carrier, the %s: half the foals hold one copy, none two', (_parent, carrierSex) => {
    const rng = seededRng(61);
    const parent = sex => hiddenFounder('Falabella', sex, rng, mushroom, sex === carrierSex);
    const seen = mushroomPairs(parent('Stallion'), parent('Mare'), 'Falabella', rng, 1000);
    expect(seen['M/M']).toBe(0);
    expect(Math.abs(seen['M/N'] / 1000 - 0.5)).toBeLessThan(0.07);
  });

  it.each(['stored', 'rebuilt'])('two Falabella carriers, records %s: a quarter hold two copies', source => {
    const rng = seededRng(62);
    const parent = sex => {
      const horse = hiddenFounder('Falabella', sex, rng, mushroom);
      return source === 'stored' ? horse : { ...horse, appearanceGenome: null };
    };
    const [sire, dam] = [parent('Stallion'), parent('Mare')];
    expect(readyParentGenome(sire).source).toBe(source);
    const seen = mushroomPairs(sire, dam, 'Falabella', rng, 1000);
    expect(Math.abs(seen['M/M'] / 1000 - 0.25)).toBeLessThan(0.07);
    expect(Math.abs(seen['M/N'] / 1000 - 0.5)).toBeLessThan(0.07);
  });

  it('a stored foal with two copies gives every foal of its own one', () => {
    const rng = seededRng(63);
    const [sire, dam] = [
      hiddenFounder('Falabella', 'Stallion', rng, mushroom),
      hiddenFounder('Falabella', 'Mare', rng, mushroom),
    ];
    const foals = Array.from({ length: 60 }, () => breedOne(sire, dam, 'Falabella', rng).genome);
    const built = buildGenomeNativeRecord(foals.find(genome => pairsOf(genome).MFSD12_Mushroom === 'M/M'));
    expect(built).toMatchObject({ status: 'built', colorGenotype: { MFSD12_Mushroom: 'M/M' } });
    const parent = row('Filly', built.colorGenotype, built.record);
    const plain = hiddenFounder('Falabella', 'Stallion', rng, mushroom, false);
    expect(mushroomPairs(plain, parent, 'Falabella', rng, 100)).toEqual({ 'M/M': 0, 'M/N': 100, 'N/N': 0 });
  });

  // The controls: the same two carriers. The breed of the foal decides, by its name.
  it.each(['American Shetland Pony', 'Dutch Miniature', 'American Miniature Horse'])(
    'a %s foal, a breed without the approval, never gets it',
    breed => {
      const rng = seededRng(64);
      const carrier = sex => row(sex, { ...generateGenotype(profiles.get(breed), rng), MFSD12_Mushroom: 'M/N' });
      expect(getApprovedFounderCarrierRate('MFSD12_Mu', breed)).toBeNull();
      expect(profiles.get(breed).allowedAlleles.MFSD12_Mushroom).toEqual(['N/N']);
      const seen = mushroomPairs(carrier('Stallion'), carrier('Mare'), breed, rng, 200);
      expect(seen).toEqual({ 'M/M': 0, 'M/N': 0, 'N/N': 200 });
    },
  );

  it('the approval goes by the name, adds only that gene, and changes neither the file nor the live game', () => {
    const rng = seededRng(65);
    const profile = profiles.get('Falabella');
    const before = JSON.stringify(profile);
    const genes = { ...generateGenotype(profile, rng), MFSD12_Mushroom: 'M/M' };
    const sire = row('Stallion', genes);
    const dam = row('Mare', genes);
    const bred = breedName =>
      breedFoalGenes({ sire, dam, foalSex: 'Colt', breedName, breedGeneticProfile: profile, rng });
    expect(pairsOf(bred(' falabella ').genome).MFSD12_Mushroom).toBe('M/M');
    for (const name of ['Shetland pony', undefined, null]) {
      expect(bred(name)).toMatchObject({ status: 'refused', reason: 'breedRulesUnreachable' });
    }
    const pearl = { ...genes, Prl_Pearl: 'prl/prl' };
    expect(breedOne(row('Stallion', pearl), row('Mare', pearl), 'Falabella', rng)).toMatchObject({
      reason: 'breedRulesUnreachable',
    });
    expect(JSON.stringify(profile)).toBe(before);
    expect(inheritColorGenotype(genes, genes, profile, rng).MFSD12_Mushroom).toBe('N/N');
  });
});

describe('two variants in one pair are spelled as the live game spells them', () => {
  it.each([
    ['W_DominantWhite', 'W4', 'W20', 'w'],
    ['SW_SplashWhite', 'SW1', 'SW2', 'n'],
    ['EDXW', 'EDXW1', 'EDXW3', 'n'],
    ['D_Dun', 'D', 'nd1', 'nd2'],
  ])('%s: %s with %s, whichever parent gave which', (locus, a, b, wild) => {
    const rng = seededRng(66);
    for (const [fromSire, fromDam] of [
      [a, b],
      [b, a],
    ]) {
      const sire = row('Stallion', { [locus]: `${fromSire}/${wild}` });
      const dam = row('Mare', { [locus]: `${fromDam}/${wild}` });
      const spellings = new Set();
      for (let i = 0; i < 80; i++) {
        const built = buildGenomeNativeRecord(breedOne(sire, dam, null, rng).genome);
        expect(built.status).toBe('built');
        const pair = built.colorGenotype[locus];
        if (allelePairKey(pair) === allelePairKey(`${a}/${b}`)) {
          spellings.add(pair);
        }
      }
      expect([...spellings]).toEqual([canonicalAllelePair(locus, `${a}/${b}`)]);
    }
  });

  it('and so is every pair of a new horse, a seal brown one included', () => {
    const rng = seededRng(67);
    for (const breed of profiles.keys()) {
      for (let i = 0; i < 5; i++) {
        const { genome } = generateFounderAppearanceGenome({
          breedName: breed,
          breedGeneticProfile: profiles.get(breed),
          sex: 'Mare',
          rng,
        });
        const pairs = pairsOf(genome);
        expect(pairs).toEqual(
          Object.fromEntries(Object.entries(pairs).map(([locus, pair]) => [locus, canonicalAllelePair(locus, pair)])),
        );
      }
    }
  });

  it('a value the game cannot read as a pair is handed back exactly as it was stored', () => {
    const stored = { E_Extension: 'E/e', W_DominantWhite: 'W4', Cr_Cream: null, X_Unknown: 'n/Z', D_Dun: 'nd2/ D' };
    const { genome } = buildAppearanceGenomeRecord(stored, 'Mare');
    expect(projectLegacyColorGenotype(genome)).toMatchObject({ problems: [], colorGenotype: stored });
  });
});

// Every gene in a breed file or in the live list of fatal pairs. `cr` in the Pearl pair is Cream again, not a gene.
describe('every two genes the live game lets meet in a foal also meet here', () => {
  const genes = new Map();
  const listedPairs = [...profiles.values()]
    .map(p => p.allowedAlleles)
    .concat(Object.fromEntries(Object.entries(lethalCombinations).map(([locus, pairs]) => [locus, [...pairs]])));
  for (const [locus, pairs] of listedPairs.flatMap(p => Object.entries(p))) {
    genes.set(locus, new Set([...(genes.get(locus) ?? []), ...pairs.flatMap(splitAlleles)]));
  }
  const wildOf = locus => splitAlleles(genericDefaults[locus] ?? 'n/n')[1];
  // Seal brown and wild bay are written after the foal's black distribution, so Agouti has one gene here: a.
  const notGenes = { A_Agouti: ['A', 'At', 'A+'], E_Extension: ['E'], Prl_Pearl: ['cr'] };
  const all = [...genes].flatMap(([locus, alleles]) =>
    [...alleles]
      .filter(allele => allele !== (notGenes[locus] ? null : wildOf(locus)))
      .filter(allele => ![...(notGenes[locus] ?? []), 'n', 'N'].includes(allele))
      .map(allele => ({ locus, allele })),
  );
  const oneCopy = ({ locus, allele }) => ({
    [locus]: `${allele}/${locus === 'A_Agouti' ? 'A' : locus === 'E_Extension' ? 'E' : wildOf(locus)}`,
  });
  const variantOf = gene => {
    const { genome } = buildAppearanceGenomeRecord(oneCopy(gene), 'Mare');
    return Object.values(genome.chromosomes)[0].unphasedCalls[0].variantId;
  };
  const couples = all.flatMap((a, i) => all.slice(i + 1).map(b => [a, b]));
  const holdsBoth = (pairs, a, b) =>
    a.locus === b.locus
      ? allelePairKey(pairs[a.locus]) === allelePairKey(`${a.allele}/${b.allele}`)
      : splitAlleles(pairs[a.locus]).includes(a.allele) && splitAlleles(pairs[b.locus]).includes(b.allele);

  it('one copy from each parent', () => {
    expect(all.length).toBeGreaterThan(30);
    const rng = seededRng(58);
    const wrong = [];
    for (const [a, b] of couples) {
      const sire = row('Stallion', oneCopy(a));
      const dam = row('Mare', oneCopy(b));
      // A quarter of such foals hold both, so 80 without one is 1 in ten billion.
      let met = false;
      for (let i = 0; i < 80 && !met; i++) {
        met = holdsBoth(foalPairs(sire, dam, null, rng), a, b);
      }
      // White genes that the older viability rule keeps apart are its own decision (appearanceFoalViability.mjs).
      if (met !== isViableChromosome([[variantOf(a)], [variantOf(b)]])) {
        wrong.push(`${a.locus} ${a.allele} with ${b.locus} ${b.allele}: ${met}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('an old gene with no known chromosome', () => {
  it('reaches half the foals of a one-copy parent and all foals of a two-copy parent, one copy each', () => {
    const rng = seededRng(43);
    const plain = row('Mare', { E_Extension: 'E/E' });
    const copies = sirePair => {
      const sire = row('Stallion', { SW_SplashWhite: sirePair });
      return Array.from({ length: 2000 }, () => {
        const result = breedOne(sire, plain, null, rng);
        return result.genome.unplacedCalls.reduce((sum, c) => sum + c.dosage, 0);
      });
    };
    // 2,000 foals: the sampling error of a half is 1.1 points, so 5 points is over four of them.
    const oneCopy = copies('SW/n');
    expect(Math.max(...oneCopy)).toBe(1);
    expect(Math.abs(oneCopy.filter(n => n === 1).length / 2000 - 0.5)).toBeLessThan(0.05);
    expect(new Set(copies('SW/SW'))).toEqual(new Set([1]));
  });

  it('two carriers can give two copies, and the record still holds together', () => {
    const rng = seededRng(44);
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const carrier = { SW_SplashWhite: 'SW/n' };
      const { genome } = breedOne(row('Stallion', carrier), row('Mare', carrier), null, rng);
      const built = buildGenomeNativeRecord(genome);
      expect(built.status).toBe('built');
      seen.add(built.colorGenotype.SW_SplashWhite);
    }
    expect([...seen].sort()).toEqual(['SW/SW', 'SW/n', 'n/n']);
  });
});

it('a Gypsy parent with three or four copies of Cream and Snowdrop has foals', () => {
  const rng = seededRng(45);
  const slc = new Set(['SLC45A2_Cr', 'SLC45A2_Prl', 'SLC45A2_Sno']);
  for (const snowdrop of ['sdp/n', 'sdp/sdp']) {
    for (let i = 0; i < 100; i++) {
      const sire = row('Stallion', {
        ...generateGenotype(profiles.get('Gypsy horse'), rng),
        Cr_Cream: 'Cr/Cr',
        Sdp_Snowdrop: snowdrop,
      });
      const result = breedOne(sire, founder('Gypsy horse', 'Mare', rng), 'Gypsy horse', rng);
      expect(result.status).toBe('bred');
      const calls = result.genome.chromosomes.ECA21.copies.flatMap(copy => copy.phasedVariants);
      expect(calls.filter(c => slc.has(c.variantId)).length).toBeLessThanOrEqual(4);
    }
  }
});

describe('a pairing that cannot work is refused, never thrown', () => {
  const stallion = (genes = {}) => row('Stallion', { E_Extension: 'E/e', ...genes });
  const mare = (genes = {}) => row('Mare', { E_Extension: 'E/e', ...genes });
  const cream = { Cr_Cream: 'Cr/Cr' };

  it.each([
    ['a mare as the sire', mare(), mare(), 'Filly', null, 'sireNotXY'],
    ['a stallion as the dam', stallion(), stallion(), 'Filly', null, 'damNotXX'],
    ['a foal with no sex', stallion(), mare(), null, null, 'foalSexUnknown'],
    ['a sire with no sex', row(null, { E_Extension: 'E/e' }), mare(), 'Colt', null, 'parentSexChromosomesUnknown'],
    ['a dam with no genotype', stallion(), row('Mare', null), 'Colt', null, 'parentGenomeUnusable'],
    ['a dam with an empty genotype', stallion(), row('Mare', {}), 'Colt', null, 'parentGenomeUnusable'],
    [
      'two parents that can only give a fatal pair',
      stallion({ O_FrameOvero: 'O/O' }),
      mare({ O_FrameOvero: 'O/O' }),
      'Colt',
      null,
      'noViableCombination',
    ],
    [
      'two parents that can only give a gene the breed does not have',
      stallion(cream),
      mare(cream),
      'Colt',
      'Friesian',
      'breedRulesUnreachable',
    ],
  ])('%s', (_what, sire, dam, foalSex, breed, reason) => {
    expect(breedOne(sire, dam, breed, seededRng(46), foalSex)).toMatchObject({ status: 'refused', reason });
  });

  it('a random source that fails is refused too', () => {
    const failing = () => {
      throw new Error('rng down');
    };
    expect(breedOne(stallion(), mare(), null, failing)).toMatchObject({ status: 'refused', reason: 'breedingFailed' });
    expect(breedOne(stallion(), mare(), null, () => Number.NaN)).toMatchObject({
      status: 'refused',
      reason: 'breedingFailed',
    });
  });

  it('the live inheritance still gives such a foal a complete coat its breed allows', () => {
    const profile = profiles.get('Friesian');
    const sire = stallion(cream);
    const dam = mare(cream);
    expect(breedOne(sire, dam, 'Friesian', seededRng(47)).status).toBe('refused');
    const live = inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, profile, seededRng(47));
    expect(live.Cr_Cream).toBe('n/n');
    expect(calculatePhenotype(live).colorName).not.toBe('Unknown');
  });
});

describe('seal brown and wild bay in the old spelling', () => {
  const bay = pair => {
    const genes = { E_Extension: 'E/E', A_Agouti: pair };
    return breedOne(row('Stallion', genes), row('Mare', genes), null, seededRng(48)).genome;
  };
  const everyPair = ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'];

  it.each([
    ['A/A', 800, everyPair, 'At/At', /Seal Brown$/],
    ['A/A', 200, everyPair, 'A+/A', /^Wild Bay$/],
    ['A/A', 500, everyPair, 'A/A', / Bay$/],
    ['a/a', 200, everyPair, 'a/a', /Black$/],
    // The breed does not list the usual pair: the one it lists with as many copies of a.
    ['A/A', 200, ['A/A', 'A+/A+'], 'A+/A+', /^Wild Bay$/],
    // Not listed, but the breed has both genes (q428).
    ['A/A', 800, ['a/a', 'A/a', 'At/a'], 'At/At', /Seal Brown$/],
    // The breed cannot be it at all.
    ['A/A', 200, ['a/a', 'A/a', 'A/A'], 'A/A', / Bay$/],
    ['A/A', 800, undefined, 'At/At', /Seal Brown$/],
    ['A/A', undefined, everyPair, 'A/A', / Bay$/],
    ['A/A', null, everyPair, 'A/A', / Bay$/],
  ])('%s with a black distribution of %s', (pair, score, allowed, marked, name) => {
    const genome = bay(pair);
    const before = JSON.parse(JSON.stringify(genome));
    const built = buildGenomeNativeRecord(withBayBandTokens(genome, score, allowed));
    expect(built.status).toBe('built');
    expect(built.colorGenotype.A_Agouti).toBe(marked);
    expect(calculatePhenotype(built.colorGenotype).colorName).toMatch(name);
    expect(genome).toEqual(before);
  });

  it('one copy of a stays one copy, and a second marking replaces the first', () => {
    const rng = seededRng(49);
    const foals = Array.from({ length: 60 }, () => {
      const genes = { E_Extension: 'E/E', A_Agouti: 'A/a' };
      return breedOne(row('Stallion', genes), row('Mare', genes), null, rng).genome;
    }).filter(genome => pairsOf(genome).A_Agouti === 'A/a');
    expect(foals.length).toBeGreaterThan(0);
    for (const genome of foals) {
      const seal = withBayBandTokens(genome, 700, everyPair);
      expect(pairsOf(seal).A_Agouti).toBe('At/a');
      expect(pairsOf(withBayBandTokens(seal, 100, everyPair)).A_Agouti).toBe('A+/a');
      expect(withBayBandTokens(seal, 500, everyPair)).toEqual(genome);
    }
  });
});

describe('a breed that has no ordinary bay, or no wild bay', () => {
  const parentRecord = bayBlackDistribution => ({
    recordVersion: 1,
    modelVersion: 1,
    status: 'current',
    values: { bayBlackDistribution, sooty: 400, pangare: 300, flaxen: 300 },
    provenance: { kind: 'breedSeed' },
    problems: [],
  });
  const foalOf = (breed, value, rng) => {
    const allowedAgoutiPairs = profiles.get(breed).allowedAlleles.A_Agouti;
    const { genome } = breedOne(founder(breed, 'Stallion', rng), founder(breed, 'Mare', rng), breed, rng);
    const { values } = buildInheritedTendencyRecord({
      sireTendencies: parentRecord(value),
      damTendencies: parentRecord(value),
      allowedAgoutiPairs,
      rng,
    });
    const marked = withBayBandTokens(genome, values.bayBlackDistribution, allowedAgoutiPairs);
    return { score: values.bayBlackDistribution, name: calculatePhenotype(pairsOf(marked)).colorName };
  };

  it('an Abaga foal is never bay, whatever its parents hide', () => {
    const rng = seededRng(50);
    const names = [0, 400, 500, 800].flatMap(value =>
      Array.from({ length: 60 }, () => foalOf('Abaga', value, rng).name),
    );
    expect(names.filter(name => /Bay$/.test(name))).toEqual([]);
    expect(names.some(name => /Seal Brown$/.test(name))).toBe(true);
  });

  it.each(['Haflinger', 'Gidran', 'Suffolk Punch'])('a %s foal never holds a wild bay value', breed => {
    const rng = seededRng(51);
    for (const value of [200, 400, 500]) {
      for (let i = 0; i < 60; i++) {
        expect(foalOf(breed, value, rng).score).toBeGreaterThan(349);
      }
    }
  });

  it('every breed’s foals stay inside its own bands', () => {
    const rng = seededRng(52);
    for (const [breed, profile] of profiles) {
      const allowed = profile.allowedAlleles.A_Agouti;
      const has = allele => allowed.some(pair => splitAlleles(pair).includes(allele));
      if (!has('A') && !has('At') && !has('A+')) {
        continue;
      }
      for (const value of [250, 500, 750]) {
        const score = drawInheritedBlackDistribution({
          sireValue: value,
          damValue: value,
          allowedAgoutiPairs: allowed,
          rng,
        });
        const band = score <= 349 ? 'A+' : score <= 650 ? 'A' : 'At';
        expect(`${breed} ${band} ${has(band)}`).toBe(`${breed} ${band} true`);
      }
    }
  });
});
