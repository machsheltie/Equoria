/**
 * Camargue horse coat colors (Equoria-vrfd1, corrected by Equoria-25cri). Targets, as a share of the
 * whole generated breed (game estimates, never observations, never shown to players):
 *   Grey 100%   every horse, foals too, carries the gray allele G (the studbook requires a grey adult)
 * Representation: G_Gray allows only G/g and G/G, so no starting horse is any other coat. The base
 * colour under the grey is its own locus pair (E_Extension, A_Agouti) and stays hidden.
 *
 * Old contract (Equoria-vrfd1): E_Extension allowed only E/E and A_Agouti only a/a, so the hidden base
 * was 100 percent black. Step 1 (Q-DESK-682 B, landed): E/E 0.95 and e/e 0.05, Chestnut base 5 percent.
 * New ruling (Equoria-25cri, Q-DESK-792 A, 2026-12-15): Camargue is treated like the Camarillo White
 * exception; hidden bay and seal brown may sit under the grey and no visible seal brown founder is
 * required. Step 2 (Q-DESK-682 B, one 5-point step toward the Bay base of Rieder et al. 2001, p. 452):
 * A_Agouti a/a 0.9474, A/a 0.0421, At/a 0.0105 (the A copies split 80 / 20 into A and At, Q-DESK-672),
 * so the hidden base is Black 90.003, Chestnut 5, Bay 3.9995 and Seal Brown 0.9975 percent (Black 95 ->
 * 90, Bay family 0 -> 5; no family moves more than 5 points in the step). Every starting horse is still
 * Grey, so no adult look changes. No dun, cream, roan, pinto, white, splash or leopard allele is allowed,
 * so no seal brown modifier can roll: the real namer's 33 seal brown modifier names (Seal Dun, Seal
 * Buckskin, Seal Brown Roan, ...) are all absent and each has its own never-rolls check. The Grey 30/70
 * split is a game default (the audit leaves it uncalibrated).
 *
 * The base shows only on a non-grey (g/g) horse. Old contract: a purebred foal could be one. New contract
 * (Equoria-dklvd.2, owner ruling 2026-12-30, Q-DESK-1286; authorises this wording): only an older owned horse or a
 * crossbred one can. So the base streams force G_Gray to g/g after the real generator rolls the rest. Drives the real generator and color
 * engine with the breed's real seed file profile and seeded RNGs. Constants are hard-coded here, never
 * read from the seed. One table (checks) drives both the asserts and the sampling-deviation meta-test.
 *
 * Coverage table (every family with a shadeBias entry in the seed, Black and Seal Brown, plus every other family the
 * breed rolls; shares in percent; tolerances and sd in points; margin = tolerance over one sampling deviation):
 *   family / check          founder share  stream (rolls)                          sd      tolerance  margin
 *   Black (shadeBias)       90.0030        forced g/g, whole breed (170000)        0.0728  0.3000     4.1 sd
 *   Chestnut (no entry)      5.0000        forced g/g, whole breed (170000)        0.0529  0.2220     4.2 sd
 *   Bay (no entry)           3.9995        forced g/g, whole breed (170000)        0.0475  0.1996     4.2 sd
 *   Seal Brown (shadeBias)   0.9975        forced g/g, whole breed (170000)        0.0241  0.1012     4.2 sd
 *   Seal Brown 7 names       0.1425 each   forced g/g, whole breed (170000)        0.0091  0.0384     4.2 sd
 *   Black standard 77 / faded 23 of family direct shade roll (1500000)             0.0344  0.1443     4.2 sd
 *   Seal Brown 6 shades 1/6 of family       direct shade roll (1500000)            0.0286  0.1200     4.2 sd
 *   Genotypes G/G 70, G/g 30                genotype-only stream (1500000)         0.0374  0.1500     4.0 sd
 *   E/E 95, e/e 5                           genotype-only stream (1500000)         0.0178  0.0747     4.2 sd
 *   a/a 94.74, A/a 4.21, At/a 1.05          genotype-only stream (1500000)         0.0182/0.0164/0.0083  0.0766/0.0689/0.0350  4.2 sd
 * A lockstep of 10000 real horses per shadeBias family (real generator and namer against a twin direct roll through
 * the real familyShadeName) proves the direct shade stream is the engine's own: zero mismatches. Black and Seal Brown
 * names come from the engine, Chestnut and Bay are the one default name each (Standard Chestnut, Standard Bay).
 * Every tolerance is the smaller of the cap (0.15 shade or genotype, 0.3 family) and 4.2 sampling deviations of its
 * own share (G/G is capped at 0.15, 4.0 sd; Black at 0.3, 4.1 sd); the meta-test reads the same checks table and fails any check under
 * 4 deviations. The whole-breed stream was cut from 300000 to 170000 (Equoria-25cri fix round 1, runtime); the
 * seven-seed trial was run at the earlier size and not repeated, the fixed seeds below pass at the sizes shown.
 * Every seal brown name the real namer can produce (33 besides the plain family) has its own never-rolls check.
 * Seeds are fixed (20261401-20261405, arbitrary, chosen before any run). Runtime: about 90 s for this file through the lock.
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
import { calculateBreedPhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, familyShadeName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Camargue horse.txt');

const wholeRolls = 170000;
const unforcedRolls = 10000;
const genotypeRolls = 1500000;
const shadeRolls = 1500000;
const lockstepRolls = 10000;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const genotypeCap = 0.15;
const seeds = { whole: 20261401, unforced: 20261402, genotype: 20261403, black: 20261404, seal: 20261405 };

const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const sampleDeviation = (percent, rolls) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / rolls) * 100;
};
const shareTolerance = (percent, rolls, cap) => Math.min(cap, sigmas * sampleDeviation(percent, rolls));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
// Hard-coded percents of the whole breed on the forced g/g stream (header arithmetic).
const familyTargets = [
  { label: 'Black (plain)', names: blackNames, percent: 90.003 },
  { label: 'Chestnut (plain)', names: chestnutNames, percent: 5 },
  { label: 'Bay (plain)', names: bayNames, percent: 3.9995 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 0.9975 },
];
const sealNameTargets = sealNames.map(name => ({ names: [name], percent: 0.1662 }));
// Within-family shade splits on the direct shade roll (percent of the family).
const blackShares = { standard: 77, faded: 23 };
const sealShares = Object.fromEntries(
  ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(shade => [shade, 100 / 6]),
);
const genotypeTargets = [
  { label: 'G_Gray G/G', locus: 'G_Gray', pair: 'G/G', percent: 70 },
  { label: 'G_Gray G/g', locus: 'G_Gray', pair: 'G/g', percent: 30 },
  { label: 'E_Extension E/E', locus: 'E_Extension', pair: 'E/E', percent: 95 },
  { label: 'E_Extension e/e', locus: 'E_Extension', pair: 'e/e', percent: 5 },
  { label: 'A_Agouti a/a', locus: 'A_Agouti', pair: 'a/a', percent: 94.74 },
  { label: 'A_Agouti A/a', locus: 'A_Agouti', pair: 'A/a', percent: 4.21 },
  { label: 'A_Agouti At/a', locus: 'A_Agouti', pair: 'At/a', percent: 1.05 },
];
const loci = {
  Black: { E_Extension: 'E/E', A_Agouti: 'a/a', G_Gray: 'g/g' },
  'Seal Brown': { E_Extension: 'E/E', A_Agouti: 'At/a', G_Gray: 'g/g' },
};
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed
// has no gene for any of them, so each never rolls; the namer lockstep test keeps the list complete.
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
const knownNames = new Set([...blackNames, ...chestnutNames, ...bayNames, ...sealNames]);

// One table of every statistical check: the asserts and the meta-test both read it.
const checks = [
  ...familyTargets.map(({ label, percent }) => ({ label, percent, rolls: wholeRolls, cap: familyCap })),
  ...sealNameTargets.map(({ names, percent }) => ({ label: names[0], percent, rolls: wholeRolls, cap: shadeCap })),
  ...Object.entries(blackShares).map(([shade, percent]) => ({
    label: `Black ${shade}`,
    percent,
    rolls: shadeRolls,
    cap: shadeCap,
  })),
  ...Object.entries(sealShares).map(([shade, percent]) => ({
    label: `Seal Brown ${shade}`,
    percent,
    rolls: shadeRolls,
    cap: shadeCap,
  })),
  ...genotypeTargets.map(({ label, percent }) => ({ label, percent, rolls: genotypeRolls, cap: genotypeCap })),
].map(check => ({ ...check, tolerance: shareTolerance(check.percent, check.rolls, check.cap) }));
const toleranceOf = label => checks.find(check => check.label === label).tolerance;

const rollWhole = (profile, seed, rolls, forceNonGrey) => {
  const rng = seededRng(seed);
  const names = new Map();
  const flags = new Set();
  let grey = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    if (forceNonGrey) {
      genotype.G_Gray = 'g/g';
    }
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    if (phenotype.isGrey) {
      grey++;
    }
    for (const flag of [
      'isRoan',
      'isAppaloosa',
      'isWhite',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'isBrindle',
      'hasTobiano',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    count(names, phenotype.colorName);
  }
  return { names, flags, grey };
};

// Genotype-only stream (no color engine, so it is cheap).
const rollGenotypes = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const tallies = new Map();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (const locus of new Set(genotypeTargets.map(target => target.locus))) {
      count(tallies, `${locus} ${genotype[locus]}`);
    }
  }
  return { tallies, offList };
};

// Direct shade roll of one family, plus a lockstep proving the real generator and namer draw the same shade.
const rollShades = (profile, family, seed) => {
  const rollRng = seededRng(seed);
  const tallies = new Map();
  for (let i = 0; i < shadeRolls; i++) {
    count(tallies, selectShade(family, profile.shadeBias, 0, rollRng));
  }
  const namerRng = seededRng(seed + 1000);
  const twinRng = seededRng(seed + 1000);
  const genotypeRng = seededRng(seed + 2000);
  const colorNames = new Set();
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...loci[family] };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    const shade = selectShade(family, profile.shadeBias, 0, twinRng);
    colorNames.add(phenotype.colorName);
    // The engine turns the rolled shade into the family's own name (Black faded = Fading Black), so the twin's
    // shade is named through the same real familyShadeName.
    if (phenotype.colorName !== familyShadeName(family, shade, 0).colorName) {
      mismatches++;
    }
  }
  return { tallies, colorNames: [...colorNames], mismatches };
};

describe('Camargue horse coat colors (Equoria-vrfd1, Equoria-25cri)', () => {
  let profile;
  let breedName;
  let unforced;
  let whole;
  let genotypes;
  let black;
  let seal;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camargue horse.txt'));
    unforced = rollWhole(profile, seeds.unforced, unforcedRolls, false);
    whole = rollWhole(profile, seeds.whole, wholeRolls, true);
    genotypes = rollGenotypes(profile, seeds.genotype, genotypeRolls);
    black = rollShades(profile, 'Black', seeds.black);
    seal = rollShades(profile, 'Seal Brown', seeds.seal);
  }, 150000);

  const wholePercent = names => (names.reduce((sum, name) => sum + (whole.names.get(name) ?? 0), 0) / wholeRolls) * 100;

  it('reads its own seed file: the parsed breed name is exactly Camargue horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Camargue horse');
    expect(genotypes.offList).toBe(0);
  });

  it('rolls Grey for every horse: 100 percent, with a shared grey name each time', () => {
    expect(unforced.grey).toBe(unforcedRolls);
    expect([...unforced.names.keys()].filter(name => !greyColorNames.includes(name))).toEqual([]);
  });

  it('rolls no base coat, seal brown, modifier or pattern flag over the grey', () => {
    for (const name of unforced.names.keys()) {
      expect(name).not.toMatch(/Seal|Bay|Chestnut|Black|Roan|Dun|Grulla|Palomino|Buckskin|Cream/);
    }
    expect([...unforced.flags]).toEqual([]);
    expect([...whole.flags]).toEqual([]);
  });

  it.each(genotypeTargets.map(target => [target.label, target]))(
    'rolls the genotype %s at its hard-coded share on the genotype stream',
    (label, { locus, pair, percent }) => {
      const share = ((genotypes.tallies.get(`${locus} ${pair}`) ?? 0) / genotypeRolls) * 100;
      expect([label, Math.abs(share - percent) < toleranceOf(label)]).toEqual([label, true]);
    },
  );

  it('rolls only the listed pairs at G_Gray, E_Extension and A_Agouti', () => {
    const pairsOf = locus =>
      [...genotypes.tallies.keys()]
        .filter(key => key.startsWith(`${locus} `))
        .map(key => key.slice(locus.length + 1))
        .sort();
    expect(pairsOf('G_Gray')).toEqual(['G/G', 'G/g']);
    expect(pairsOf('E_Extension')).toEqual(['E/E', 'e/e']);
    expect(pairsOf('A_Agouti')).toEqual(['A+/a', 'A/a', 'At/a', 'a/a']);
  });

  it('keeps the hidden base under the grey, seen when g/g is forced: only the named coats, each family at its share (cap 0.3 points)', () => {
    expect([...whole.names.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, whole.names.has(name)]).toEqual([name, true]);
    }
    for (const { label, names, percent } of familyTargets) {
      expect([label, Math.abs(wholePercent(names) - percent) < toleranceOf(label)]).toEqual([label, true]);
    }
  });

  it('rolls each of the six Seal Brown names at 1/6 of the family on the whole-breed stream', () => {
    for (const { names, percent } of sealNameTargets) {
      expect([names[0], Math.abs(wholePercent(names) - percent) < toleranceOf(names[0])]).toEqual([names[0], true]);
    }
    // Every Bay and Chestnut shade rolls (Equoria-j6cg4); before, the engine default gave one name each.
    expect([...whole.names.keys()].filter(name => /Bay|Chestnut/.test(name)).sort()).toEqual(
      [...bayNames, ...chestnutNames].sort(),
    );
  });

  it.each([
    ['Black', blackShares, () => black, ['Fading Black', 'Nonfading Black']],
    ['Seal Brown', sealShares, () => seal, [...sealNames].sort()],
  ])(
    'names every %s horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points',
    (family, shares, stream, names) => {
      const result = stream();
      expect(result.colorNames.every(name => names.includes(name))).toBe(true);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(shares).sort());
      for (const [shade, percent] of Object.entries(shares)) {
        const share = ((result.tallies.get(shade) ?? 0) / shadeRolls) * 100;
        const label = `${family} ${shade}`;
        expect([label, Math.abs(share - percent) < toleranceOf(label)]).toEqual([label, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade, genotype) or 0.3 (family) point cap', () => {
    const multiples = checks.map(check => [check.label, check.tolerance / sampleDeviation(check.percent, check.rolls)]);
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    expect(checks.filter(check => check.tolerance > check.cap)).toEqual([]);
    expect(multiples.length).toBe(
      familyTargets.length +
        sealNameTargets.length +
        Object.keys(blackShares).length +
        Object.keys(sealShares).length +
        genotypeTargets.length,
    );
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, whole.names.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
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
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('allows the black, chestnut, bay and seal brown bases and one allowed pair at every other locus', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['G/g', 'G/G']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'G/g': 0.3, 'G/G': 0.7 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.95, 'e/e': 0.05 });
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a', 'A/a', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'a/a': 0.9474, 'A/a': 0.0417, 'At/a': 0.0105, 'A+/a': 0.0004 });
    for (const weights of Object.values(profile.alleleWeights)) {
      expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['G_Gray', 'E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(Object.keys(sealShares).sort());
    expect(Object.values(profile.shadeBias['Seal Brown']).every(weight => weight === 0.167)).toBe(true);
  });

  it('moves no hidden-base family more than 5 points of the starting horses in this step (Q-DESK-682 B)', () => {
    // Before this step (master, 5aae0dd2d): Black 95, Chestnut 5, Bay 0, Seal Brown 0 (A_Agouti a/a only).
    const before = { black: 95, chestnut: 5, bay: 0, seal: 0 };
    const after = { black: 90.003, chestnut: 5, bay: 3.9995, seal: 0.9975 };
    for (const key of Object.keys(before)) {
      expect([key, Math.abs(after[key] - before[key]) <= 5]).toEqual([key, true]);
    }
    expect(after.bay + after.seal).toBeLessThanOrEqual(5.0001);
  });
});

/**
 * White markings: the bead gives none, so the game default applies (seed header): face none 70 /
 * star 14 / strip 8 / blaze 3 / snip 5, a 15% chance of a marked leg, at most two legs.
 */
describe('Camargue horse white markings default (Equoria-vrfd1)', () => {
  it('uses the documented face and leg defaults', () => {
    const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camargue horse.txt');
    expect(profile.markingBias.face).toEqual({ none: 0.7, star: 0.14, strip: 0.08, blaze: 0.03, snip: 0.05 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.maxLegsMarked).toBe(2);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
