/**
 * Andravida coat colors (Equoria-sf6xb, Dot's color audit, and the fix round under owner ruling Q-DESK-691, 2026-12-14).
 * Targets are game estimates, never shown to players. The audit found Red Roan documented as a principal appearance
 * (Amalthia: Bay, Chestnut, Grey and Red Roan) with no way to roll; the first round let it roll.
 *
 * Old contract (this test and the seed before the fix round): Rn/rn 0.0625 of the horses, so after the gray overlay
 * visible roan was 0.80 x 0.0625 = 5 percent of the breed. New ruling (Q-DESK-691): 1 percent visible roan,
 * provisionally, the name determined by base, gray kept at 20 percent. Gray hides roan and the base coat, so the visible
 * roan is the non-gray share (g/g 0.80) times the Rn/rn weight: 0.01 / 0.80 = 0.0125. Rn_Roan is now rn/rn 0.9875,
 * Rn/rn 0.0125 (visible roan 1.0000 percent). Grey, E, A and every other locus are unchanged.
 *
 * Hard-coded percents of the whole breed (non-gray non-roan 79.0, roan 1.0000; the E and A loci give black : bay : seal
 * brown : chestnut = 0.234 : 0.468 : 0.078 : 0.22 of each; Seal Brown is At/a and At/At on a bay base, Q-DESK-672):
 *                    old (Rn 0.0625)   new (Rn 0.0125)
 *   Grey             20                20
 *   Roan, all        5.0000            1.0000
 *   Blue Roan        1.1700            0.2340
 *   Bay Roan         2.3400            0.4680
 *   Seal Brown Roan  0.3900            0.0780
 *   Red Roan         1.1000            0.2200
 *   Black (plain)    17.5500           18.4860  (Nonfading 0.5, Fading 0.5 of it)
 *   Bay (plain)      35.0987           36.9720  (Wild Bay 0.3204; the rest 49/9/12/9/16/5)
 *   Seal Brown       5.8513            6.1620   (six shades, one sixth each)
 *   Chestnut         16.5000           17.3800  (29/32/11/7/21; dark is Dark and Liver Chestnut)
 *
 * Streams (every size is a hard-coded constant sized to the 4 sampling deviation need of its rarest check, and the last
 * tests read those same constants and fail below a literal 4):
 *   whole breed    one stream through the real generator and namer: every family, the roan names, the carrier shares
 *                  and the name set. 450,000 horses.
 *   shades         every shade family (Bay, Black, Chestnut, Seal Brown) has a forced-loci stream (loci fixed, the
 *                  engine's own selectShade roll) sized to its shade checks, with a lockstep of real horses against a
 *                  twin of the same seed, so every shade is checked within 0.15 points of the whole breed.
 *   genotype space every genotype the generator can mint (324: E 3 x A 6 x D 3 x G 3 x Rn 2), enumerated through its
 *                  own rules and named through the real namer, so the absence checks cover the whole space.
 *
 * Coverage table (tolerance in points of the whole breed; every multiple is checked by the last tests, 4 or more):
 *   Grey 20 (0.3)  Roan all 1.0000 (0.07)  Blue Roan (0.04)  Bay Roan (0.05)  Red Roan (0.04)  Seal Brown Roan (0.02)
 *   Black (0.3)  Bay (0.3)  Seal Brown (0.3)  Chestnut (0.3)  Rn carriers 1.25 (0.07)  Grey carriers 20 (0.3)
 *   Every shade (0.15, forced streams): Bay 6, Black 2, Chestnut 5 (dark = Dark + Liver), Seal Brown 6.
 * Seeds (arbitrary, fixed before any run, none chosen to pass): whole 20261211, forced 20261215-20261218.
 * Seal brown modifiers (checked by name): Seal Brown Roan rolls at its share; Seal Dun, Seal Buckskin, Seal Brown Dunskin
 * and the rest never roll (no gene for them), enumerated against the real namer.
 * The breed is not mixed with another breed's colors (Q-DESK-760): dun, cream, silver, pinto and white stay out.
 * Documented cost: the real colour frequencies are unpublished (Dot's audit gives no figure), so the 1 percent visible
 * roan is the owner's provisional ruling Q-DESK-691, open to a later ruling.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn
 * roan; this test covers starting horses only.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin, three shades of bay and chestnut, no Wild Bay. New contract: six even plain seal
 * browns, because Sealskin needs cream; every shade of bay and chestnut; Wild Bay rare and counted inside bay.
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

const file = new URL('../../../data/breeds/Andravida.txt', import.meta.url);
const wholeSeed = 20261211;
const lockstepRolls = 20000;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance.
const wholeRolls = 450000;
const spaceDraws = 400;
const spaceGenotypes = 432;
const shadeCap = 0.15;

const greyNames = ['Dapple Grey', 'Rose Grey', 'White Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];
const roanNames = ['Blue Roan', 'Bay Roan', 'Red Roan', 'Seal Brown Roan'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const patternFlags = ['isAppaloosa', 'isWhite', 'hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

// Percent of the whole breed, hard-coded (see the header for the arithmetic), each with its own tolerance in points.
const familyTargets = [
  { label: 'Grey', names: greyNames, percent: 20, tolerance: 0.3 },
  { label: 'Roan (every name)', names: roanNames, percent: 1.0, tolerance: 0.07 },
  { label: 'Blue Roan', names: ['Blue Roan'], percent: 0.234, tolerance: 0.04 },
  { label: 'Bay Roan', names: ['Bay Roan'], percent: 0.468, tolerance: 0.05 },
  { label: 'Red Roan', names: ['Red Roan'], percent: 0.22, tolerance: 0.04 },
  { label: 'Seal Brown Roan', names: ['Seal Brown Roan'], percent: 0.078, tolerance: 0.02 },
  { label: 'Black (plain)', names: blackNames, percent: 18.486, tolerance: 0.3 },
  { label: 'Bay (plain)', names: bayNames, percent: 36.6516, tolerance: 0.3 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 6.162, tolerance: 0.3 },
  { label: 'Chestnut', names: chestnutNames, percent: 17.38, tolerance: 0.3 },
  // Part of the 36.972 bay: 0.52 of the 60 in a hundred bay Agouti weight is an A+ pair.
  { label: 'Wild Bay', names: ['Wild Bay'], percent: 0.3204, tolerance: 0.05 },
];
const genotypeTargets = [
  { label: 'Roan carriers (Rn/rn)', percent: 1.25, tolerance: 0.07 },
  { label: 'Grey carriers (G/g and G/G)', percent: 20, tolerance: 0.3 },
];
// The shade families: the loci that make every horse of one, its share of the whole breed (percent), the stream size, and
// each shade key with the names it rolls and the whole-breed share. Stream sizes are the 4 sampling deviation need of the
// family's rarest shade at 0.15 points of the whole breed.
const shadeStreams = [
  {
    family: 'Bay',
    rolls: 250000,
    seed: 20261215,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', Rn_Roan: 'rn/rn', G_Gray: 'g/g' },
    familyPercent: 36.6516,
    shades: {
      standard: { names: ['Standard Bay'], percent: 17.9593 },
      light: { names: ['Golden Bay'], percent: 3.2986 },
      blood: { names: ['Blood Bay'], percent: 4.3982 },
      copper: { names: ['Copper Bay'], percent: 3.2986 },
      dark: { names: ['Mahogany Bay'], percent: 5.8643 },
      honey: { names: ['Honey Bay'], percent: 1.8326 },
    },
  },
  {
    family: 'Black',
    rolls: 70000,
    seed: 20261216,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'rn/rn', G_Gray: 'g/g' },
    familyPercent: 18.486,
    shades: {
      standard: { names: ['Nonfading Black'], percent: 9.243 },
      faded: { names: ['Fading Black'], percent: 9.243 },
    },
  },
  {
    family: 'Chestnut',
    rolls: 60000,
    seed: 20261217,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', Rn_Roan: 'rn/rn', G_Gray: 'g/g' },
    familyPercent: 17.38,
    shades: {
      standard: { names: ['Standard Chestnut'], percent: 5.0402 },
      medium: { names: ['Red Chestnut'], percent: 5.5616 },
      light: { names: ['Light Chestnut'], percent: 1.9118 },
      golden: { names: ['Golden Chestnut'], percent: 1.2166 },
      dark: { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.6498 },
    },
  },
  {
    family: 'Seal Brown',
    rolls: 4000,
    seed: 20261218,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', Rn_Roan: 'rn/rn', G_Gray: 'g/g' },
    familyPercent: 6.162,
    shades: {
      standard: { names: ['Standard Seal Brown'], percent: 1.027 },
      dark: { names: ['Dark Seal Brown'], percent: 1.027 },
      light: { names: ['Light Seal Brown'], percent: 1.027 },
      black: { names: ['Black Seal Brown'], percent: 1.027 },
      mahogany: { names: ['Mahogany Seal Brown'], percent: 1.027 },
      chocolate: { names: ['Chocolate Seal Brown'], percent: 1.027 },
    },
  },
];

// Sampling deviation (points) of a share of percent over n rolls.
const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;

function roll(profile, space) {
  const rng = seededRng(wholeSeed);
  const counts = new Map();
  const flags = new Set();
  const seen = new Set();
  const genotypeCounts = { roan: 0, grey: 0 };
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    if (genotype.Rn_Roan === 'Rn/rn') {
      genotypeCounts.roan++;
    }
    if (genotype.G_Gray === 'G/g' || genotype.G_Gray === 'G/G') {
      genotypeCounts.grey++;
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

// A shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family (real generator,
// real namer) against a twin of the same seed: the namer's name equals the direct roll's name.
function rollShades(profile, stream) {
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
    if (!(stream.shades[shade]?.names ?? []).includes(phenotype.colorName)) {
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

describe('Andravida coat colors (Equoria-sf6xb, Q-DESK-691)', () => {
  let name;
  let profile;
  let whole;
  let space;
  let named;
  let shades;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Andravida.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = roll(profile, space);
    shades = new Map(shadeStreams.map(stream => [stream.family, rollShades(profile, stream)]));
  }, 120000);

  const share = names => names.reduce((sum, coat) => sum + (whole.counts.get(coat) ?? 0), 0) / whole.rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Andravida seed and pins the ruled gray and roan weights (old Rn/rn 0.0625 -> new 0.0125)', () => {
    expect(name).toBe('Andravida');
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9875, 'Rn/rn': 0.0125 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8, 'G/g': 0.16, 'G/G': 0.04 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.22, 'E/e': 0.45, 'E/E': 0.33 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3564,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
      'A+/A': 0.0016,
      'A+/a': 0.0036,
    });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('pins the shade weights and offers a shade map for exactly the families the breed gives one', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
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
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
  });

  it('rolls Red Roan and Bay Roan and their black-based cousin, and no pattern flag', () => {
    expect([...whole.counts.keys()].filter(coat => coat.endsWith('Roan')).sort()).toEqual([...roanNames].sort());
    expect([...whole.flags]).toEqual([]);
  });

  it('rolls only grays, roans and plain bay, chestnut, black and seal brown coats (no dun, cream, silver)', () => {
    const known = new Set([
      ...greyNames,
      ...roanNames,
      ...blackNames,
      ...bayNames,
      'Wild Bay',
      ...sealNames,
      ...chestnutNames,
    ]);
    expect([...whole.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
    // The whole allowed genotype space, named once through the real namer.
    expect([...named.names].filter(coat => !known.has(coat))).toEqual([]);
    expect([...known].filter(coat => !named.names.has(coat))).toEqual([]);
    expect([...named.flags]).toEqual([]);
    expect(named.offList).toBe(0);
    expect([...known].filter(coat => /Dun|Grulla|Cream|Palomino|Buckskin|Silver|Champagne|Pinto/.test(coat))).toEqual(
      [],
    );
  });

  it('keeps the other loci closed: no cream, silver, champagne, pinto, leopard or white gene', () => {
    const open = ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
  });

  it('rolls each family at its share of the whole breed: gray 20, roan 1 percent split by base coat', () => {
    for (const { names, percent, tolerance } of familyTargets) {
      near(names, percent, tolerance);
    }
    expect(share(roanNames)).toBeLessThan(0.0115);
    expect(share(roanNames)).toBeGreaterThan(0.0085);
  });

  it('rolls roan and gray carriers through the real generator (Rn/rn 1.25, G/g or G/G 20)', () => {
    const counts = {
      'Roan carriers (Rn/rn)': whole.genotypeCounts.roan,
      'Grey carriers (G/g and G/G)': whole.genotypeCounts.grey,
    };
    for (const { label, percent, tolerance } of genotypeTargets) {
      expect([label, Math.abs((counts[label] / whole.rolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it.each(shadeStreams.map(stream => [stream.family, stream]))(
    'names every %s horse as the direct shade roll does, and maps every shade to its name',
    (family, stream) => {
      const result = shades.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(stream.shades).sort());
      const expected = Object.values(stream.shades).flatMap(({ names }) => names);
      expect([...result.colorNames].sort()).toEqual([...expected].sort());
      for (const [key, { names }] of Object.entries(stream.shades)) {
        expect([key, [...result.namesByShade.get(key)].sort()]).toEqual([key, [...names].sort()]);
      }
    },
  );

  it.each(shadeStreams.map(stream => [stream.family, stream]))(
    'rolls every %s shade at its share of the whole breed (family share times the shade share, cap 0.15)',
    (family, stream) => {
      const result = shades.get(family);
      for (const [key, { percent }] of Object.entries(stream.shades)) {
        const estimate = ((result.tallies.get(key) ?? 0) / stream.rolls) * stream.familyPercent;
        expect([key, Math.abs(estimate - percent) < shadeCap]).toEqual([key, true]);
      }
    },
  );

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
    expect([...producible].filter(coat => !checked.has(coat)).sort()).toEqual([]);
    expect([...checked].filter(coat => !producible.has(coat)).sort()).toEqual([]);
  });

  it('rolls the one seal brown modifier it does have by its own name, Seal Brown Roan', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Roan']);
    expect(absentSealModifierNames).toHaveLength(32);
    near(['Seal Brown Roan'], 0.078, 0.02);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(450000);
    expect(shadeStreams.map(stream => shades.get(stream.family).tallies.size)).toEqual([6, 2, 5, 6]);
    const multiples = [
      ...familyTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
        tolerance,
      ]),
      ...genotypeTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
        tolerance,
      ]),
      ...shadeStreams.flatMap(stream =>
        Object.entries(stream.shades).map(([key, shade]) => [
          `${stream.family} ${key}`,
          ((shadeCap / stream.familyPercent) * 100) /
            sampleDeviation((shade.percent / stream.familyPercent) * 100, stream.rolls),
          shadeCap,
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
    expect(multiples.filter(([, , tolerance]) => tolerance > 0.3)).toEqual([]);
    expect(shadeCap).toBeLessThanOrEqual(0.15);
  });

  it('keeps the hard-coded family and shade targets consistent: the families sum to 100 and the parts to their family', () => {
    const roanParts = familyTargets.slice(2, 6).reduce((sum, { percent }) => sum + percent, 0);
    expect(roanParts).toBeCloseTo(1.0, 3);
    const everyCoat = familyTargets
      .filter(({ label }) => label !== 'Roan (every name)' && !/Roan$/.test(label))
      .reduce((sum, { percent }) => sum + percent, roanParts);
    expect(everyCoat).toBeCloseTo(100, 3);
    for (const stream of shadeStreams) {
      const parts = Object.values(stream.shades).reduce((sum, shade) => sum + shade.percent, 0);
      expect([stream.family, Math.abs(parts - stream.familyPercent) < 0.001]).toEqual([stream.family, true]);
      const family = familyTargets.find(({ label }) => label === `${stream.family} (plain)` || label === stream.family);
      expect([stream.family, family.percent]).toEqual([stream.family, stream.familyPercent]);
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
