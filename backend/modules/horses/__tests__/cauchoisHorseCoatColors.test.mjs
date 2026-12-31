/**
 * Cauchois horse coat colors (Equoria-dyf1d, owner ruling Q-DESK-706 B, 2026-12-14). Targets are game estimates for a
 * historical reconstruction, never shown to players.
 *
 * Old contract (seed on master, this test before the ruling): Roan 64 and plain Bay 36, a bay-only base (E/E, A/A, A/At,
 * At/At, no a allele), so every roan was a Bay Roan or Seal Brown Roan and Blue Roan never rolled (the documented cost
 * of Q-DESK-706). New ruling: favor blue roan, keep 64% roan, about two-thirds black bases as a provisional mix with the
 * rest bay family, and allow plain black and bay roans. Agouti is now a/a 0.6667 (two-thirds black), the Bay family
 * 0.3333 split by the Q-DESK-672 rule (A/A 0.0216, A/At 0.0108, At/At 0.0013, A/a 0.2397, At/a 0.0599); roan stays one gene
 * (Rn/rn 0.64), independent of the base. Hard-coded percents of the whole breed (the engine names them; E/E only, no
 * chestnut):
 *   Blue Roan 42.6688 (light 0.4 / standard 0.4 / dark 0.2), Bay Roan 17.4144, Seal Brown Roan 3.9168 (roan 64),
 *   plain Black 24.0012 (Nonfading 0.77, Fading 0.23), plain Bay 9.7956 (the bead's six shades 0.49 / 0.09 / 0.12 / 0.09
 *   / 0.16 / 0.05), plain Seal Brown 2.2032 (six shades, one sixth each). Black bases 66.67, Bay family 33.33.
 *
 * Streams (Equoria-bllre; every size is a hard-coded constant sized to the 4 sampling deviation need of its rarest
 * check, and the last test reads those same constants and fails below a literal 4):
 *   whole breed   one stream through the real generator and namer: every family, the roan total, the carrier shares
 *                 and the name set. 450,000 horses.
 *   shades        one forced-loci stream per shade family (loci fixed, the engine's own selectShade roll), with a
 *                 lockstep of real horses (real generator and namer against a twin of the same seed) that proves the
 *                 direct roll is the namer's own and maps every shade to its names.
 *   genotype space every genotype the generator can mint (12: A_Agouti x Rn_Roan), enumerated through its own rules
 *                 (allowedGenotypeSpace) and named through the real namer, so the absence checks cover the whole space
 *                 however rare a genotype is, and every genotype the whole stream rolled is in it.
 *
 * Coverage table (tolerance in points of the whole breed; sd multiple at the stream size, 4 or more everywhere):
 *   family / check              whole-breed share  stream                     tolerance
 *   Blue Roan                   42.6688            whole breed (450,000)      0.30
 *   Bay Roan                    17.4144            whole breed                0.30
 *   Seal Brown Roan             3.9168             whole breed                0.30
 *   Roan, every name together   64                 whole breed                0.30
 *   Black (plain)               24.0012            whole breed                0.30
 *   Bay (plain)                 9.7956             whole breed                0.30
 *   Seal Brown (plain)          2.2032             whole breed                0.30
 *   Black bases (a/a) carriers  66.67              whole breed                0.30
 *   Roan carriers (Rn/rn)       64                 whole breed                0.30
 *   Bay shades (6)              0.4898-4.7999      forced Bay (17,600)        0.15
 *   Black shades (2)            5.5203 / 18.4809   forced Black (74,800)      0.15
 *   Seal Brown shades (7)       0.3147 each        forced Seal Brown (440)    0.15
 *   Blue Roan shades (3)        8.5338-17.0675     forced Blue Roan (320,100) 0.15
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a
 * test) has its own check: Seal Brown Roan rolls at its share, the other 32 never roll (no gene for them).
 * Seeds (arbitrary, fixed before any run; none was chosen to pass): whole 20261227, forced 20261228-20261231.
 * The breed is not mixed with another breed's colors (Q-DESK-760): grey, dun, cream, silver, pinto and white stay out.
 * Documented cost: the real colour frequencies are unpublished (Dot's audit says the sources validate no 64% roan or
 * black weight), so this is the owner's provisional mix, open to a later ruling.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const file = new URL('../../../data/breeds/Cauchois horse.txt', import.meta.url);
const familyTolerance = 0.3;
const shadeTolerance = 0.15;
const lockstepRolls = 20000;
const wholeSeed = 20261227;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance.
const wholeRolls = 450000;
const spaceDraws = 400;
const spaceGenotypes = 16;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const roanNames = ['Blue Roan', 'Bay Roan', 'Seal Brown Roan'];
const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'isGrey',
];

// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const familyTargets = [
  { label: 'Blue Roan', names: ['Blue Roan'], percent: 42.6688 },
  { label: 'Bay Roan', names: ['Bay Roan'], percent: 17.4144 },
  { label: 'Seal Brown Roan', names: ['Seal Brown Roan'], percent: 3.9168 },
  { label: 'Roan (every name)', names: roanNames, percent: 64 },
  { label: 'Black (plain)', names: blackNames, percent: 24.0012 },
  { label: 'Bay (plain)', names: bayNames, percent: 9.7956 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.2032 },
  { label: 'Wild Bay', names: ['Wild Bay'], percent: 0.0936 },
];
const genotypeTargets = [
  { label: 'Black base (a/a)', percent: 66.67 },
  { label: 'Roan carriers (Rn/rn)', percent: 64 },
];

// One forced-loci stream per shade family: the loci that make every horse of the family, the family's share of the
// whole breed (percent), the rolls, and each shade key with the whole-breed shade share it rolls. A roan family has no
// distinct names per shade, so its shades are read from phenotype.shade in the lockstep.
const forcedStreams = [
  {
    family: 'Bay',
    rolls: 17600,
    seed: 20261228,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/A', Rn_Roan: 'rn/rn' },
    // The stream forces A/A, so it rolls the plain shades: 9.7956 less the 0.0936 that is Wild Bay.
    familyPercent: 9.702,
    shades: {
      standard: { names: ['Standard Bay'], percent: 4.754 },
      light: { names: ['Golden Bay'], percent: 0.8732 },
      blood: { names: ['Blood Bay'], percent: 1.1642 },
      copper: { names: ['Copper Bay'], percent: 0.8732 },
      dark: { names: ['Mahogany Bay'], percent: 1.5523 },
      honey: { names: ['Honey Bay'], percent: 0.4851 },
    },
  },
  {
    family: 'Black',
    rolls: 74800,
    seed: 20261229,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Rn_Roan: 'rn/rn' },
    familyPercent: 24.0012,
    shades: {
      standard: { names: ['Nonfading Black'], percent: 18.4809 },
      faded: { names: ['Fading Black'], percent: 5.5203 },
    },
  },
  {
    family: 'Seal Brown',
    rolls: 485,
    seed: 20261230,
    loci: { E_Extension: 'E/E', A_Agouti: 'At/a', Rn_Roan: 'rn/rn' },
    familyPercent: 2.2032,
    shades: {
      standard: { names: ['Standard Seal Brown'], percent: 0.3671 },
      dark: { names: ['Dark Seal Brown'], percent: 0.3671 },
      light: { names: ['Light Seal Brown'], percent: 0.3671 },
      black: { names: ['Black Seal Brown'], percent: 0.3671 },
      mahogany: { names: ['Mahogany Seal Brown'], percent: 0.3671 },
      chocolate: { names: ['Chocolate Seal Brown'], percent: 0.3671 },
    },
  },
  {
    family: 'Blue Roan',
    rolls: 320100,
    seed: 20261231,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    familyPercent: 42.6688,
    shades: {
      light: { names: ['Blue Roan'], percent: 17.0675 },
      standard: { names: ['Blue Roan'], percent: 17.0675 },
      dark: { names: ['Blue Roan'], percent: 8.5338 },
    },
  },
];

// Sampling deviation (points) of a share of percent over n rolls.
const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
// A shade of a forced stream: the whole-breed target is the family share times the shade's share within the family.
const withinPercent = (shade, familyPercent) => (shade.percent / familyPercent) * 100;

function roll(profile, space) {
  const rng = seededRng(wholeSeed);
  const counts = new Map();
  const flags = new Set();
  const seen = new Set();
  const genotypeCounts = { black: 0, roan: 0 };
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    if (genotype.A_Agouti === 'a/a') {
      genotypeCounts.black++;
    }
    if (genotype.Rn_Roan === 'Rn/rn') {
      genotypeCounts.roan++;
    }
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, seen, genotypeCounts, rolls: wholeRolls };
}

// Every genotype the generator can mint (enumerated once), named by the real namer over many shade draws.
function nameAllowedSpace(profile, space) {
  const rng = seededRng(wholeSeed + 500);
  const names = new Set();
  const flags = new Set();
  let offList = 0;
  for (const genotype of space.genotypes) {
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (let i = 0; i < spaceDraws; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      names.add(phenotype.colorName);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
  }
  return { names, flags, offList };
}

// The family's shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family
// (real generator, real namer) against a twin of the same seed: the namer's shade (or shade name) equals the direct roll.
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
  const colorNames = new Set();
  const namesByShade = new Map();
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...stream.loci };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    const shade = selectShade(stream.family, profile.shadeBias, 0, twinRng);
    colorNames.add(phenotype.colorName);
    const mapped = stream.family === 'Blue Roan' ? phenotype.shade : phenotype.colorName;
    const expected = stream.shades[shade]?.names ?? [];
    if (stream.family === 'Blue Roan' ? mapped !== shade : !expected.includes(mapped)) {
      mismatches++;
    }
    if (!namesByShade.has(shade)) {
      namesByShade.set(shade, new Set());
    }
    namesByShade.get(shade).add(phenotype.colorName);
  }
  return { tallies, colorNames, namesByShade, mismatches };
}

// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the one the
// breed's Roan gene rolls, and all the rest, which it has no gene for. The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Brown Roan'];
const absentSealModifierNames = [
  'Seal Dun',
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
describe('Cauchois horse coat colors (Equoria-dyf1d, Q-DESK-706 B)', () => {
  let name;
  let profile;
  let whole;
  let space;
  let named;
  const forced = new Map();

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Cauchois horse.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = roll(profile, space);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 90000);

  const share = names => names.reduce((sum, coat) => sum + (whole.counts.get(coat) ?? 0), 0) / whole.rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Cauchois seed and pins the ruled base, Agouti and roan weights', () => {
    expect(name).toBe('Cauchois horse');
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 1 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.6667,
      'A/a': 0.2373,
      'A/A': 0.0214,
      'A/At': 0.0108,
      'At/At': 0.0013,
      'At/a': 0.0599,
      'A+/A': 0.0002,
      'A+/a': 0.0024,
    });
    expect(Object.values(profile.alleleWeights.A_Agouti).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.36, 'Rn/rn': 0.64 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('pins the shade weights and offers a shade map for exactly the families the breed rolls', () => {
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(profile.shadeBias['Blue Roan']).toEqual({ light: 0.4, standard: 0.4, dark: 0.2 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['black', 'chocolate', 'dark', 'light', 'mahogany', 'standard'].sort(),
    );
    for (const weight of Object.values(profile.shadeBias['Seal Brown'])) {
      expect(weight).toBe(0.167);
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only the named roan, bay, seal brown and black coats, with no pattern flag but roan', () => {
    const known = new Set([...roanNames, ...blackNames, ...bayNames, ...sealNames]);
    expect([...whole.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
    expect([...whole.flags]).toEqual([]);
    // The whole allowed genotype space, named once through the real namer.
    expect([...named.names].filter(coat => !known.has(coat))).toEqual([]);
    expect([...known].filter(coat => !named.names.has(coat))).toEqual([]);
    expect([...named.flags]).toEqual([]);
    expect(named.offList).toBe(0);
  });

  it('keeps the other loci closed: no chestnut, grey, dun, cream, silver, champagne, pinto, leopard or white gene', () => {
    const open = ['A_Agouti', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
  });

  it('rolls each family at its share of the whole breed (cap 0.3 points): blue roan leads, plain black and bay roans exist', () => {
    for (const { names, percent } of familyTargets) {
      near(names, percent, familyTolerance);
    }
    expect(share(['Blue Roan'])).toBeGreaterThan(share(['Bay Roan']));
    expect(share(['Blue Roan'])).toBeGreaterThan(share(blackNames));
    expect(share(blackNames)).toBeGreaterThan(0);
    expect(share(['Bay Roan'])).toBeGreaterThan(0);
  });

  it('rolls about two-thirds black bases and 64 percent roan carriers through the real generator', () => {
    const counts = {
      'Black base (a/a)': whole.genotypeCounts.black,
      'Roan carriers (Rn/rn)': whole.genotypeCounts.roan,
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs((counts[label] / whole.rolls) * 100 - percent) < familyTolerance]).toEqual([label, true]);
    }
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, shades } of forcedStreams) {
      const result = forced.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(shades).sort());
      expect([...result.colorNames].sort()).toEqual(
        [...new Set(Object.values(shades).flatMap(shade => shade.names))].sort(),
      );
      if (family !== 'Blue Roan') {
        for (const [key, { names }] of Object.entries(shades)) {
          expect([family, key, [...result.namesByShade.get(key)].sort()]).toEqual([family, key, [...names].sort()]);
        }
      }
    }
  });

  it('rolls every shade at its share of the whole breed (family share times the shade share within the family)', () => {
    for (const stream of forcedStreams) {
      const result = forced.get(stream.family);
      for (const [key, { percent }] of Object.entries(stream.shades)) {
        const estimate = ((result.tallies.get(key) ?? 0) / stream.rolls) * stream.familyPercent;
        expect([stream.family, key, Math.abs(estimate - percent) < shadeTolerance]).toEqual([stream.family, key, true]);
      }
    }
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...whole.seen].filter(signature => !signatures.has(signature))).toEqual([]);
  });

  it.each(absentSealModifierNames)(
    'never rolls the seal brown modifier %s (the breed has no gene for it)',
    modifier => {
      expect([modifier, whole.counts.has(modifier)]).toEqual([modifier, false]);
      expect([modifier, named.names.has(modifier)]).toEqual([modifier, false]);
    },
  );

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
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('rolls the one seal brown modifier it does have by its own name, Seal Brown Roan', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Roan']);
    expect(absentSealModifierNames).toHaveLength(32);
    near(['Seal Brown Roan'], 3.9168, shadeTolerance);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(wholeRolls);
    const multiples = [
      ...familyTargets.map(({ label, percent }) => [label, familyTolerance / sampleDeviation(percent, whole.rolls)]),
      ...genotypeTargets.map(({ label, percent }) => [label, familyTolerance / sampleDeviation(percent, whole.rolls)]),
      ...forcedStreams.flatMap(stream =>
        Object.entries(stream.shades).map(([key, shade]) => [
          `${stream.family} ${key}`,
          ((shadeTolerance / stream.familyPercent) * 100) /
            sampleDeviation(withinPercent(shade, stream.familyPercent), stream.rolls),
        ]),
      ),
    ];
    expect(familyTolerance).toBeLessThanOrEqual(0.3);
    expect(shadeTolerance).toBeLessThanOrEqual(0.15);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it('keeps the hard-coded family and shade targets consistent: each family sums to its parts and the roan to 64', () => {
    const total = familyTargets.slice(0, 3).reduce((sum, { percent }) => sum + percent, 0);
    expect(total).toBeCloseTo(64, 3);
    const everyCoat = familyTargets
      // Wild Bay is inside the bay row, and the roan names inside the roan row.
      .filter(({ label }) => !['Roan (every name)', 'Wild Bay'].includes(label))
      .reduce((sum, { percent }) => sum + percent, 0);
    expect(everyCoat).toBeCloseTo(100, 3);
    for (const stream of forcedStreams) {
      const parts = Object.values(stream.shades).reduce((sum, shade) => sum + shade.percent, 0);
      expect(Math.abs(parts - stream.familyPercent)).toBeLessThan(0.001);
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
