/**
 * Asturcon founder colors (Equoria-ogbfd, Q-DESK-682 B and Q-DESK-783 A). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.10, E/e 0.40, E/E 0.50; A_Agouti a/a 0.80, A/a 0.12, A/A 0.032, A/At 0.016,
 * At/At 0.002, At/a 0.03; face none 0.62, star 0.28, strip 0.05, blaze 0.02, snip 0.03; per-leg marking chance 0.20. Founders
 * were Black 72, Bay 15.12, Seal Brown 2.88, Chestnut 10 percent.
 * New ruling: Dot's audit (the official December 2011 coat count, 1,678 Black, 580 Bay, 12 Chestnut, and the studbook program
 * that allows a forehead star as the only white) points to much less Chestnut, more Bay and less white. One step each, never to
 * a quoted number: Chestnut 10 -> 5 (e/e 0.10 -> 0.05, E/e 0.40 -> 0.45, E/E kept, so every carrier stays); Bay with Seal
 * Brown 18 -> 22.8 (a/a 0.80 -> 0.76, the A copies keep the 80 / 20 split of A and At: A/a 0.144, At/a 0.036, A/A 0.0384, A/At
 * 0.0192, At/At 0.0024); Black 72 -> 72.2. No family moves 5 points. White: strip 0.05 -> 0.04, blaze 0.02 -> 0.015, snip
 * 0.03 -> 0.025, given to none 0.62 -> 0.64, star kept; per-leg 0.20 -> 0.15. The derived bay-to-black mean follows the
 * rule, 557 -> 556.
 * Left alone on purpose: rabicano 0.03 (Dot says the studbook text is not proof of a genetic ban; no source for a figure, so
 * unverified), sooty, flaxen, pangare, every shade weight, the leg type mix, the Dun-locus primitive marks (nd1 and nd2 never name
 * a Dun), and the single-pair loci.
 *
 * Colors by name (the engine names them): Chestnut (Light, Red, Dark, Liver), Bay (Standard, Golden, Mahogany), Black (Nonfading,
 * Fading) and six Seal Brown shades. Every share is a hard-coded percent of the whole breed, never read from the seed:
 *   Black 72.2 (E/e or E/E 0.95 x a/a 0.76), Bay 19.152 (0.95 x 0.2016), Seal Brown 3.648 (0.95 x 0.0384), Chestnut 5.
 * Shades are read from one forced-loci stream per family (the family's loci fixed, the engine's own selectShade), and a
 * lockstep of real horses (real generator and namer against a twin of the same seed) proves every rolled shade names the horse
 * with that shade's names.
 *
 * Streams are hard-coded sizes, each the 4 sampling deviation need of its tightest check at its tolerance; the sizing test reads
 * those same constants and the tallied sizes and fails below a literal 4 deviations (cutting any stream fails it).
 *   stream                          horses     checks (tolerance in points)                              lowest sd multiple
 *   whole breed (real generator and namer)     357,000   Black 72.2, Bay 19.152, Seal Brown 3.648, Chestnut 5      4.00 (Black)
 *                                                          at 0.3 points; every name, flag and off-list pair
 *   genotype only (E and A pairs)              445,000   e/e 5, E/e 45, E/E 50, a/a 76, A/a 14.4, A/A 3.84,       4.00 (E/E)
 *                                                          A/At 1.92, At/At 0.24, At/a 3.6 at 0.3 points
 *   Bay forced loci, engine selectShade         63,000   Standard 7.6608, Golden 5.7456, Mahogany 5.7456 at 0.15   4.01
 *   Seal Brown forced loci                       2,700   each of seven shades 0.5211 at 0.1                        4.07
 *   Black forced loci                          927,000   Nonfading 36.1, Fading 36.1 at 0.15                       4.00
 *   Chestnut forced loci                         9,700   Light 1.5, Red 2.0, Dark and Liver 1.5 at 0.1             4.02
 *   lockstep, each forced family                20,000   real generator and namer against a twin shade roll        zero mismatches
 *   allowed genotype space                54 x 400 draws every name, pattern flag and off-list pair                 exhaustive
 * Absence is checked over the whole allowed genotype space (54 genotypes: E, A and Dun-locus pairs, enumerated through the
 * generator's own rules in __tests__/helpers/allowedGenotypeSpace.mjs), each named by the real namer over many shade draws, so a
 * rare genotype cannot hide. Every seal brown name the real namer can produce (33 besides the plain family) has its own never-rolls
 * check, and a lockstep enumerates the real namer.
 * Seeds are fixed and arbitrary (20261501-20261508), chosen before any run. Runtime: about 61 s for this file through the lock.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Asturcón.txt');

const familyTolerance = 0.3;
const shadeTolerance = 0.15;
// Seal Brown (3.648 points of the breed) and Chestnut (5) are small: a 0.05 change in one shade weight moves a shade by
// only 0.148 points (Seal Brown) or 0.143 (Red Chestnut), so their tolerance is tighter than the 0.15 default (a test proves
// each tolerance is below that shift).
const smallFamilyTolerance = 0.1;
const lockstepRolls = 20000;
const spaceDraws = 400;
const spaceGenotypes = 72;
const wholeSeed = 20261501;
const genotypeSeed = 20261502;
// Hard-coded stream sizes, each the 4 sampling deviation need of its tightest check at its tolerance (the sizing test
// reads these same constants and fails below a literal 4 deviations, so cutting one fails it).
const wholeRolls = 379000;
const genotypeRolls = 445000;
// Bay and Seal Brown raised from 63,000 and 2,700 (Equoria-j6cg4): Standard Bay is 49 in a hundred, a seal shade a sixth.
const forcedRolls = { Bay: 66000, 'Seal Brown': 3060, Black: 927000, Chestnut: 9700 };

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const knownNames = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);

// Family shares of the whole breed, hard-coded (header arithmetic).
const blackPercent = 72.2;
const bayPercent = 19.152;
// Wild Bay (an A+ pair) is 0.171 of the bay; the forced bay stream carries no A+ allele and rolls the rest.
const plainBayPercent = 18.981;
const sealPercent = 3.648;
const chestnutPercent = 5;
const familyChecks = [
  { label: 'Black', names: blackNames, percent: blackPercent },
  { label: 'Bay', names: bayNames, percent: bayPercent },
  { label: 'Seal Brown', names: sealBrownNames, percent: sealPercent },
  { label: 'Chestnut', names: chestnutNames, percent: chestnutPercent },
];
// Genotype shares on the genotype-only stream, hard-coded percents.
const genotypeChecks = [
  { locus: 'E_Extension', pair: 'e/e', percent: 5 },
  { locus: 'E_Extension', pair: 'E/e', percent: 45 },
  { locus: 'E_Extension', pair: 'E/E', percent: 50 },
  { locus: 'A_Agouti', pair: 'a/a', percent: 76 },
  { locus: 'A_Agouti', pair: 'A/a', percent: 14.26 },
  { locus: 'A_Agouti', pair: 'A/A', percent: 3.8 },
  { locus: 'A_Agouti', pair: 'A+/a', percent: 0.14 },
  { locus: 'A_Agouti', pair: 'A+/A', percent: 0.04 },
  { locus: 'A_Agouti', pair: 'A/At', percent: 1.92 },
  { locus: 'A_Agouti', pair: 'At/At', percent: 0.24 },
  { locus: 'A_Agouti', pair: 'At/a', percent: 3.6 },
];
// Each shade check: the names counted, its percent of the whole breed, the family and shadeBias key, the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 9.2996, family: 'Bay', key: 'standard', familyPercent: plainBayPercent },
  { names: ['Golden Bay'], percent: 1.7081, family: 'Bay', key: 'light', familyPercent: plainBayPercent },
  { names: ['Mahogany Bay'], percent: 3.0366, family: 'Bay', key: 'dark', familyPercent: plainBayPercent },
  { names: ['Blood Bay'], percent: 2.2774, family: 'Bay', key: 'blood', familyPercent: plainBayPercent },
  { names: ['Copper Bay'], percent: 1.7081, family: 'Bay', key: 'copper', familyPercent: plainBayPercent },
  { names: ['Honey Bay'], percent: 0.9489, family: 'Bay', key: 'honey', familyPercent: plainBayPercent },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: 0.608,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealPercent,
  })),
  { names: ['Nonfading Black'], percent: 36.1, family: 'Black', key: 'standard', familyPercent: blackPercent },
  { names: ['Fading Black'], percent: 36.1, family: 'Black', key: 'faded', familyPercent: blackPercent },
  { names: ['Standard Chestnut'], percent: 1.45, family: 'Chestnut', key: 'standard', familyPercent: chestnutPercent },
  { names: ['Red Chestnut'], percent: 1.6, family: 'Chestnut', key: 'medium', familyPercent: chestnutPercent },
  { names: ['Light Chestnut'], percent: 0.55, family: 'Chestnut', key: 'light', familyPercent: chestnutPercent },
  { names: ['Golden Chestnut'], percent: 0.35, family: 'Chestnut', key: 'golden', familyPercent: chestnutPercent },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 1.05,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutPercent,
  },
];
// One forced-loci stream per shade family: the loci that make every horse of the family (the rest come from the real
// generator), so the shade shares are read from the engine's own shade roll.
const forcedLoci = {
  Bay: { E_Extension: 'E/e', A_Agouti: 'A/A' },
  'Seal Brown': { E_Extension: 'E/e', A_Agouti: 'At/a' },
  Black: { E_Extension: 'E/e', A_Agouti: 'a/a' },
  Chestnut: { E_Extension: 'e/e' },
};
const forcedStreams = Object.keys(forcedLoci).map((family, index) => {
  const checks = shadeChecks.filter(check => check.family === family);
  return {
    family,
    seed: wholeSeed + 1 + index,
    rolls: forcedRolls[family],
    loci: forcedLoci[family],
    checks,
    expected: Object.fromEntries(checks.map(({ key, names }) => [key, names])),
  };
});

// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has
// no gene for any of them, so each never rolls; the namer lockstep test keeps the list complete.
const rollingSealModifierNames = [];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Brown Roan',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];

const patternFlags = [
  'isWhite',
  'isBrindle',
  'isRoan',
  'isAppaloosa',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
];

// Sampling deviation (points) of a share of percent over n rolls.
const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const withinPercent = ({ percent, familyPercent }) => (percent / familyPercent) * 100;
const allowedFor = family => (['Seal Brown', 'Chestnut'].includes(family) ? smallFamilyTolerance : shadeTolerance);
const withinTolerance = ({ family, familyPercent }) => (allowedFor(family) / familyPercent) * 100;

// The whole-breed stream through the real generator and namer: every phenotype colour name, pattern flags, off-list pairs
// and every genotype signature rolled.
function tally(profile, seed, space) {
  const counts = new Map();
  const flagged = new Set();
  const seen = new Set();
  let offList = 0;
  const rng = seededRng(seed);
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (patternFlags.some(flag => phenotype[flag]) || phenotype.isGrey) {
      flagged.add(phenotype.colorName);
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flagged, offList, seen, rolls: wholeRolls };
}

// Genotype-only stream (no color engine, so it is cheap): the pair shares at E_Extension and A_Agouti.
function rollGenotypes(profile, seed) {
  const rng = seededRng(seed);
  const tallies = new Map();
  for (let i = 0; i < genotypeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    for (const locus of ['E_Extension', 'A_Agouti']) {
      const key = `${locus} ${genotype[locus]}`;
      tallies.set(key, (tallies.get(key) ?? 0) + 1);
    }
  }
  return { tallies, rolls: genotypeRolls };
}

// Every genotype the generator can mint (enumerated once), named by the real namer over many shade draws: the complete
// name set, pattern flags and off-list pairs of the allowed genotype space, however rare a genotype rolls.
function nameAllowedSpace(profile, space) {
  const rng = seededRng(wholeSeed + 500);
  const names = new Set();
  const flagged = new Set();
  let offList = 0;
  for (const genotype of space.genotypes) {
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (let i = 0; i < spaceDraws; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (patternFlags.some(flag => phenotype[flag]) || phenotype.isGrey) {
        flagged.add(phenotype.colorName);
      }
      names.add(phenotype.colorName);
    }
  }
  return { names, flagged, offList };
}

// The family's shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family (real
// generator, real namer) against a twin of the same seed: every rolled shade names the horse with that shade's names.
function rollForced(profile, stream) {
  const rollRng = seededRng(stream.seed);
  const tallies = new Map();
  for (let i = 0; i < stream.rolls; i++) {
    const shade = selectShade(stream.family, profile.shadeBias, 0, rollRng);
    tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
  }
  const namerRng = seededRng(stream.seed);
  const twinRng = seededRng(stream.seed);
  const genotypeRng = seededRng(stream.seed + 1000);
  const namesByShade = new Map();
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...stream.loci };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    const shade = selectShade(stream.family, profile.shadeBias, 0, twinRng);
    if (!stream.expected[shade]?.includes(phenotype.colorName)) {
      mismatches++;
    }
    if (!namesByShade.has(shade)) {
      namesByShade.set(shade, new Set());
    }
    namesByShade.get(shade).add(phenotype.colorName);
  }
  return { rolls: stream.rolls, tallies, namesByShade, mismatches };
}

describe('Asturcon coat colors (Equoria-ogbfd)', () => {
  let profile;
  let breedName;
  let space;
  let named; // the allowed genotype space, named once through the real namer
  let whole; // the whole-breed stream
  let genotypes; // the genotype-only stream
  const forced = new Map(); // one forced-loci shade stream per color family

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Asturcón.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = tally(profile, wholeSeed, space);
    genotypes = rollGenotypes(profile, genotypeSeed);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 300000);

  const share = (names, stream = whole) =>
    (names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / stream.rolls) * 100;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (actual, percent, allowed) =>
    expect([percent, Math.abs(actual - percent) < allowed]).toEqual([percent, true]);

  it('reads its own seed file: the parsed breed name is exactly Asturcón', () => {
    expect(breedName).toBe('Asturcón');
  });

  it.each(familyChecks.map(check => [check.label, check]))(
    'rolls %s at its hard-coded share of the whole breed (within 0.3 points)',
    (label, { names, percent }) => {
      near(share(names), percent, familyTolerance);
    },
  );

  it.each(genotypeChecks.map(check => [`${check.locus} ${check.pair}`, check]))(
    'rolls the genotype %s at its hard-coded share (within 0.3 points)',
    (label, { locus, pair, percent }) => {
      near(((genotypes.tallies.get(`${locus} ${pair}`) ?? 0) / genotypes.rolls) * 100, percent, familyTolerance);
    },
  );

  it('rolls only the listed pairs at E_Extension and A_Agouti', () => {
    const pairsOf = locus =>
      [...genotypes.tallies.keys()]
        .filter(key => key.startsWith(`${locus} `))
        .map(key => key.slice(locus.length + 1))
        .sort();
    expect(pairsOf('E_Extension')).toEqual(['E/E', 'E/e', 'e/e']);
    expect(pairsOf('A_Agouti')).toEqual(['A+/A', 'A+/a', 'A/A', 'A/At', 'A/a', 'At/At', 'At/a', 'a/a']);
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, checks } of forcedStreams) {
      const result = forced.get(family);
      const keys = checks.map(check => check.key).sort();
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(keys);
      expect([...result.namesByShade.keys()].sort()).toEqual(keys);
      for (const { key, names } of checks) {
        // The Dark and Liver Chestnut pair is one shade; every other shade names one coat.
        expect([family, key, [...result.namesByShade.get(key)].sort()]).toEqual([family, key, [...names].sort()]);
      }
    }
  });

  it.each(['Bay', 'Seal Brown', 'Black', 'Chestnut'])('rolls each %s shade at its share of the whole breed', family => {
    for (const { family: shadeFamily, key, names, percent, familyPercent } of shadeChecks.filter(
      c => c.family === family,
    )) {
      const result = forced.get(shadeFamily);
      near(((result.tallies.get(key) ?? 0) / result.rolls) * familyPercent, percent, allowedFor(shadeFamily));
      expect(names.length).toBeGreaterThan(0);
    }
  });

  it('rolls only the named coats, never grey, dun, white, roan or pinto, and no genotype outside the list', () => {
    expect([...whole.counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, whole.counts.has(name)]).toEqual([name, true]);
    }
    expect([...whole.flagged]).toEqual([]);
    expect(whole.offList).toBe(0);
    expect([...named.names].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...named.flagged]).toEqual([]);
    expect(named.offList).toBe(0);
    for (const result of forced.values()) {
      for (const names of result.namesByShade.values()) {
        expect([...names].filter(name => !knownNames.has(name))).toEqual([]);
      }
    }
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...whole.seen].filter(signature => !signatures.has(signature))).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, whole.counts.has(name), named.names.has(name)]).toEqual([name, false, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const producible = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        producible.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
    expect([...producible].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !producible.has(name)).sort()).toEqual([]);
  });

  it('keeps every shade tolerance at 0.15 or less and every family and genotype tolerance at 0.3 or less', () => {
    expect(shadeTolerance).toBeLessThanOrEqual(0.15);
    expect(smallFamilyTolerance).toBeLessThanOrEqual(0.15);
    expect(familyTolerance).toBeLessThanOrEqual(0.3);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, allowedFor(family) < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(wholeRolls);
    expect(genotypes.rolls).toBe(genotypeRolls);
    const multiples = [
      ...familyChecks.map(({ label, percent }) => [label, familyTolerance / sampleDeviation(percent, whole.rolls)]),
      ...genotypeChecks.map(({ locus, pair, percent }) => [
        `${locus} ${pair}`,
        familyTolerance / sampleDeviation(percent, genotypes.rolls),
      ]),
      ...forcedStreams.flatMap(({ family, checks }) =>
        checks.map(check => [
          `${family} ${check.key}`,
          withinTolerance(check) / sampleDeviation(withinPercent(check), forced.get(family).rolls),
        ]),
      ),
    ];
    expect(multiples.length).toBe(familyChecks.length + genotypeChecks.length + shadeChecks.length);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it('keeps the seed file honest: Extension and Agouti pairs, the three Dun-locus pairs, every other locus one pair', () => {
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.45, 'E/E': 0.5 });
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual([
      'A+/A',
      'A+/A+',
      'A+/At',
      'A+/a',
      'A/A',
      'A/At',
      'A/a',
      'At/At',
      'At/a',
      'a/a',
    ]);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.76,
      'A/a': 0.1426,
      'A/A': 0.038,
      'A/At': 0.0192,
      'At/At': 0.0024,
      'At/a': 0.036,
      'A+/A': 0.0004,
      'A+/a': 0.0014,
    });
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const weights of Object.values(profile.alleleWeights)) {
      expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual([...sealBrownKeys].sort());
    expect(Object.values(profile.shadeBias['Seal Brown']).every(weight => weight === 0.167)).toBe(true);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.05, pangare: 0.05, rabicano: 0.03 });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('moves no family more than 5 points of the starting horses in this step (Q-DESK-682 B)', () => {
    // Before this step (master 68384c783): Black 72, Bay 15.12, Seal Brown 2.88, Chestnut 10.
    const before = { black: 72, bay: 15.12, seal: 2.88, chestnut: 10 };
    const after = { black: blackPercent, bay: bayPercent, seal: sealPercent, chestnut: chestnutPercent };
    for (const key of Object.keys(before)) {
      expect([key, Math.abs(after[key] - before[key]) <= 5]).toEqual([key, true]);
    }
    expect(after.bay + after.seal - (before.bay + before.seal)).toBeLessThanOrEqual(5);
    expect(before.chestnut - after.chestnut).toBeLessThanOrEqual(5);
    expect(after.black + after.bay + after.seal + after.chestnut).toBeCloseTo(100, 6);
  });
});
// throwaway: run by name for Equoria-lvdh1
