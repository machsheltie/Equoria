/**
 * Indonesian Racing Horse founder colors (Equoria-7uwnz, Equoria-3mnth, Q-DESK-682 B, Q-DESK-760). Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed on master, Equoria-7uwnz): G_Gray g/g 0.84, G/g 0.14, G/G 0.02, so Gray was 16% of starting horses and the
 * other 84% the base mix (Bay family 44.85, Chestnut 27, Seal Brown 5.15, Black 6, each as a share of the whole breed).
 * New ruling: Dot's audit (2026-12-12) found the one real count of this breed itself (pure-breed evidence, Q-DESK-760): the 187
 * runners of the 2019 Jateng Derby, 63 napas, 58 jragem, 38 merah, 12 hitam, 8 dawuk (a grey look, 4.3%) and 8 bopong (a light
 * look, not a Cream or Dun call). Our 16% Gray is far above the recorded 4.3%, so Q-DESK-682 B moves Gray one fixed 5-point step
 * down, to 11% (g/g 0.89, G/g 0.0963, G/G 0.0137, the old 7:1 heterozygote : homozygote proportion), never to the 4.3%. An event
 * cohort is not national founder odds, so nothing else moves: the base mix (e/e 0.3214, a/a 0.1053), the Agouti weights, every
 * shade map, the modifiers, the markings and the derived mean are exactly as before. Every family loses share only because
 * Gray hides less (the non-Gray 89% is the same 27 : 51 : 6 mix as before); no family moves more than 5 points.
 *
 * Colors by name (enumerated over all 36 E x A x G genotypes through the real namer; Gray hides everything under it and its
 * six names come from the genotype hash): Chestnut 28.6046% (shades Standard 0.29, Red 0.32, Light 0.11, Golden 0.07, Dark and
 * Liver together 0.21), Bay 47.5251% (Standard 0.49, Golden 0.09, Blood 0.12, Copper 0.09, Mahogany 0.16, Honey 0.05), six
 * Seal Brown shades 6.5106% together (equal), Black 6.3596% (Nonfading 0.77, Fading 0.23), and Gray 11.0000%. No Dun, Cream,
 * Silver, Roan, Champagne, pattern or white coat can roll: those loci hold one allele pair. Dark Chestnut and Liver Chestnut
 * share one shade key, so they are checked together. Every share below is a hard-coded percent (of the whole breed, or of
 * the family on a forced stream); never read from the seed. Every shade check is capped at 0.15 points, every family check at
 * 0.3, each at 4.2 sampling deviations of its own share. Standard Bay (23.2873%) would be only 3.5 deviations at the 0.15
 * cap on 1.0M rolls, so the Bay shades are also checked within the family on a 2.0M forced stream of the engine's own shade
 * roll (Standard Bay's 49% is 4.2 deviations), and a lockstep of 30,000 real horses (loci forced to E/E, A/A, g/g, named by
 * the real namer) proves that stream is the namer's own.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points;
 * "worst other" is the largest deviation in sampling deviations over two other seeds, offsets 11 and 22 added to every
 * seed, against 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                        tolerance        sd multiple  worst other
 *   Bay                 47.5251%       whole-breed family (1.0M)              0.2097           4.20         0.91 (all families)
 *                                      whole-breed shades, 5 names (1.0M)     0.0640-0.1113    4.20         1.91 (all shades)
 *                                      forced, 6 shades within family (2.0M)  0.0647-0.1485    4.20         2.28 (all seeds)
 *   Chestnut            28.6046%       whole-breed family (1.0M)              0.1898           4.20         1.78 (all families)
 *                                      whole-breed shades, 5 names (1.0M)     0.0588-0.1211    4.20         2.18 (all shades)
 *   Seal Brown           6.5106%       whole-breed shade, 7 names (1.0M)      0.0403           4.20         3.07 (all shades)
 *                                      whole-breed family (1.0M)              0.1036           4.20         1.08 (all families)
 *   Black                6.3596%       whole-breed shades, 2 names (1.0M)     0.0504-0.0906    4.20         1.58 (all shades)
 *                                      whole-breed family (1.0M)              0.1025           4.20         1.55 (all families)
 *   (no shadeBias entry) Gray 11.0000%: six names 0.0221-0.0784 on the whole-breed stream (worst other 1.65), whole-breed family check 0.1314 (1.33).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 32.14%, E/e 32.86%, E/E 35%, a/a 10.53%,
 *   Gray carriers 11%.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own never-rolls check: the breed holds no Dun, Roan, Cream, Pearl, Champagne, Silver, Snowdrop, Sunshine or Mushroom
 * gene.
 * Seeds: whole-breed 20261401, forced 20261402 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: this breed's national colors are not published as shares and the Derby count is one event; one step is
 * the most the evidence supports (Q-DESK-682 B), so Gray is still above the recorded 4.3% and later steps await Stacey.
 * The same cohort suggests more face white than the seed; Q-DESK-783 A covers only a lowering, so that is left for Stacey.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Indonesian Racing Horse.txt');
const tolerance = 0.003;
// Raised from 1,000,000 (Equoria-j6cg4): Standard Bay is now nearly a quarter of the breed.
const wholeRolls = 1300000;
const forcedRolls = 2000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const wholeSeed = 20261401;
const bayNameOfShade = {
  standard: 'Standard Bay',
  light: 'Golden Bay',
  blood: 'Blood Bay',
  copper: 'Copper Bay',
  dark: 'Mahogany Bay',
  honey: 'Honey Bay',
};
const bayStream = {
  family: 'Bay',
  seed: 20261402,
  loci: { E_Extension: 'E/E', A_Agouti: 'A/A', G_Gray: 'g/g' },
  shares: { standard: 49, light: 9, blood: 12, copper: 9, dark: 16, honey: 5 },
};
// Percent of the whole breed, hard-coded (see the header for the arithmetic). Standard Bay is on the forced stream.
const shadeTargets = [
  { names: ['Standard Chestnut'], percent: 8.2953 },
  { names: ['Red Chestnut'], percent: 9.1535 },
  { names: ['Light Chestnut'], percent: 3.1465 },
  { names: ['Golden Chestnut'], percent: 2.0023 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.007 },
  { names: ['Golden Bay'], percent: 4.2425 },
  { names: ['Blood Bay'], percent: 5.6566 },
  { names: ['Copper Bay'], percent: 4.2425 },
  { names: ['Mahogany Bay'], percent: 7.5422 },
  { names: ['Honey Bay'], percent: 2.3569 },
  { names: ['Standard Bay'], percent: 23.0979 },
  { names: ['Wild Bay'], percent: 0.3865 },
  ...sealNames.map(name => ({ names: [name], percent: 1.0851 })),
  { names: ['Nonfading Black'], percent: 4.8969 },
  { names: ['Fading Black'], percent: 1.4627 },
  { names: ['White Grey'], percent: 1.2222 },
  { names: ['Rose Grey'], percent: 3.6667 },
  { names: ['Dapple Grey'], percent: 2.4445 },
  { names: ['Steel Grey'], percent: 1.2222 },
  { names: ['Fleabitten Grey'], percent: 1.2222 },
  { names: ['Light Dapple Grey'], percent: 1.2222 },
];
const familyShareTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 28.6046 },
  { label: 'Bay', names: bayNames, percent: 47.5251 },
  { label: 'Seal Brown', names: sealNames, percent: 6.5106 },
  { label: 'Black', names: blackNames, percent: 6.3596 },
  { label: 'Grey (all names)', names: greyNames, percent: 11 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 32.14 },
  { label: 'Chestnut carrier E/e', percent: 32.86 },
  { label: 'No Chestnut gene E/E', percent: 35 },
  { label: 'Agouti a/a', percent: 10.53 },
  { label: 'Grey carriers', percent: 11 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no
// gene for any of them. The lockstep test below enumerates the namer, so a name added to or dropped from it fails here
// until this list is updated.
const sealModifierNames = [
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
const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'isRoan',
];
const knownNames = new Set([...shadeTargets.flatMap(target => target.names), 'Standard Bay']);

describe('Indonesian Racing Horse coat colors (Equoria-7uwnz, Equoria-3mnth)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const flags = new Set();
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, grey: 0 };
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(
      readFileSync(breedFile, 'utf8'),
      'Indonesian Racing Horse.txt',
    ));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.A_Agouti === 'a/a') {
        genotypeCounts['a/a']++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
    const { family, seed, loci } = bayStream;
    const rollRng = seededRng(seed);
    const tallies = new Map();
    for (let i = 0; i < forcedRolls; i++) {
      const shade = selectShade(family, profile.shadeBias, 0, rollRng);
      tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
    }
    // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the
    // direct roll. Equal shades prove the direct stream is the namer's own stream.
    const namerRng = seededRng(seed);
    const twinRng = seededRng(seed);
    const genotypeRng = seededRng(seed + 1000);
    const colorNames = new Set();
    let mismatches = 0;
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade(family, profile.shadeBias, 0, twinRng);
      colorNames.add(phenotype.colorName);
      // The namer turns the rolled shade into the owner's name and leaves the shade as 'standard'.
      if (phenotype.shade !== 'standard' || phenotype.colorName !== bayNameOfShade[shade]) {
        mismatches++;
      }
    }
    forced = { colorNames: [...colorNames].sort(), tallies, mismatches };
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Indonesian Racing Horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Indonesian Racing Horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step off Gray (16 to 11) and keeps the Gray weights summing to 1', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.89, 'G/g': 0.0963, 'G/G': 0.0137 });
    const sum = Object.values(profile.alleleWeights.G_Gray).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // Old: g/g 0.84, G/g 0.14, G/G 0.02, so Gray carriers 16%; the step is exactly 5 points and not to the recorded 4.3%.
    expect(0.16 - (0.0963 + 0.0137)).toBeCloseTo(0.05, 12);
    expect(0.0963 + 0.0137).toBeGreaterThan(0.043);
  });

  it('keeps every other weight, shade map, modifier and the derived mean exactly as the seed stated before', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.35, 'E/e': 0.3286, 'e/e': 0.3214 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1053,
      'A/a': 0.3564,
      'A/A': 0.2818,
      'A/At': 0.1423,
      'At/At': 0.0178,
      'At/a': 0.09,
      'A+/A': 0.0028,
      'A+/a': 0.0036,
    });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 534, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.5, star: 0.22, strip: 0.13, blaze: 0.08, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
  });

  it('keeps the seed file to supported genes: chestnut and gray beyond base color, no Dun, Cream, Roan or pattern', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect([...profile.allowedAlleles.E_Extension].sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect([...profile.allowedAlleles.G_Gray].sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Agouti a/a': genotypeCounts['a/a'],
      'Grey carriers': genotypeCounts.grey,
    })[label] / wholeRolls;

  it('rolls the Extension, Agouti and Grey genotypes at the hard-coded shares (Grey carriers 11%)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every shade and Grey name within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('names every Bay horse of the real generator and namer as the direct shade roll does, and rolls its six shades within 0.15 points on a forced stream', () => {
    // The forced loci carry no A+ allele, so this stream rolls the six plain shades and never Wild Bay.
    expect(forced.colorNames).toEqual(bayNames.filter(name => name !== 'Wild Bay').sort());
    expect(forced.mismatches).toBe(0);
    expect([...forced.tallies.keys()].sort()).toEqual(Object.keys(bayStream.shares).sort());
    for (const [key, percent] of Object.entries(bayStream.shares)) {
      const share = ((forced.tallies.get(key) ?? 0) / forcedRolls) * 100;
      const limit = shareTolerance(percent, forcedRolls, shadeCap);
      expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        (tolerance * 100) / sampleDeviation(percent, wholeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...Object.entries(bayStream.shares).map(([key, percent]) => [
        `Bay ${key}`,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(sealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const choices = {
      A_Agouti: ['At/a', 'At/At'],
      Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
      Prl_Pearl: ['n/n', 'n/prl', 'prl/prl'],
      Sdp_Snowdrop: ['n/n', 'n/sdp', 'sdp/sdp'],
      Sun_Sunshine: ['n/n', 'n/sun', 'sun/sun'],
      D_Dun: ['nd2/nd2', 'D/nd2'],
      Z_Silver: ['n/n', 'Z/n'],
      Ch_Champagne: ['n/n', 'Ch/n'],
      MFSD12_Mushroom: ['N/N', 'M/N', 'M/M'],
    };
    const named = new Set();
    let genotypes = [{ E_Extension: 'E/e' }];
    for (const [locus, values] of Object.entries(choices)) {
      genotypes = genotypes.flatMap(genotype => values.map(value => ({ ...genotype, [locus]: value })));
    }
    for (const genotype of genotypes) {
      expect(getBaseColor(genotype)).toBe('sealBrown');
      for (const roanShows of [false, true]) {
        named.add(dilutedColorName(genotype, roanShows));
      }
    }
    const checked = new Set(['Seal Brown', ...sealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('never sets a pattern or white flag: no Appaloosa, white, Tobiano, frame Overo, Sabino, Splash, Brindle or Roan', () => {
    expect([...flags]).toEqual([]);
  });

  it('never rolls Dun, Roan, Cream or pattern coats', () => {
    const unwanted = [...shadeCounts.keys()].filter(name =>
      /Dun|Roan|Grulla|Cream|Cremello|Palomino|Buckskin|Champagne|Pearl|Pinto|Leopard/.test(name),
    );
    expect(unwanted).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
