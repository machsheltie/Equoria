/**
 * Eriskay Pony coat colors (Equoria-9crtv). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Grey 94%      every gray coat together (no white-gene or cream coats are seeded)
 *   Black 4%      Nonfading 3.08, Fading 0.92
 *   Bay 2%        Standard 0.98, Golden 0.18, Blood 0.24, Copper 0.18, Mahogany 0.32, Honey 0.10, Wild 0
 * Solved in order: gray (G/g 0.92 + G/G 0.02), then the E and A loci on the remaining 6 percent
 * (E/E only, a/a 0.6667 of them is black, A/- 0.3333 is bay). No chestnut, dun, cream, roan or pinto
 * among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the
 * breed, so two gray parents can foal a G/G (an ordinary gray); this test covers starting horses only.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): the bay breed carries seal brown. 20% of the
 * A copies are At, so about 15.2% of the bay share (At/At and At/a) rolls as seal brown, counted
 * inside bay (0.30 of the whole breed); the other bay coats keep the rest.
 *
 * Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Targets are hard-coded percents (never read from the seed). Every statistical check is at least 4 sampling
 * deviations wide (tolerance / sqrt(p(1-p)/n)), and no tolerance was widened to get there: the streams were sized
 * instead. A meta-test reads the same constants the asserts use and fails if any check is under 4. The seed's shade
 * tolerances are also each smaller than the shift a 0.05 change in that shade's own weight would cause.
 *
 * Coverage table (tolerances in points of the whole breed, or of the family for shades):
 *   check                              target            stream (rolls)                    tolerance  sd multiple
 *   Grey family (any G, genotype)      94%               whole breed, seed 20261231 (1,000,000)  0.0997  4.20
 *   Black family (a/a, no G)           4%                same stream                         0.0823     4.20
 *   Bay family (A/-, no G, seal in)    2%                same stream                         0.0588     4.20
 *   Seal brown (At/At, At/a, no G)     0.3042%           same stream                         0.0231     4.20
 *   Grey names (engine)                94%               same stream, phenotype seed 20261217  0.2        8.42
 *   Black names                        4%                same stream                         0.15       7.65
 *   Bay + seal brown names             2%                same stream                         0.1        7.14
 *   Seal brown names                   0.3042%           same stream                         0.08       14.53
 *   Standard Bay ... Honey Bay (6)     49/9/12/9/16/5%   forced Bay, seed 20261221 (20,000)  1.5        4.24 to 9.73
 *   Nonfading, Fading Black            77/23%            forced Black, seed 20261222 (30,000) 1.0       4.12
 * The old 100k whole-breed and 500k shade streams were 2.26 to 3.77 sd for those names and shades; the single
 * 1,000,000 stream replaces both (phenotype rolls are cheap, the genotype draw is the cost). Forced streams fix
 * G g/g and E E/E, and A (A/A for Bay, a/a for Black); each has a hard-coded roll count of at least 4 sd for its
 * largest share (20,000 Bay, 30,000 Black). A third forced stream (20,000, seed 20261223, At/a and At/At) feeds only
 * the never-rolls checks.
 *
 * Seal brown names: all 33 modifier names the real namer can produce besides plain Seal Brown are listed, one
 * never-rolls check each (the breed has no Dun, Roan, Cream, Silver, Champagne, Pearl, Snowdrop, Sunshine or Mushroom
 * gene); the six rolling shades are the Seal Brown shadeBias names. Lockstep: a test enumerates the real namer's
 * output over the loci and fails both ways if a name is added to or dropped from the list.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Eriskay Pony.txt');
// One whole-breed stream of real genotypes, each also named by the real color engine (phenotype rolls come from a
// stream of their own). Family counts, the whole-breed name shares and the name-set checks all read it.
const rolls = 1000000;
const familyRolls = rolls;
const familySigmas = 4.2;
const familySeed = 20261231;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const familyTolerance = percent => familySigmas * sampleDeviation(percent, familyRolls);
// Whole-breed family shares in percent, hard-coded (Equoria-48t69 re-check; no number moved). Counted from real
// genotypes only: Grey = any G; Black = a/a without G; Bay = A/- without G, with seal brown (At/At, At/a) inside it.
const familyTargets = [
  { label: 'Grey', percent: 94 },
  { label: 'Black', percent: 4 },
  { label: 'Bay (seal brown included)', percent: 2 },
  { label: 'Seal brown (At/At and At/a, non-Grey)', percent: 0.3042 },
];
// Every seal brown name besides the plain family the real namer can produce: this breed has no Dun, Roan, Cream,
// Silver, Champagne, Pearl, Snowdrop, Sunshine or Mushroom gene, so none of them can ever roll.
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
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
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

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// (At/At 0.004 + At/a 0.0467) / A/- 0.3333 of the bay horses are seal brown.
const sealShare = 0.0507 / 0.3333;

// Hard-coded targets from bead Equoria-9crtv ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 2, Black 4).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 0.9713,
  'Golden Bay': 0.1784,
  'Blood Bay': 0.2379,
  'Copper Bay': 0.1784,
  'Mahogany Bay': 0.3172,
  'Honey Bay': 0.0991,
  'Nonfading Black': 3.08,
  'Fading Black': 0.92,
};
const beadFamilyTotal = { Bay: 2, Black: 4 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Shade checks on the non-gray stream, as shares of the bay coats that are not seal brown (Bay)
// or of the black horses (Black). The expected share is the shadeBias weight over the family total.
// They run on forced-loci streams (the loci fix the family, the engine names the shade) with hard-coded roll counts,
// each at least 4 sampling deviations for its largest share. Tolerances are fractions of the family.
const bayShadeTolerance = 0.015;
const blackShadeTolerance = 0.01;
const bayShadeRolls = 20000;
const blackShadeRolls = 30000;
const sealForcedRolls = 20000;
const bayShadeChecks = [
  { names: ['Standard Bay'], key: 'standard' },
  { names: ['Golden Bay'], key: 'light' },
  { names: ['Blood Bay'], key: 'blood' },
  { names: ['Copper Bay'], key: 'copper' },
  { names: ['Mahogany Bay'], key: 'dark' },
  { names: ['Honey Bay'], key: 'honey' },
].map(check => ({ ...check, family: 'Bay', tolerance: bayShadeTolerance, streamRolls: bayShadeRolls }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], key: 'standard', family: 'Black' },
  { names: ['Fading Black'], key: 'faded', family: 'Black' },
].map(check => ({ ...check, tolerance: blackShadeTolerance, streamRolls: blackShadeRolls }));
// Forced loci: no Grey, E/E (the breed has no chestnut); the A locus picks the family. A shade roll does not depend
// on the other loci, so the forced stream rolls the same shades the whole-breed stream does within its family.
const forcedStreams = [
  { family: 'Bay', seed: 20261221, count: bayShadeRolls, agouti: () => 'A/A' },
  { family: 'Black', seed: 20261222, count: blackShadeRolls, agouti: () => 'a/a' },
  { family: 'Seal Brown', seed: 20261223, count: sealForcedRolls, agouti: i => (i % 2 ? 'At/At' : 'At/a') },
];
// Whole-breed name shares (percent, tolerance in points) on the one stream; tolerance caps are 0.3 points.
const nameShareChecks = [
  { label: 'Grey names', percent: 94, tolerance: 0.2 },
  { label: 'Black names', percent: 4, tolerance: 0.15, names: blackNames },
  { label: 'Bay and seal brown names', percent: 2, tolerance: 0.1, names: [...bayNames, ...sealBrownNames] },
  { label: 'Seal brown names', percent: 2 * sealShare, tolerance: 0.08, names: sealBrownNames },
];

describe('Eriskay Pony coat colors (Equoria-9crtv)', () => {
  let profile;
  const counts = new Map();
  const shadeCounts = new Map();
  const forcedCounts = new Map();
  const flags = new Set();
  const familyCounts = { grey: 0, black: 0, bay: 0, seal: 0 };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Eriskay Pony.txt'));
    // One stream: the real generator draws each genotype (its own seeded stream), the real engine names it
    // (a second seeded stream), and the family counts come from the same genotype.
    const genotypeRng = seededRng(familySeed);
    const phenotypeRng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      if (genotype.G_Gray.includes('G')) {
        familyCounts.grey++;
      } else if (genotype.A_Agouti === 'a/a') {
        familyCounts.black++;
      } else {
        familyCounts.bay++;
        if (['At/At', 'At/a'].includes(genotype.A_Agouti)) {
          familyCounts.seal++;
        }
      }
    }
    // Bay, black and seal brown shades: forced-loci streams of their own (genotypes, then phenotypes).
    for (const { family, seed, count, agouti } of forcedStreams) {
      const forcedGenotypeRng = seededRng(seed);
      const forcedPhenotypeRng = seededRng(seed + 1000);
      const tallies = new Map();
      for (let i = 0; i < count; i++) {
        const genotype = {
          ...generateGenotype(profile, forcedGenotypeRng),
          G_Gray: 'g/g',
          E_Extension: 'E/E',
          A_Agouti: agouti(i),
        };
        const name = calculateBreedPhenotype(genotype, profile, forcedPhenotypeRng).colorName;
        tallies.set(name, (tallies.get(name) ?? 0) + 1);
        shadeCounts.set(name, (shadeCounts.get(name) ?? 0) + 1);
      }
      forcedCounts.set(family, tallies);
    }
  }, 170000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const shadeTotal = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0);
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  const namesOf = check => check.names ?? grayNames();

  it('rolls only gray, black, bay and seal brown coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect([...counts.keys()].filter(name => name.includes('Chestnut'))).toEqual([]);
    expect(grayNames().length).toBeGreaterThan(0);
  });

  it('rolls gray 94, black 4 and bay 2 (seal brown inside it) of the whole breed', () => {
    for (const check of nameShareChecks.filter(({ label }) => !label.startsWith('Seal'))) {
      near(namesOf(check), check.percent, check.tolerance);
    }
  });

  it('rolls seal brown as about 15.2 percent of the bay share, 0.30 of the whole breed', () => {
    for (const check of nameShareChecks.filter(({ label }) => label.startsWith('Seal'))) {
      near(namesOf(check), check.percent, check.tolerance);
    }
  });

  it('never rolls a dominant white or cream-diluted white coat (grays only; a new horse rolls its gray shade)', () => {
    // The engine picks the gray's name from a nine-slot genotype list that includes "White Grey";
    // the seed cannot steer it, so only the seed-controlled white coats are ruled out here.
    expect([...counts.keys()].filter(name => /cremello|perlino|dominant white|^white$/i.test(name))).toEqual([]);
    expect(flags.has('isWhite')).toBe(false);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    // The forced streams carry no A+ allele, so they never roll it.
    expect(shadeCounts.has('Wild Bay')).toBe(false);
    expect(forcedCounts.get('Bay').has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each bay shade at its weight over the family total (non-seal bay coats)', () => {
    const family = shadeTotal(bayNames);
    expect(family).toBe(bayShadeRolls);
    expect([...forcedCounts.get('Bay').keys()].sort()).toEqual(bayNames.filter(name => name !== 'Wild Bay').sort());
    for (const { names, family: familyName, tolerance } of bayShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls Nonfading and Fading Black at 77 and 23 percent of the black horses', () => {
    const family = shadeTotal(blackNames);
    expect(family).toBe(blackShadeRolls);
    expect(forcedCounts.get('Black').size).toBe(blackNames.length);
    for (const { names, family: familyName, tolerance } of blackShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs(changed / (total - weights[key] + changed) - base);
      });
    };
    for (const { names, tolerance, family, key } of [...bayShadeChecks, ...blackShadeChecks]) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key))]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });

  const familyCount = label =>
    ({
      Grey: familyCounts.grey,
      Black: familyCounts.black,
      'Bay (seal brown included)': familyCounts.bay,
      'Seal brown (At/At and At/a, non-Grey)': familyCounts.seal,
    })[label];

  it('rolls each coat family within 4.2 sampling deviations of its hard-coded share (1M real genotypes)', () => {
    for (const { label, percent } of familyTargets) {
      const observed = (familyCount(label) / familyRolls) * 100;
      expect([label, Math.abs(observed - percent) < familyTolerance(percent)]).toEqual([label, true]);
    }
  });

  it('sizes every statistical check at 4 sampling deviations or more, from the same constants the checks use', () => {
    const multiples = [
      ...familyTargets.map(({ label, percent }) => [
        label,
        familyTolerance(percent) / sampleDeviation(percent, familyRolls),
      ]),
      ...nameShareChecks.map(({ label, percent, tolerance }) => [label, tolerance / sampleDeviation(percent, rolls)]),
      ...[...bayShadeChecks, ...blackShadeChecks].map(({ names, family, tolerance, streamRolls }) => {
        const expected = beadShare(names, family) * 100;
        return [names.join(), (tolerance * 100) / sampleDeviation(expected, streamRolls)];
      }),
    ];
    expect(multiples.length).toBe(familyTargets.length + nameShareChecks.length + 8);
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, counts.has(name) || shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    const named = new Set();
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
                        named.add(dilutedColorName(genotype, roanShows));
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
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect(absentSealModifierNames.length).toBe(33);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
