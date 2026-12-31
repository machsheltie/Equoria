/**
 * Boulonnais coat colors (Equoria-z5q0t, Dot's color audit, and the fix round under owner ruling Q-DESK-688, 2026-12-14).
 * Targets are game estimates, never shown to players. The breed standard accepts Grey (typical), Chestnut, Red Roan, Bay
 * Roan and Bay through Black, and refuses Pinto.
 *
 * Old contract (this test and the seed before the fix round): Rn/rn 0.10 of the horses, so after the gray overlay visible
 * roan was 0.35 x 0.10 = 3.5 percent of the breed. New ruling (Q-DESK-688): about 1 percent visible roan, provisionally,
 * Grey kept at 65 percent, blue roan allowed on black bases. Gray hides roan and the base coat, so the visible roan is
 * the non-gray share (g/g 0.35) times the Rn/rn weight: 0.01 / 0.35 = 0.0286. Rn_Roan is now rn/rn 0.9714, Rn/rn 0.0286
 * (visible roan 1.0010 percent). Grey, E, A and every other locus are unchanged.
 *
 * Equoria-efu4n (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: e/e 0.3, a/a 0.55. New
 * contract: e/e 0.35, a/a 0.5153, so chestnut takes one small step up and black one small step down under the gray; the
 * bay family, gray and roan stay. Rabicano is out (Q-DESK-760; tested in breedBatchSevenMarkingsCoatColors.test.mjs).
 *
 * Equoria-2b6fq (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: e/e 0.35, a/a 0.5153. New
 * contract: e/e 0.4, a/a 0.475: one more small step the same way, out of black alone.
 *
 * Hard-coded percents of the whole breed (non-gray non-roan 33.999, roan 1.0010, E and A loci now give black : bay : seal
 * brown : chestnut = 0.285 : 0.2688 : 0.0462 : 0.4 of each; Seal Brown is At/a and At/At on a bay base, Q-DESK-672):
 *                  Rn 0.10         Rn 0.0286       efu4n     2b6fq
 *   Grey           65              65              65        65
 *   Roan, all      3.5000          1.0010          1.0010    1.0010
 *   Blue Roan      1.3475          0.3854          0.3353    0.2853
 *   Bay Roan       0.9408          0.2691          0.2691    0.2691
 *   Seal Brown Roan 0.1617         0.0462          0.0463    0.0462
 *   Red Roan       1.0500          0.3003          0.3504    0.4004
 *   Black (plain)  12.1275         13.0896         11.3878   9.6897   (Nonfading 0.5, Fading 0.5 of it)
 *   Bay (plain)    8.4672          9.1389          9.1403    9.1389
 *   Seal Brown     1.4553          1.5708          1.5713    1.5708   (six shades, one sixth each)
 *   Chestnut       9.4500          10.1997         11.8996   13.5996  (shares in wholeShadeTargets)
 *
 * Streams (every size is a hard-coded constant sized to the 4 sampling deviation need of its rarest check, and the last
 * tests read those same constants and fail below a literal 4):
 *   whole breed    one stream through the real generator and namer: every family, the roan names, the carrier shares
 *                  and the name set. 450,000 horses.
 *   shades         Seal Brown is the only shade family under 5 percent of the breed (1.5708), so it has a forced-loci
 *                  stream (loci fixed, the engine's own selectShade roll, 4,000 rolls) with a lockstep of real horses
 *                  against a twin of the same seed. Black and Chestnut are above 5 percent and ride the whole stream.
 *   genotype space every genotype the generator can mint (324: E 3 x A 6 x D 3 x G 3 x Rn 2), enumerated through its
 *                  own rules and named through the real namer, so the absence checks cover the whole space.
 *
 * Coverage table (share and tolerance in points of the whole breed, sd multiple; measured for Equoria-2b6fq):
 *   Grey 65 (0.3; 4.2)  Roan all 1.0010 (0.07; 4.7)  Blue Roan 0.2853 (0.05; 6.3)  Bay Roan 0.2691 (0.04; 5.2)
 *   Red Roan 0.4004 (0.045; 4.8)  Seal Brown Roan 0.0462 (0.015; 4.7)  Black 9.6897 (0.3; 6.8)  Bay 9.1389 (0.3; 7.0)
 *   Seal Brown 1.5708 (0.1; 5.4)  Chestnut 13.5996 (0.3; 5.9)  Rn carriers 2.86 (0.12; 4.8)  Grey carriers 65 (0.3; 4.2)
 *   Black shades 4.8449 (0.15; 4.7)  Chestnut shades 0.952-4.3519 (0.15; 4.9 or more)  Bay shades 0.453-4.4391 (0.15; 4.9 or
 *   more)  Wild Bay 0.0796 (0.03; 7.1)  Seal Brown shades 0.2618 each (0.05, forced stream; 5.4)
 * Five other seed sets (every seed + 11000 ... 55000) were run by script and none failed: on the whole stream the largest
 * deviation used 48 percent of its tolerance (Red Roan, 0.022 points). The seal brown shade stream did not change (worst 74
 * percent, 0.037 points).
 * Seeds (arbitrary, fixed before any run, none chosen to pass): whole 20261211, forced 20261215.
 * Seal brown modifiers (checked by name): Seal Brown Roan rolls at its share; Seal Dun, Seal Buckskin, Seal Brown Dunskin
 * and the rest never roll (no gene for them), enumerated against the real namer.
 * The breed is not mixed with another breed's colors (Q-DESK-760): dun, cream, silver, pinto and white stay out.
 * Documented cost: the real colour frequencies are unpublished (Dot's audit gives no figure), so the 1 percent visible roan
 * is the owner's provisional ruling Q-DESK-688, open to a later ruling.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn
 * roan; this test covers starting horses only.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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

const file = new URL('../../../data/breeds/Boulonnais.txt', import.meta.url);
const wholeSeed = 20261211;
const lockstepRolls = 20000;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance.
const wholeRolls = 450000;
const sealRolls = 4000;
const sealSeed = 20261215;
const spaceDraws = 400;
const spaceGenotypes = 432;

const greyNames = ['Dapple Grey', 'Rose Grey', 'White Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];
const roanNames = ['Blue Roan', 'Bay Roan', 'Red Roan', 'Seal Brown Roan'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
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
  { label: 'Grey', names: greyNames, percent: 65, tolerance: 0.3 },
  { label: 'Roan (every name)', names: roanNames, percent: 1.001, tolerance: 0.07 },
  { label: 'Blue Roan', names: ['Blue Roan'], percent: 0.2853, tolerance: 0.05 },
  { label: 'Bay Roan', names: ['Bay Roan'], percent: 0.2691, tolerance: 0.04 },
  { label: 'Red Roan', names: ['Red Roan'], percent: 0.4004, tolerance: 0.045 },
  { label: 'Seal Brown Roan', names: ['Seal Brown Roan'], percent: 0.0462, tolerance: 0.015 },
  { label: 'Black (plain)', names: blackNames, percent: 9.6897, tolerance: 0.3 },
  { label: 'Bay (plain)', names: bayNames, percent: 9.1389, tolerance: 0.3 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 1.5708, tolerance: 0.1 },
  { label: 'Chestnut', names: chestnutNames, percent: 13.5996, tolerance: 0.3 },
];
// Shade checks riding the whole stream (the family is above 5 percent of the breed): whole-breed percent per shade.
const wholeShadeTargets = [
  { label: 'Black standard', names: ['Nonfading Black'], percent: 4.8449, tolerance: 0.15 },
  { label: 'Black faded', names: ['Fading Black'], percent: 4.8449, tolerance: 0.15 },
  { label: 'Chestnut standard', names: ['Standard Chestnut'], percent: 3.9439, tolerance: 0.15 },
  { label: 'Chestnut medium', names: ['Red Chestnut'], percent: 4.3519, tolerance: 0.15 },
  { label: 'Chestnut light', names: ['Light Chestnut'], percent: 1.496, tolerance: 0.15 },
  { label: 'Chestnut golden', names: ['Golden Chestnut'], percent: 0.952, tolerance: 0.15 },
  { label: 'Chestnut dark', names: ['Dark Chestnut', 'Liver Chestnut'], percent: 2.8559, tolerance: 0.15 },
  { label: 'Bay standard', names: ['Standard Bay'], percent: 4.4391, tolerance: 0.15 },
  { label: 'Bay light', names: ['Golden Bay'], percent: 0.8153, tolerance: 0.15 },
  { label: 'Bay blood', names: ['Blood Bay'], percent: 1.0871, tolerance: 0.15 },
  { label: 'Bay copper', names: ['Copper Bay'], percent: 0.8153, tolerance: 0.15 },
  { label: 'Bay dark', names: ['Mahogany Bay'], percent: 1.4495, tolerance: 0.15 },
  { label: 'Bay honey', names: ['Honey Bay'], percent: 0.453, tolerance: 0.15 },
  { label: 'Bay wild', names: ['Wild Bay'], percent: 0.0796, tolerance: 0.03 },
];
const genotypeTargets = [
  { label: 'Roan carriers (Rn/rn)', percent: 2.86, tolerance: 0.12 },
  { label: 'Grey carriers (G/g and G/G)', percent: 65, tolerance: 0.3 },
];
// The Seal Brown family: the loci that make every horse of it, its share of the whole breed (percent), and each shade
// key with the whole-breed share it rolls.
const sealStream = {
  family: 'Seal Brown',
  rolls: sealRolls,
  seed: sealSeed,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', Rn_Roan: 'rn/rn', G_Gray: 'g/g' },
  familyPercent: 1.5708,
  tolerance: 0.05,
  shades: {
    standard: { names: ['Standard Seal Brown'], percent: 0.2618 },
    dark: { names: ['Dark Seal Brown'], percent: 0.2618 },
    light: { names: ['Light Seal Brown'], percent: 0.2618 },
    black: { names: ['Black Seal Brown'], percent: 0.2618 },
    mahogany: { names: ['Mahogany Seal Brown'], percent: 0.2618 },
    chocolate: { names: ['Chocolate Seal Brown'], percent: 0.2618 },
  },
};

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

// The seal brown shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family
// (real generator, real namer) against a twin of the same seed: the namer's name equals the direct roll's name.
function rollSeal(profile, stream) {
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

describe('Boulonnais coat colors (Equoria-z5q0t, Q-DESK-688)', () => {
  let name;
  let profile;
  let whole;
  let space;
  let named;
  let seal;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Boulonnais.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = roll(profile, space);
    seal = rollSeal(profile, sealStream);
  }, 90000);

  const share = names => names.reduce((sum, coat) => sum + (whole.counts.get(coat) ?? 0), 0) / whole.rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Boulonnais seed and pins the ruled gray and roan weights (old Rn/rn 0.10 -> new 0.0286)', () => {
    expect(name).toBe('Boulonnais');
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9714, 'Rn/rn': 0.0286 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.35, 'G/g': 0.5, 'G/G': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.4, 'E/e': 0.3428, 'E/E': 0.2572 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.475,
      'A/a': 0.2772,
      'A/A': 0.1109,
      'A/At': 0.056,
      'At/At': 0.007,
      'At/a': 0.07,
      'A+/A': 0.0011,
      'A+/a': 0.0028,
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
    const known = new Set([...greyNames, ...roanNames, ...blackNames, ...bayNames, ...sealNames, ...chestnutNames]);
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

  it('keeps the other loci closed: no dun, cream, silver, champagne, pinto, leopard or white gene', () => {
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

  it('rolls each family at its share of the whole breed: Grey predominant, roan about 1 percent split by base coat', () => {
    for (const { names, percent, tolerance } of familyTargets) {
      near(names, percent, tolerance);
    }
    expect(share(greyNames)).toBeGreaterThan(share(blackNames) * 4);
    expect(share(roanNames)).toBeLessThan(0.0125);
    expect(share(roanNames)).toBeGreaterThan(0.0075);
  });

  it('rolls roan and gray carriers through the real generator (Rn/rn 2.86, G/g or G/G 65)', () => {
    const counts = {
      'Roan carriers (Rn/rn)': whole.genotypeCounts.roan,
      'Grey carriers (G/g and G/G)': whole.genotypeCounts.grey,
    };
    for (const { label, percent, tolerance } of genotypeTargets) {
      expect([label, Math.abs((counts[label] / whole.rolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('rolls every Black, Chestnut and Bay shade at its share of the whole breed (cap 0.15 points)', () => {
    for (const { names, percent, tolerance } of wholeShadeTargets) {
      near(names, percent, tolerance);
    }
  });

  it('names every horse of the seal brown family as the direct shade roll does, and maps every shade to its name', () => {
    expect(seal.mismatches).toBe(0);
    expect([...seal.tallies.keys()].sort()).toEqual(Object.keys(sealStream.shades).sort());
    expect([...seal.colorNames].sort()).toEqual([...sealNames].sort());
    for (const [key, { names }] of Object.entries(sealStream.shades)) {
      expect([key, [...seal.namesByShade.get(key)].sort()]).toEqual([key, [...names].sort()]);
    }
  });

  it('rolls every seal brown shade at its share of the whole breed (family share times the shade share, cap 0.05)', () => {
    for (const [key, { percent }] of Object.entries(sealStream.shades)) {
      const estimate = ((seal.tallies.get(key) ?? 0) / sealStream.rolls) * sealStream.familyPercent;
      expect([key, Math.abs(estimate - percent) < sealStream.tolerance]).toEqual([key, true]);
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
    near(['Seal Brown Roan'], 0.0462, 0.015);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(450000);
    expect(seal.tallies.size).toBe(6);
    const multiples = [
      ...familyTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
        tolerance,
      ]),
      ...wholeShadeTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
        tolerance,
      ]),
      ...genotypeTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
        tolerance,
      ]),
      ...Object.entries(sealStream.shades).map(([key, shade]) => [
        `Seal Brown ${key}`,
        ((sealStream.tolerance / sealStream.familyPercent) * 100) /
          sampleDeviation((shade.percent / sealStream.familyPercent) * 100, sealStream.rolls),
        sealStream.tolerance,
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
    expect(multiples.filter(([, , tolerance]) => tolerance > 0.3)).toEqual([]);
    expect(wholeShadeTargets.concat([{ tolerance: sealStream.tolerance }]).filter(t => t.tolerance > 0.15)).toEqual([]);
  });

  it('keeps the hard-coded family and shade targets consistent: the families sum to 100 and the roan names to the roan total', () => {
    const roanParts = familyTargets.slice(2, 6).reduce((sum, { percent }) => sum + percent, 0);
    expect(roanParts).toBeCloseTo(1.001, 3);
    const everyCoat = familyTargets
      .filter(({ label }) => label !== 'Roan (every name)' && !/Roan$/.test(label))
      .reduce((sum, { percent }) => sum + percent, roanParts);
    expect(everyCoat).toBeCloseTo(100, 3);
    const blackParts = wholeShadeTargets.slice(0, 2).reduce((sum, { percent }) => sum + percent, 0);
    expect(blackParts).toBeCloseTo(9.6897, 3);
    const chestnutParts = wholeShadeTargets.slice(2, 7).reduce((sum, { percent }) => sum + percent, 0);
    expect(chestnutParts).toBeCloseTo(13.5996, 3);
    const bayParts = wholeShadeTargets.slice(7).reduce((sum, { percent }) => sum + percent, 0);
    expect(bayParts).toBeCloseTo(9.1389, 3);
    const sealParts = Object.values(sealStream.shades).reduce((sum, shade) => sum + shade.percent, 0);
    expect(Math.abs(sealParts - sealStream.familyPercent)).toBeLessThan(0.001);
  });
});
// throwaway: run by name for Equoria-lvdh1
