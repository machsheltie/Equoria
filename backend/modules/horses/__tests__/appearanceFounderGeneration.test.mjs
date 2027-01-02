/**
 * appearanceFounderGeneration.test.mjs
 *
 * Equoria-8xxnf.11: genome-native founders. A new founder is drawn from its
 * breed's approved colour odds, gated by breed provenance (q322-q327, q408),
 * given the owner-approved labeled carrier draws (q324 / Q-DESK-496, via
 * drawFounderVariantCopies), phased once and persisted, and re-rolled silently
 * when a combination would be fatal or unproven (q394 / q430). Its legacy
 * colorGenotype is a verified projection that matches what the live generator
 * draws from the same random sequence (counterfactual equivalence).
 *
 * Real seed data from backend/data/breeds, real code, seeded RNG, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { buildGenomeNativeRecord, readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import {
  fromLegacyColorGenotype,
  legacyLocusKeys,
  normalizeLegacyPair,
} from '../services/legacyColorGenotypeConversion.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { buildBreedSeedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { compareAppearanceEquivalence } from '../services/appearanceLegacyEquivalence.mjs';
import { breedFoalAppearanceGenome } from '../services/appearanceGenomeBreeding.mjs';
import { linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedProfiles = {};
for (const file of readdirSync(breedsDir)) {
  const body = readFileSync(join(breedsDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

const clone = value => JSON.parse(JSON.stringify(value));

/** A real profile with some loci forced to one weighted set of pairs. */
function planted(breedName, weightsByLocus) {
  const profile = clone(seedProfiles[breedName] ?? seedProfiles.Arabian);
  for (const [locus, weights] of Object.entries(weightsByLocus)) {
    profile.alleleWeights[locus] = weights;
    profile.allowedAlleles[locus] = Object.keys(weights);
  }
  return profile;
}

function founder(breedName, profile, seed, sex = 'Mare') {
  return generateFounderAppearanceGenome({
    breedName,
    breedGeneticProfile: profile,
    sex,
    rng: seededRng(seed),
  });
}

function copyIds(genome, chromosomeId) {
  return (genome.chromosomes[chromosomeId]?.copies ?? []).map(c => c.phasedVariants.map(v => v.variantId));
}

function dosage(genome, variantId) {
  return Object.values(genome.chromosomes)
    .flatMap(c => c.copies.flatMap(copy => copy.phasedVariants))
    .filter(v => v.variantId === variantId).length;
}

/** The hidden game's color name for a founder. */
function hiddenName(genome, sex = 'Mare') {
  const { record, colorGenotype } = buildGenomeNativeRecord(genome);
  const named = resolveMolecularPhenotypeName(record, { colorGenotype, sex }, null, { explicitShade: 'standard' });
  expect(named.status).toBe('resolved');
  return named.phenotype.baseColorName;
}

