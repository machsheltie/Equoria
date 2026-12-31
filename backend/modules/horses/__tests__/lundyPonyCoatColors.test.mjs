/**
 * Lundy Pony coat colors (Equoria-fetlv fix round, owner ruling Q-DESK-708, 2026-12-14). Targets are the bead's game
 * estimates, never shown to players.
 *
 * Old contract (seed on master, this test before the ruling): Dun 54 carried by a D allele (D/nd2 0.6136) from the color
 * name, Bay 28 (seal brown inside), Roan 12 (Bay Dun Roan and Red Dun Roan counted as roan) and Chestnut 6. New ruling:
 * "Honor the instruction against assigning Dun from the color name. Keep the 54% as a visual target only. Use ordinary
 * base shades until the mechanism is supported." So the D locus is nd2/nd2 only, no dun coat rolls, and the dun-looking
 * ponies roll as ordinary bay and chestnut coats on the same E (E/E 0.8235, e/e 0.1765) and A (A/A 0.64, A/At 0.32,
 * At/At 0.04) mix; roan stays one gene (Rn/rn 0.12), kept but unverified (no source gives the share). Removed assertions:
 * the dun 54 share, the Bay Dun / Red Dun / Seal Dun / dun roan appearance checks and the D/nd2 allele and Bay Dun, Red
 * Dun shade key checks; each asserted the dun assignment this ruling removes. Nothing else was weakened.
 *
 * Hard-coded percents of the whole breed (88 non-roan horses, E/E 0.8235, At/At 0.04 of the bay-based horses):
 *   plain Bay 69.5693 (the bead's six shades 0.49 / 0.09 / 0.12 / 0.09 / 0.16 / 0.05), plain Seal Brown 2.8987 (six
 *   shades, one sixth each), Chestnut 15.532 (0.29 / 0.32 / 0.11 / 0.07 / Dark + Liver 0.21), Bay Roan 9.4867,
 *   Seal Brown Roan 0.3953, Red Roan 2.118 (roan 12). Old shares: Dun 54 -> 0, Bay family 28 -> 72.468, Chestnut 6 ->
 *   15.532, Roan 12 -> 12.
 *
 * Streams (every size is a hard-coded constant sized to the 4 sampling deviation need of its rarest check, and the
 * last test reads those same constants and fails below a literal 4):
 *   whole breed   one stream through the real generator and namer: every family, the roan total, the carrier shares and
 *                 the name set. 400,000 horses.
 *   shades        one forced-loci stream per shade family (loci fixed, the engine's own selectShade roll), with a
 *                 lockstep of real horses (real generator and namer against a twin of the same seed) that proves the
 *                 direct roll is the namer's own and maps every shade to its names.
 *   genotype space every genotype the generator can mint (12: E_Extension x A_Agouti x Rn_Roan, no D), enumerated
 *                 through its own rules (allowedGenotypeSpace) and named through the real namer, so the absence checks
 *                 cover the whole space however rare a genotype is.
 *
 * Coverage table (tolerance in points of the whole breed; sd multiples are asserted in the last test):
 *   family / check              whole-breed share  stream                     tolerance
 *   Bay (plain)                 69.5693            whole breed (400,000)      0.30
 *   Seal Brown (plain)          2.8987             whole breed                0.15
 *   Chestnut                    15.532             whole breed                0.30
 *   Bay Roan                    9.4867             whole breed                0.30
 *   Red Roan                    2.118              whole breed                0.15
 *   Seal Brown Roan             0.3953             whole breed                0.10
 *   Roan, every name together   12                 whole breed                0.30
 *   E/E carriers, Rn/rn carriers 82.35 / 12        whole breed                0.30
 *   Bay shades (6)              3.4785-34.0889     forced Bay (900,000)       0.15
 *   Chestnut shades (5)         1.0872-4.9702      forced Chestnut (40,000)   0.15
 *   Seal Brown shades (7)       0.4141 each        forced Seal Brown (800)    0.15
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a
 * test) has its own check: Seal Brown Roan rolls at its share, the other 32 (Seal Dun, Seal Buckskin, Seal Brown
 * Dunskin ...) never roll (no gene for them).
 * Seeds (arbitrary, fixed before any run; none was chosen to pass): whole 20261218, forced 20261219-20261221.
 * Documented cost (owner question Q-DESK-708): the breed shows no dun coat until the mechanism is supported; the dun 54
 * percent is a visual target only. The Roan 12 share is the bead's estimate with no source (unverified).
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

const file = new URL('../../../data/breeds/Lundy Pony.txt', import.meta.url);
const familyTolerance = 0.3;
const shadeTolerance = 0.15;
const lockstepRolls = 20000;
const wholeSeed = 20261218;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance.
const wholeRolls = 400000;
const spaceDraws = 400;
const spaceGenotypes = 16;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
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
// Liver Chestnut is counted with Dark Chestnut (shade key dark); the engine names it only from a pigment depth the
// generated horses may never reach, so it is allowed but not required to appear.
const optionalNames = ['Liver Chestnut'];
const roanNames = ['Bay Roan', 'Red Roan', 'Seal Brown Roan'];
const dunNames = ['Bay Dun', 'Red Dun', 'Seal Dun', 'Bay Dun Roan', 'Red Dun Roan', 'Grulla'];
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

// Percent of the whole breed, hard-coded (see the header for the arithmetic). tolerance in points.
const familyTargets = [
  { label: 'Bay (plain)', names: bayNames, percent: 69.5693, tolerance: 0.3 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.8987, tolerance: 0.15 },
  { label: 'Chestnut', names: chestnutNames, percent: 15.532, tolerance: 0.3 },
  { label: 'Bay Roan', names: ['Bay Roan'], percent: 9.4867, tolerance: 0.3 },
  { label: 'Red Roan', names: ['Red Roan'], percent: 2.118, tolerance: 0.15 },
  { label: 'Seal Brown Roan', names: ['Seal Brown Roan'], percent: 0.3953, tolerance: 0.1 },
  { label: 'Roan (every name)', names: roanNames, percent: 12, tolerance: 0.3 },
];
const genotypeTargets = [
  { label: 'E/E carriers', percent: 82.35, tolerance: 0.3 },
  { label: 'Roan carriers (Rn/rn)', percent: 12, tolerance: 0.3 },
];

// One forced-loci stream per shade family: the loci that make every horse of the family, the family's share of the
// whole breed (percent), the rolls, and each shade key with the whole-breed shade share it rolls.
const forcedStreams = [
  {
    family: 'Bay',
    rolls: 900000,
    seed: 20261219,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/A', Rn_Roan: 'rn/rn' },
    // Bay 69.5693 less Wild Bay 0.4638, which comes from the A+ allele and not from a shade.
    familyPercent: 69.1055,
    shades: {
      standard: { names: ['Standard Bay'], percent: 33.8617 },
      light: { names: ['Golden Bay'], percent: 6.2195 },
      blood: { names: ['Blood Bay'], percent: 8.2927 },
      copper: { names: ['Copper Bay'], percent: 6.2195 },
      dark: { names: ['Mahogany Bay'], percent: 11.0569 },
      honey: { names: ['Honey Bay'], percent: 3.4553 },
    },
  },
  {
    family: 'Chestnut',
    rolls: 40000,
    seed: 20261220,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/A', Rn_Roan: 'rn/rn' },
    familyPercent: 15.532,
    shades: {
      standard: { names: ['Standard Chestnut'], percent: 4.5043 },
      medium: { names: ['Red Chestnut'], percent: 4.9702 },
      light: { names: ['Light Chestnut'], percent: 1.7085 },
      golden: { names: ['Golden Chestnut'], percent: 1.0872 },
      dark: { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.2617 },
    },
  },
  {
    family: 'Seal Brown',
    // Equoria-j6cg4: 900 rolls, not 800: six shades instead of seven left the old size at 3.9 sampling deviations.
    rolls: 900,
    seed: 20261221,
    loci: { E_Extension: 'E/E', A_Agouti: 'At/At', Rn_Roan: 'rn/rn' },
    familyPercent: 2.8987,
    shades: {
      standard: { names: ['Standard Seal Brown'], percent: 0.4831 },
      dark: { names: ['Dark Seal Brown'], percent: 0.4831 },
      light: { names: ['Light Seal Brown'], percent: 0.4831 },
      black: { names: ['Black Seal Brown'], percent: 0.4831 },
      mahogany: { names: ['Mahogany Seal Brown'], percent: 0.4831 },
      chocolate: { names: ['Chocolate Seal Brown'], percent: 0.4831 },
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
  const genotypeCounts = { fullExtension: 0, roan: 0 };
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    if (genotype.E_Extension === 'E/E') {
      genotypeCounts.fullExtension++;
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
// (real generator, real namer) against a twin of the same seed: the namer's shade name equals the direct roll.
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
    const expected = stream.shades[shade]?.names ?? [];
    if (!expected.includes(phenotype.colorName)) {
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

describe('Lundy Pony coat colors (Equoria-fetlv, Q-DESK-708)', () => {
  let name;
  let profile;
  let whole;
  let space;
  let named;
  const forced = new Map();

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Lundy Pony.txt'));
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

  it('reads the Lundy Pony seed and pins the E, A and roan weights and the dun locus at its non-dun default', () => {
    expect(name).toBe('Lundy Pony');
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd2/nd2': 1 });
    expect([...profile.allowedAlleles.E_Extension].sort()).toEqual(['E/E', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1765, 'E/E': 0.8235 });
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.6336, 'A/At': 0.32, 'At/At': 0.04, 'A+/A': 0.0064 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.88, 'Rn/rn': 0.12 });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('pins the shade weights and offers a shade map for exactly the families the breed rolls (no dun key)', () => {
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['black', 'chocolate', 'dark', 'light', 'mahogany', 'standard'].sort(),
    );
    for (const weight of Object.values(profile.shadeBias['Seal Brown'])) {
      expect(weight).toBe(0.167);
    }
    expect(profile.shadeBias['Bay Roan']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Red Roan']).toEqual({ light: 0.45, standard: 0.35, dark: 0.2 });
    expect(profile.shadeBias['Seal Brown Roan']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only the named bay, seal brown, chestnut and roan coats, with no pattern flag', () => {
    const known = new Set([...roanNames, ...bayNames, ...sealNames, ...chestnutNames]);
    expect([...whole.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
    expect([...whole.flags]).toEqual([]);
    // The whole allowed genotype space, named once through the real namer.
    expect([...named.names].filter(coat => !known.has(coat))).toEqual([]);
    expect([...known].filter(coat => !named.names.has(coat) && !optionalNames.includes(coat))).toEqual([]);
    expect([...named.flags]).toEqual([]);
    expect(named.offList).toBe(0);
  });

  it('never rolls a dun coat, a Grulla or a black coat (no dun allele per Q-DESK-708, no black base), and Wild Bay only at its rare share', () => {
    for (const coat of dunNames) {
      expect([coat, whole.counts.has(coat), named.names.has(coat)]).toEqual([coat, false, false]);
    }
    near(['Wild Bay'], 0.4638, 0.1);
    expect([...named.names].filter(coat => /Dun|Grulla|Black$|Blue Roan/.test(coat) && !/Seal/.test(coat))).toEqual([]);
  });

  it('keeps the other loci closed: no dun, grey, cream, silver, champagne, pinto, leopard or white gene', () => {
    const open = ['E_Extension', 'A_Agouti', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A+/A', 'A+/A+', 'A+/At', 'A/A', 'A/At', 'At/At']);
  });

  it('rolls each family at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of familyTargets) {
      near(names, percent, tolerance);
    }
  });

  it('rolls 82.35 percent E/E and 12 percent roan carriers through the real generator', () => {
    const counts = {
      'E/E carriers': whole.genotypeCounts.fullExtension,
      'Roan carriers (Rn/rn)': whole.genotypeCounts.roan,
    };
    for (const { label, percent, tolerance } of genotypeTargets) {
      expect([label, Math.abs((counts[label] / whole.rolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, shades } of forcedStreams) {
      const result = forced.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(shades).sort());
      expect([...result.colorNames].sort()).toEqual(
        [...new Set(Object.values(shades).flatMap(shade => shade.names))]
          .filter(coat => result.colorNames.has(coat) || !optionalNames.includes(coat))
          .sort(),
      );
      for (const [key, { names }] of Object.entries(shades)) {
        const wanted = names.filter(coat => !optionalNames.includes(coat) || result.namesByShade.get(key).has(coat));
        expect([family, key, [...result.namesByShade.get(key)].sort()]).toEqual([family, key, [...wanted].sort()]);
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
    const namerNames = new Set();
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
                        namerNames.add(dilutedColorName(genotype, roanShows));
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
    expect([...namerNames].filter(coat => !checked.has(coat)).sort()).toEqual([]);
    expect([...checked].filter(coat => !namerNames.has(coat)).sort()).toEqual([]);
  });

  it('rolls the one seal brown modifier it does have by its own name, Seal Brown Roan, and never Seal Dun', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Roan']);
    expect(absentSealModifierNames).toHaveLength(32);
    near(['Seal Brown Roan'], 0.3953, 0.1);
    near(['Seal Dun'], 0, 0.0001);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(wholeRolls);
    const multiples = [
      ...familyTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
      ]),
      ...genotypeTargets.map(({ label, percent, tolerance }) => [
        label,
        tolerance / sampleDeviation(percent, whole.rolls),
      ]),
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
    for (const { tolerance } of [...familyTargets, ...genotypeTargets]) {
      expect(tolerance).toBeLessThanOrEqual(0.3);
    }
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it('keeps the hard-coded family and shade targets consistent: each family sums to its parts, roan to 12, all to 100', () => {
    const roanParts = familyTargets.slice(3, 6).reduce((sum, { percent }) => sum + percent, 0);
    expect(roanParts).toBeCloseTo(12, 3);
    const everyCoat = familyTargets
      .filter(({ label }) => label !== 'Roan (every name)')
      .reduce((sum, { percent }) => sum + percent, 0);
    expect(everyCoat).toBeCloseTo(100, 3);
    for (const stream of forcedStreams) {
      const parts = Object.values(stream.shades).reduce((sum, shade) => sum + shade.percent, 0);
      expect(Math.abs(parts - stream.familyPercent)).toBeLessThan(0.001);
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
