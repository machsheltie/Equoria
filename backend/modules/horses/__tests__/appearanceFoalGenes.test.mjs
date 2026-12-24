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
import {
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  projectLegacyColorGenotype,
} from '../services/appearanceGenomeRecord.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { enforceBreedRestrictions, inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { buildInheritedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { drawInheritedBlackDistribution } from '../services/appearanceTendencyModel.mjs';
import { allelePairKey, buildDisallowedMap, lethalCombinations, splitAlleles } from '../services/allelePairRules.mjs';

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
  breedFoalGenes({ sire, dam, foalSex, breedGeneticProfile: breed === null ? null : profiles.get(breed), rng });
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
    const [allele] = splitAlleles(pair);
    const wild = splitAlleles(generateGenotype(null, () => 0.5)[locus])[1];
    const carrier = sex => row(sex, { ...generateGenotype(profiles.get(breed), rng), [locus]: `${allele}/${wild}` });
    let carriers = 0;
    for (let i = 0; i < 200; i++) {
      const pairs = foalPairs(carrier('Stallion'), carrier('Mare'), breed, rng);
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