describe('genome-native founders', () => {
  it('are valid, fully phased once, and say how they were made', () => {
    for (const [i, breed] of Object.keys(seedProfiles).slice(0, 60).entries()) {
      const result = founder(breed, seedProfiles[breed], 1000 + i, i % 2 ? 'Stallion' : 'Mare');
      expect(result.status).toBe('generated');
      const { genome } = result;
      expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
      expect(genome.migrationProvenance).toBe('founderGenerated');
      expect(genome.sexChromosomes).toBe(i % 2 ? 'XY' : 'XX');
      for (const chromosome of Object.values(genome.chromosomes)) {
        expect(chromosome.phaseResolution).toBe('RESOLVED');
        expect(chromosome.unphasedCalls).toEqual([]);
        chromosome.copies.forEach(copy => copy.phasedVariants.forEach(v => expect(v.phaseQuality).toBe('STATISTICAL')));
      }
    }
  });

  it('project to the same legacy colours the live generator draws from the same sequence', () => {
    let compared = 0;
    for (const [i, breed] of Object.keys(seedProfiles).entries()) {
      const seed = 5000 + i;
      const result = founder(breed, seedProfiles[breed], seed);
      expect(result.status).toBe('generated');
      if (result.provenanceAdjustments.length > 0 || result.carrierDraws.length > 0 || result.attempts > 1) {
        continue;
      }
      const live = generateGenotype(seedProfiles[breed], seededRng(seed));
      const built = buildGenomeNativeRecord(result.genome);
      expect(built.status).toBe('built');
      for (const locus of legacyLocusKeys) {
        expect([locus, normalizeLegacyPair(locus, built.colorGenotype[locus])]).toEqual([
          locus,
          normalizeLegacyPair(locus, live[locus]),
        ]);
      }
      compared++;
    }
    expect(compared).toBeGreaterThan(250);
  });

  it('read back as current records whose biology matches their projection', () => {
    for (const [i, breed] of ['American Paint Horse', 'Arabian', 'Thoroughbred', 'Falabella'].entries()) {
      for (let k = 0; k < 25; k++) {
        const sex = k % 2 ? 'Colt' : 'Filly';
        const { genome } = founder(breed, seedProfiles[breed], 7000 + i * 100 + k, sex);
        const { record, colorGenotype } = buildGenomeNativeRecord(genome);
        expect(readAppearanceGenomeRecord(record, { colorGenotype, sex }).state).toBe('current');
        const compared = compareAppearanceEquivalence({ colorGenotype, sex, appearanceGenome: record });
        expect(compared.status).toBe('compared');
        expect(compared.channels.filter(c => c.outcome === 'unexpectedMismatch')).toEqual([]);
      }
    }
  });

  it('follow breed provenance: a variant the breed may not seed is not generated (q327)', () => {
    const forced = { W_DominantWhite: { 'W3/w': 1 } };
    const tb = founder('Thoroughbred', planted('Thoroughbred', forced), 1);
    expect(dosage(tb.genome, 'KIT_W3')).toBe(0);
    expect(tb.provenanceAdjustments).toEqual([
      { variantId: 'KIT_W3', unitId: 'KIT_W3', reason: 'outsideDocumentedProvenance', rulingRef: 'q327' },
    ]);
    const arabian = founder('Arabian', planted('Arabian', forced), 1);
    expect(dosage(arabian.genome, 'KIT_W3')).toBe(1);
    expect(arabian.provenanceAdjustments).toEqual([]);
    // Equoria-fyw3w with Equoria-6d9vi (Q-DESK-813): the Welara carries what its parent breeds carry.
    const welara = founder('Welara', planted('Welara', forced), 1);
    expect(dosage(welara.genome, 'KIT_W3')).toBe(1);
    expect(welara.provenanceAdjustments).toEqual([]);
  });

  it.each(['Lipizzan', 'Noriker horse'])('keep SW2 in %s only when supplied by the profile', breed => {
    const supplied = planted(breed, { SW_SplashWhite: { 'SW2/n': 1 } });
    const carrier = founder(breed, supplied, 408);
    expect(dosage(carrier.genome, 'PAX3_SW2')).toBe(1);
    expect(carrier.provenanceAdjustments).toEqual([]);
    expect(carrier.carrierDraws).toEqual([]);

    const absent = planted(breed, { SW_SplashWhite: { 'n/n': 1 } });
    const noncarrier = founder(breed, absent, 408);
    expect(dosage(noncarrier.genome, 'PAX3_SW2')).toBe(0);
    expect(noncarrier.carrierDraws).toEqual([]);
  });

  it('filter out supplied SW2 outside documented breeds (q408)', () => {
    const supplied = planted('Haflinger', { SW_SplashWhite: { 'SW2/n': 1 } });
    const result = founder('Haflinger', supplied, 408);
    expect(dosage(result.genome, 'PAX3_SW2')).toBe(0);
    expect(result.provenanceAdjustments).toEqual([
      { variantId: 'PAX3_SW2', unitId: 'PAX3_SW2', reason: 'outsideDocumentedProvenance', rulingRef: 'q408' },
    ]);
  });

  it('draw the labeled gameplay-only Falabella Mushroom carrier at about 4% (q324, Q-DESK-496)', () => {
    const rng = seededRng(324);
    const n = 3000;
    let carriers = 0;
    for (let i = 0; i < n; i++) {
      const result = generateFounderAppearanceGenome({
        breedName: 'Falabella',
        breedGeneticProfile: seedProfiles.Falabella,
        sex: 'Mare',
        rng,
      });
      const mu = copyIds(result.genome, 'ECA7')
        .flat()
        .filter(id => id === 'MFSD12_Mu');
      expect(mu.length).toBeLessThan(2);
      if (mu.length === 1) {
        carriers++;
        const call = result.genome.chromosomes.ECA7.copies
          .flatMap(c => c.phasedVariants)
          .find(v => v.variantId === 'MFSD12_Mu');
        expect(call.provenanceLabel).toEqual({
          unitId: 'MFSD12_Mu',
          evidenceBasis: 'xGameplayOnly',
          reason: 'gameplayOnlyRareFounder',
          rulingRef: 'q324',
        });
        const built = buildGenomeNativeRecord(result.genome);
        expect(built.colorGenotype.MFSD12_Mushroom).toBe('M/N');
        expect(JSON.stringify(built.record)).toContain('gameplayOnlyRareFounder');
      }
    }
    expect(carriers / n).toBeGreaterThan(0.03);
    expect(carriers / n).toBeLessThan(0.05);
  });

  it('keep both Snowdrop copies of a Gypsy horse and none in another breed (q322, Equoria-hu3w2)', () => {
    // Cream is held off so only Snowdrop is counted here; the two together are below (Q-DESK-1146 A).
    const forced = { Sdp_Snowdrop: { 'sdp/sdp': 1 }, Cr_Cream: { 'n/n': 1 } };
    for (let seed = 0; seed < 20; seed++) {
      const gypsy = founder('Gypsy horse', planted('Gypsy horse', forced), seed);
      expect(gypsy.status).toBe('generated');
      expect(dosage(gypsy.genome, 'SLC45A2_Sno')).toBe(2);
      expect(gypsy.provenanceAdjustments).toEqual([]);
    }
    const arabian = founder('Arabian', planted('Arabian', forced), 1);
    expect(arabian.status).toBe('generated');
    expect(dosage(arabian.genome, 'SLC45A2_Sno')).toBe(0);
  });

  it.each([
    ['Snowdrop Palomino', 'e/e', 'a/a'],
    ['Snowdrop Buckskin', 'E/E', 'A/A'],
    ['Snowdrop Wild Buckskin', 'E/E', 'A+/a'],
    ['Snowdrop Seal Buckskin', 'E/E', 'At/At'],
    ['Snowdrop Smoky Black', 'E/E', 'a/a'],
  ])('can draw a %s Gypsy horse whose hidden genes agree with that coat (Q-DESK-1146 A)', (coat, extension, agouti) => {
    const profile = planted('Gypsy horse', {
      E_Extension: { [extension]: 1 },
      A_Agouti: { [agouti]: 1 },
      Cr_Cream: { 'n/Cr': 1 },
      Sdp_Snowdrop: { 'sdp/sdp': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Z_Silver: { 'n/n': 1 },
      Ch_Champagne: { 'n/n': 1 },
      G_Gray: { 'g/g': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
    });
    for (let seed = 0; seed < 10; seed++) {
      const result = founder('Gypsy horse', profile, seed);
      expect(result.status).toBe('generated');
      expect(result.attempts).toBe(1);
      expect([dosage(result.genome, 'SLC45A2_Cr'), dosage(result.genome, 'SLC45A2_Sno')]).toEqual([1, 2]);
      const { record, colorGenotype } = buildGenomeNativeRecord(result.genome);
      // Either parent's side of a pair may be written first, so the Cream pair is read sorted.
      expect(colorGenotype.Cr_Cream.split('/').sort()).toEqual(['Cr', 'n']);
      expect(colorGenotype).toMatchObject({ E_Extension: extension, A_Agouti: agouti, Sdp_Snowdrop: 'sdp/sdp' });
      const shown = calculateBreedPhenotype(colorGenotype, profile, seededRng(seed));
      expect(shown.colorName).toBe(coat);
      // Wild and Seal are read from the hidden black distribution, which is drawn to fit the shown coat.
      const tendencies = buildBreedSeedTendencyRecord({
        breedMeans: profile.appearanceTendencyMeans,
        colorGenotype,
        pigmentPriorScores: profile.pigmentPriorScores,
        markingBias: profile.markingBias,
        phenotype: shown,
        hairPriorScores: profile.hairPriorScores,
        rng: seededRng(seed),
      });
      const named = resolveMolecularPhenotypeName(record, { colorGenotype, sex: 'Mare' }, tendencies);
      expect(named.phenotype.baseColorName).toBe(coat);
    }
  });

  it.each([
    ['Palomino Pearl', 'e/e', 'a/a', { Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' }, [1, 1, 0, 0]],
    ['Buckskin Pearl', 'E/E', 'A/A', { Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' }, [1, 1, 0, 0]],
    ['Black Pearl', 'E/E', 'a/a', { Prl_Pearl: 'prl/prl' }, [0, 2, 0, 0]],
    ['Snowdrop Chestnut Pearl', 'e/e', 'a/a', { Prl_Pearl: 'prl/prl', Sdp_Snowdrop: 'sdp/sdp' }, [0, 2, 2, 0]],
    ['Snowdrop Bay Pearl', 'E/E', 'A/A', { Prl_Pearl: 'prl/prl', Sdp_Snowdrop: 'sdp/sdp' }, [0, 2, 2, 0]],
    ['Snowdrop Black Pearl', 'E/E', 'a/a', { Prl_Pearl: 'prl/prl', Sdp_Snowdrop: 'sdp/sdp' }, [0, 2, 2, 0]],
    ['Gold Champagne', 'e/e', 'a/a', { Ch_Champagne: 'Ch/Ch' }, [0, 0, 0, 2]],
    [
      'Classic Cream Pearl Champagne',
      'E/E',
      'a/a',
      { Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl', Ch_Champagne: 'Ch/n' },
      [1, 1, 0, 1],
    ],
  ])(
    'can draw a %s Gypsy horse whose hidden genes agree with that coat (Equoria-m17cc, Q-DESK-969 A)',
    (coat, extension, agouti, rare, copies) => {
      const { alleleWeights } = seedProfiles['Gypsy horse'];
      for (const [locus, pair] of Object.entries(rare)) {
        expect([locus, pair, alleleWeights[locus][pair] > 0]).toEqual([locus, pair, true]);
      }
      const genes = {
        E_Extension: extension,
        A_Agouti: agouti,
        Cr_Cream: 'n/n',
        Prl_Pearl: 'n/n',
        Ch_Champagne: 'n/n',
        Sdp_Snowdrop: 'n/n',
        G_Gray: 'g/g',
        ...rare,
      };
      const weights = Object.fromEntries(Object.entries(genes).map(([locus, pair]) => [locus, { [pair]: 1 }]));
      const profile = planted('Gypsy horse', weights);
      for (let seed = 0; seed < 10; seed++) {
        const result = founder('Gypsy horse', profile, seed);
        expect(result.attempts).toBe(1);
        expect(result.provenanceAdjustments).toEqual([]);
        const variants = ['SLC45A2_Cr', 'SLC45A2_Prl', 'SLC45A2_Sno', 'SLC36A1_Ch'];
        expect(variants.map(id => dosage(result.genome, id))).toEqual(copies);
        const { colorGenotype } = buildGenomeNativeRecord(result.genome);
        expect(calculateBreedPhenotype(colorGenotype, profile, seededRng(seed)).colorName).toBe(coat);
        expect(hiddenName(result.genome)).toBe(coat);
      }
    },
  );

  it('leave every real Gypsy founder exactly as the live game rolls it (Q-DESK-1146 A)', () => {
    const profile = seedProfiles['Gypsy horse'];
    let creamWithTwoSnowdrops = 0;
    for (let seed = 0; seed < 20000; seed++) {
      const { genome, attempts } = founder('Gypsy horse', profile, seed);
      const live = generateGenotype(profile, seededRng(seed));
      const liveCream = live.Cr_Cream.split('/').filter(token => token === 'Cr').length;
      const liveSnowdrop = live.Sdp_Snowdrop.split('/').filter(token => token === 'sdp').length;
      const got = [dosage(genome, 'SLC45A2_Cr'), dosage(genome, 'SLC45A2_Sno')];
      if (attempts !== 1 || got[0] !== liveCream || got[1] !== liveSnowdrop) {
        throw new Error(`seed ${seed}: ${attempts} attempts, ${got} for ${live.Cr_Cream} ${live.Sdp_Snowdrop}`);
      }
      creamWithTwoSnowdrops += liveCream > 0 && liveSnowdrop === 2 ? 1 : 0;
    }
    expect(creamWithTwoSnowdrops).toBeGreaterThan(0);
  });

  it.each(['Andalusian', 'American Quarter Horse'])('can still make a Perlino Pearl %s (q317)', breed => {
    const { alleleWeights } = seedProfiles[breed];
    const pearlCarrier = Object.keys(alleleWeights.Prl_Pearl).find(pair => /^(n\/prl|prl\/n)$/.test(pair));
    expect(alleleWeights.Cr_Cream['Cr/Cr']).toBeGreaterThan(0);
    expect(alleleWeights.Prl_Pearl[pearlCarrier]).toBeGreaterThan(0);
    const profile = planted(breed, {
      E_Extension: { 'E/E': 1 },
      A_Agouti: { 'A/A': 1 },
      Cr_Cream: { 'Cr/Cr': 1 },
      Prl_Pearl: { [pearlCarrier]: 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Z_Silver: { 'n/n': 1 },
      Ch_Champagne: { 'n/n': 1 },
      G_Gray: { 'g/g': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
      BR1_Brindle1: { 'n/n': 1 },
    });
    for (let seed = 0; seed < 10; seed++) {
      const result = founder(breed, profile, seed);
      expect(result.attempts).toBe(1);
      expect(hiddenName(result.genome)).toBe('Perlino Pearl');
    }
  });

  it('never call a Falabella founder a Mushroom (Q-DESK-496, Q-DESK-1089)', () => {
    // Gray and pattern names would hide the word, so every carrier here is a plain coat.
    const plain = planted('Falabella', {
      G_Gray: { 'g/g': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
      W_DominantWhite: { 'w/w': 1 },
    });
    let carriers = 0;
    for (let seed = 0; seed < 1500; seed++) {
      const { genome } = founder('Falabella', plain, seed);
      if (dosage(genome, 'MFSD12_Mu') === 1) {
        carriers++;
        expect(hiddenName(genome)).not.toContain('Mushroom');
      }
    }
    expect(carriers).toBeGreaterThan(20);
  });

  it('keep every white gene their breed file rolls, just as the live game rolls it (Equoria-8xxnf.39)', () => {
    const whiteIds = new Map();
    const whiteIdsOf = genotype => {
      const { W_DominantWhite, SW_SplashWhite } = genotype;
      const key = `${W_DominantWhite} ${SW_SplashWhite}`;
      if (!whiteIds.has(key)) {
        const { genome } = fromLegacyColorGenotype({ W_DominantWhite, SW_SplashWhite }, { sexChromosomes: 'XX' });
        const calls = Object.values(genome.chromosomes).flatMap(c => c.unphasedCalls);
        whiteIds.set(key, calls.flatMap(c => Array(c.dosage).fill(c.variantId)).sort());
      }
      return whiteIds.get(key);
    };
    const isWhite = id => /^(KIT_W\d|(MITF|PAX3)_SW\d)/.test(id);
    const breeds = [
      'Quarab',
      'American Paint Horse',
      'American Quarter Horse',
      'American Warmblood',
      'American Indian Horse',
    ];
    for (const breed of breeds) {
      const profile = seedProfiles[breed];
      const met = new Set();
      for (let seed = 0; seed < 4000; seed++) {
        const { genome, attempts, provenanceAdjustments } = founder(breed, profile, seed);
        const live = generateGenotype(profile, seededRng(seed));
        expect(provenanceAdjustments).toEqual([]);
        if (attempts > 1) {
          // Like with like: the only live rolls that differ hold a pair Equoria re-rolls (q394, q430).
          expect(live.TO_Tobiano).toBe('TO/TO');
          expect(whiteIdsOf(live).some(id => id.startsWith('KIT_'))).toBe(true);
          continue;
        }
        const got = Object.values(genome.chromosomes)
          .flatMap(c => c.copies.flatMap(copy => copy.phasedVariants.map(v => v.variantId)))
          .filter(isWhite)
          .sort();
        expect([breed, seed, got]).toEqual([breed, seed, whiteIdsOf(live)]);
        got.forEach(id => met.add(id));
      }
      const rolled = ['W_DominantWhite', 'SW_SplashWhite'].flatMap(locus =>
        Object.entries(profile.alleleWeights[locus])
          .filter(([, weight]) => weight > 0)
          .flatMap(([pair]) => whiteIdsOf({ W_DominantWhite: 'w/w', SW_SplashWhite: 'n/n', [locus]: pair })),
      );
      expect([breed, [...met].sort()]).toEqual([breed, [...new Set(rolled)].sort()]);
    }
  });

  it('match the breed odds they were drawn from (seeded frequency check)', () => {
    const rng = seededRng(99);
    const profile = seedProfiles['American Paint Horse'];
    const n = 3000;
    const counts = { to: { 0: 0, 1: 0, 2: 0 }, e: { 0: 0, 1: 0, 2: 0 } };
    for (let i = 0; i < n; i++) {
      const { genome } = generateFounderAppearanceGenome({
        breedName: 'American Paint Horse',
        breedGeneticProfile: profile,
        sex: 'Mare',
        rng,
      });
      counts.to[dosage(genome, 'KIT_TO')]++;
      counts.e[dosage(genome, 'MC1R_e')]++;
    }
    const near = (got, want) => expect(Math.abs(got / n - want)).toBeLessThan(0.03);
    near(counts.to[0], profile.alleleWeights.TO_Tobiano['to/to']);
    near(counts.to[1], profile.alleleWeights.TO_Tobiano['TO/to']);
    near(counts.e[2], profile.alleleWeights.E_Extension['e/e']);
    near(counts.e[0], profile.alleleWeights.E_Extension['E/E']);
  });

  it('arrange different genes at random but never invent a same-gene cis haplotype', () => {
    const profile = planted('American Paint Horse', {
      E_Extension: { 'E/e': 1 },
      TO_Tobiano: { 'TO/to': 1 },
      SB1_Sabino1: { 'SB1/n': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      W_DominantWhite: { 'w/w': 1 },
    });
    const arrangements = new Set();
    for (let seed = 0; seed < 200; seed++) {
      const copies = copyIds(founder('American Paint Horse', profile, seed).genome, 'ECA3');
      expect(copies.some(ids => ids.includes('KIT_TO') && ids.includes('KIT_SB1'))).toBe(false);
      arrangements.add(copies.some(ids => ids.includes('MC1R_e') && ids.includes('KIT_TO')));
    }
    expect([...arrangements].sort()).toEqual([false, true]);
  });

  it('re-roll silently: an unproven compound is phased in cis, an unproven homozygote never forms', () => {
    const quarterHorse = 'American Quarter Horse';
    const cis = planted(quarterHorse, { TO_Tobiano: { 'TO/to': 1 }, W_DominantWhite: { 'W31/w': 1 } });
    for (let seed = 0; seed < 50; seed++) {
      const copies = copyIds(founder(quarterHorse, cis, seed).genome, 'ECA3');
      expect(copies.some(ids => ids.includes('KIT_TO') && ids.includes('KIT_W31'))).toBe(true);
    }
    // Tobiano with W3 is born (Q-DESK-1161 A), so the two sit on opposite copies.
    const trans = planted('Arabian', { TO_Tobiano: { 'TO/to': 1 }, W_DominantWhite: { 'W3/w': 1 } });
    for (let seed = 0; seed < 50; seed++) {
      const copies = copyIds(founder('Arabian', trans, seed).genome, 'ECA3');
      expect(copies.map(ids => ids.filter(id => id === 'KIT_TO' || id === 'KIT_W3')).sort()).toEqual([
        ['KIT_TO'],
        ['KIT_W3'],
      ]);
    }
    const mixed = planted('Camarillo White', { W_DominantWhite: { 'W4/W4': 0.5, 'W4/w': 0.5 } });
    let rerolled = 0;
    for (let seed = 0; seed < 100; seed++) {
      const result = founder('Camarillo White', mixed, seed);
      expect(result.status).toBe('generated');
      expect(dosage(result.genome, 'KIT_W4')).toBe(1);
      rerolled += result.attempts > 1 ? 1 : 0;
    }
    expect(rerolled).toBeGreaterThan(0);
  });

  it('refuse deterministically, with no horse, when the odds allow no viable founder', () => {
    const only = planted('Camarillo White', { W_DominantWhite: { 'W4/W4': 1 } });
    const result = founder('Camarillo White', only, 3);
    expect(result).toEqual({ status: 'refused', reason: 'noViableFounder', attempts: 100 });
  });

  // Owner ruling Q-DESK-1310 C (2026-12-30, Equoria-dklvd.3; authorizes this change). Old contract: the real file always gives one
  // W4. New contract: one or none, as the genes drawn say, and never two.
  it('preserve one KIT_W4 or none, as drawn, from the real Camarillo White Horse seed file under both names', () => {
    const parsed = parseBreedSourceFile(
      readFileSync(join(breedsDir, 'Camarillo White Horse.txt'), 'utf8'),
      'Camarillo White Horse.txt',
    );
    expect(parsed.name).toBe('Camarillo White Horse');

    for (const breedName of [parsed.name, 'Camarillo White']) {
      const drawnPairs = new Set();
      for (let seed = 0; seed < 1500; seed++) {
        const result = founder(breedName, parsed.profile, seed, seed % 2 === 0 ? 'Stallion' : 'Mare');
        expect([result.status, result.attempts]).toEqual(['generated', 1]);
        const drawn = generateGenotype(parsed.profile, seededRng(seed)).W_DominantWhite;
        drawnPairs.add(drawn);
        expect([seed, dosage(result.genome, 'KIT_W4')]).toEqual([seed, drawn === 'W4/w' ? 1 : 0]);
        expect(result.provenanceAdjustments).toEqual([]);
        const built = buildGenomeNativeRecord(result.genome);
        expect(built.status).toBe('built');
        expect(built.colorGenotype.W_DominantWhite).toBe(drawn);
      }
      expect([...drawnPairs].sort()).toEqual(['W4/w', 'w/w']);
    }
  });

  it('reject W4/W4 for Camarillo White Horse and keep unrelated breeds restricted from KIT_W4', () => {
    const profileWithW4W4Allowed = clone(seedProfiles['Camarillo White Horse']);
    delete profileWithW4W4Allowed.disallowedCombinations;
    profileWithW4W4Allowed.alleleWeights.W_DominantWhite = { 'W4/W4': 0.5, 'W4/w': 0.5 };
    profileWithW4W4Allowed.allowedAlleles.W_DominantWhite = ['W4/W4', 'W4/w'];

    let rerolled = 0;
    for (let seed = 0; seed < 100; seed++) {
      const result = founder('Camarillo White Horse', profileWithW4W4Allowed, seed);
      expect(result.status).toBe('generated');
      expect(dosage(result.genome, 'KIT_W4')).toBe(1);
      rerolled += result.attempts > 1 ? 1 : 0;
    }
    expect(rerolled).toBeGreaterThan(0);

    const onlyHomozygous = clone(profileWithW4W4Allowed);
    onlyHomozygous.alleleWeights.W_DominantWhite = { 'W4/W4': 1 };
    onlyHomozygous.allowedAlleles.W_DominantWhite = ['W4/W4'];
    expect(founder('Camarillo White Horse', onlyHomozygous, 3)).toEqual({
      status: 'refused',
      reason: 'noViableFounder',
      attempts: 100,
    });

    const realWithMixedWeights = planted('Camarillo White Horse', { W_DominantWhite: { 'W4/W4': 0.5, 'W4/w': 0.5 } });
    for (let seed = 0; seed < 20; seed++) {
      const result = founder('Camarillo White Horse', realWithMixedWeights, seed);
      expect(result.status).toBe('generated');
      expect(dosage(result.genome, 'KIT_W4')).toBe(1);
    }

    for (const unrelated of ['Thoroughbred', 'Arabian', 'Newfoundland pony', 'Sandalwood Pony']) {
      const forced = planted(unrelated, { W_DominantWhite: { 'W4/w': 1 } });
      const result = founder(unrelated, forced, 1);
      expect(result.status).toBe('generated');
      expect(dosage(result.genome, 'KIT_W4')).toBe(0);
      expect(result.provenanceAdjustments).toEqual([
        { variantId: 'KIT_W4', unitId: 'KIT_W4', reason: 'outsideDocumentedProvenance', rulingRef: 'q327' },
      ]);
    }
  });

  it('give a stallion one X: brindle sits on his single X copy', () => {
    const profile = planted('American Quarter Horse', { BR1_Brindle1: { 'br1/n': 1 } });
    const { genome } = founder('American Quarter Horse', profile, 8, 'Stallion');
    expect(copyIds(genome, 'ECAX')).toEqual([['MBTPS2_BR1']]);
  });

  it('validate the carrier label: a malformed label makes the genome invalid', () => {
    const rng = seededRng(4);
    let carrier = null;
    while (carrier === null) {
      const { genome } = generateFounderAppearanceGenome({
        breedName: 'Falabella',
        breedGeneticProfile: seedProfiles.Falabella,
        sex: 'Mare',
        rng,
      });
      carrier = copyIds(genome, 'ECA7').flat().includes('MFSD12_Mu') ? genome : null;
    }
    const call = carrier.chromosomes.ECA7.copies.flatMap(c => c.phasedVariants).find(v => v.variantId === 'MFSD12_Mu');
    call.provenanceLabel = { ...call.provenanceLabel, evidenceBasis: 'guessed' };
    const { valid, errors } = validateAppearanceGenome(carrier);
    expect(valid).toBe(false);
    expect(errors).toEqual([
      expect.objectContaining({ code: 'invalidField', path: expect.stringMatching(/provenanceLabel$/) }),
    ]);
  });

  it('keeps viable same-chromosome KIT combinations in founders without blanket re-rolls (Q-DESK-686)', () => {
    const threeViableKit = planted('American Paint Horse', {
      TO_Tobiano: { 'TO/to': 1 },
      SB1_Sabino1: { 'SB1/n': 1 },
      W_DominantWhite: { 'W20/w': 1 },
      Rn_Roan: { 'rn/rn': 1 },
    });
    for (let seed = 0; seed < 50; seed++) {
      const result = founder('American Paint Horse', threeViableKit, seed);
      expect(result.status).toBe('generated');
      expect(result.attempts).toBe(1);
      const copies = copyIds(result.genome, 'ECA3').map(ids => ids.filter(id => id.startsWith('KIT_')));
      expect(copies.map(c => c.length).sort()).toEqual([1, 2]);
      expect(validateAppearanceGenome(result.genome)).toEqual({ valid: true, errors: [] });
    }

    const withDocumentedAndUnreportedCis = planted('American Paint Horse', {
      TO_Tobiano: { 'TO/to': 1 },
      SB1_Sabino1: { 'SB1/n': 1 },
      W_DominantWhite: { 'W32/W35': 1 },
      Rn_Roan: { 'rn/rn': 1 },
    });
    for (let seed = 0; seed < 50; seed++) {
      const result = founder('American Paint Horse', withDocumentedAndUnreportedCis, seed);
      expect(result.status).toBe('generated');
      expect(result.attempts).toBe(1);
      const copies = copyIds(result.genome, 'ECA3').map(ids => ids.filter(id => id.startsWith('KIT_')).sort());
      expect(copies.sort()).toEqual([
        ['KIT_SB1', 'KIT_TO'],
        ['KIT_W32', 'KIT_W35'],
      ]);
    }
  });

  // One reproducible three-variant fallback carried end to end (Equoria-j7de4,
  // Q-DESK-686 Option A): three heterozygous KIT variants cannot sit on two
  // copies without one same-gene pair, so the sampler's fallback creates an
  // unreported pair. That pair is a modelled consequence, not a published
  // haplotype. It must survive persistence and travel together to foals, with
  // each variant's dosage and the calls' provenance unchanged.
  it('carries a three-variant KIT fallback through generation, persisted phase and transmission (Q-DESK-686)', () => {
    const kit = ids => ids.filter(id => id.startsWith('KIT_')).sort();
    const threeKit = planted('American Paint Horse', {
      TO_Tobiano: { 'TO/to': 1 },
      SB1_Sabino1: { 'SB1/n': 1 },
      W_DominantWhite: { 'W20/w': 1 },
      Rn_Roan: { 'rn/rn': 1 },
    });
    const noKit = planted('American Paint Horse', {
      TO_Tobiano: { 'to/to': 1 },
      SB1_Sabino1: { 'n/n': 1 },
      W_DominantWhite: { 'w/w': 1 },
      Rn_Roan: { 'rn/rn': 1 },
    });

    // Generation: the fallback, on the first attempt, at a pinned seed.
    const generated = founder('American Paint Horse', threeKit, 3, 'Stallion');
    expect(generated.status).toBe('generated');
    expect(generated.attempts).toBe(1);
    expect(copyIds(generated.genome, 'ECA3').map(kit)).toEqual([['KIT_TO'], ['KIT_SB1', 'KIT_W20']]);

    // Persisted phase: the stored record reads back current with the same copies.
    const built = buildGenomeNativeRecord(generated.genome);
    expect(built.status).toBe('built');
    expect(built.colorGenotype).toEqual(
      expect.objectContaining({ TO_Tobiano: 'TO/to', SB1_Sabino1: 'SB1/n', W_DominantWhite: 'W20/w' }),
    );
    const stored = JSON.parse(JSON.stringify(built.record));
    const read = readAppearanceGenomeRecord(stored, { colorGenotype: built.colorGenotype, sex: 'Stallion' });
    expect(read.state).toBe('current');
    const sireGenome = read.record.genome;
    expect(sireGenome.migrationProvenance).toBe('founderGenerated');
    expect(sireGenome.chromosomes.ECA3).toEqual(generated.genome.chromosomes.ECA3);
    const sireKitCalls = sireGenome.chromosomes.ECA3.copies.map(c =>
      c.phasedVariants.filter(v => kit([v.variantId]).length),
    );

    // Transmission: each foal gets exactly one sire copy's KIT set, whole.
    const damGenome = founder('American Paint Horse', noKit, 4, 'Mare').genome;
    expect(copyIds(damGenome, 'ECA3').flatMap(kit)).toEqual([]);
    const rng = seededRng(686);
    const seen = { pair: 0, single: 0 };
    for (let i = 0; i < 200; i++) {
      const foal = breedFoalAppearanceGenome({
        sireGenome,
        damGenome,
        foalSex: 'Filly',
        rng,
        mode: linkageModes.phasedMap,
      });
      expect(foal.status).toBe('bred');
      expect(foal.genome.migrationProvenance).toBe('inherited');
      expect(foal.rerolls).toEqual({});
      for (const id of ['KIT_TO', 'KIT_SB1', 'KIT_W20']) {
        expect(dosage(foal.genome, id)).toBeLessThanOrEqual(1);
      }
      // A foal with nothing on ECA3 from either parent has no ECA3 entry.
      const fromSire = foal.genome.chromosomes.ECA3?.copies.find(c => c.copyId === 'sire');
      const sireKit = (fromSire?.phasedVariants ?? []).filter(v => kit([v.variantId]).length);
      // Same call objects as the persisted sire copy: phase quality and any
      // provenance label pass through unchanged.
      expect([sireKitCalls[0], sireKitCalls[1]]).toContainEqual(sireKit);
      seen[sireKit.length === 2 ? 'pair' : 'single']++;
      const projected = buildGenomeNativeRecord(foal.genome);
      expect(projected.status).toBe('built');
      expect(projected.colorGenotype.SB1_Sabino1).toBe(sireKit.length === 2 ? 'SB1/n' : 'n/n');
      expect(projected.colorGenotype.W_DominantWhite).toBe(sireKit.length === 2 ? 'W20/w' : 'w/w');
      expect(projected.colorGenotype.TO_Tobiano).toBe(sireKit.length === 2 ? 'to/to' : 'TO/to');
    }
    expect(seen.pair).toBeGreaterThan(70);
    expect(seen.single).toBeGreaterThan(70);
  });
});
