/**
 * Menorquin horse founder colors and white markings (Equoria-27npk, Q-DESK-783 A). Targets are game estimates, never
 * shown to players.
 *
 * Old contract (seed on master): face none 0.55, star 0.22, strip 0.12, blaze 0.06, snip 0.05; per-leg chance 0.08, max two
 * legs; leg type weights coronet 0.45, pastern 0.30, sock 0.15, stocking 0.10.
 * New ruling: Dot's audit cites the Spanish MAPA 2025 program (sections 1.1 and 1.2): uniform Black is graded, only small
 * forehead marks and low leg white are permitted, and other coats are excluded on assessment. Our broad and high white (strip
 * and blaze on the face; sock and stocking on the legs) is larger than the breed's, so Q-DESK-783 A lowers it one small step,
 * 5 points on each. Exact allocation, chosen so the small marks the program permits (star, snip, coronet, pastern) stay put
 * on the face and only gain on the legs:
 *   face: none 0.55 -> 0.60 (+0.05), taken from strip 0.12 -> 0.09 (-0.03) and blaze 0.06 -> 0.04 (-0.02); star 0.22 and
 *         snip 0.05 are small marks and do not change. Blaze is the broadest mark, so it loses the larger share of its
 *         old weight (a third), strip the smaller (a quarter).
 *   legs: legsGeneralProbability stays 0.08 (already low; no cut), maxLegsMarked stays 2. Within the leg type weights,
 *         5 points move from the high marks to the low marks: sock 0.15 -> 0.12 (-0.03) and stocking 0.10 -> 0.08 (-0.02),
 *         given to coronet 0.45 -> 0.48 (+0.03) and pastern 0.30 -> 0.32 (+0.02) in the same proportion.
 * Coat colors are not changed: the E, A and D weights, shade weights and modifier prevalences are exactly as before.
 * Mallorquin's leg-white exclusion is NOT applied (the Menorquin program permits low leg white), and nothing is prohibited:
 * the audit also says registry art does not by itself show that recessive carriers cannot exist (Chestnut 3% stays).
 *
 * Colors by name (enumerated over all 18 E x A genotypes through the real namer; the D weights name nothing because only
 * nd alleles are allowed): Standard Chestnut 3%, Standard Bay 6.5184%, six Seal Brown shades (Standard, Dark, Light,
 * Black, Mahogany, Chocolate) 1.2416% together, and Nonfading Black and Fading Black 89.24% together split
 * 0.6 / 0.4 by the Black shade weights. No Grey, Cream, Dun, Roan, Silver, Champagne, pattern or white coat can roll.
 * Every share below is a hard-coded percent (of the whole breed, or of the family on a forced stream); never read from the
 * seed. Every shade check is capped at 0.15 points, every family check at 0.3, each at 4.2 sampling deviations of its own
 * share. A Black shade on the whole-breed stream would be only 3.0 deviations at the 0.15 cap on 1.0M rolls, so the two
 * Black names are checked within the family on a 2.0M forced stream of the engine's own shade roll, and a lockstep of
 * 30,000 real horses (loci forced to E/E, a/a, named by the real namer) proves that stream is the namer's own.
 *
 * Coverage table (every family with a shadeBias entry in the seed, Black and Seal Brown, listed by script; rolls;
 * tolerances in points; "worst other" is the largest deviation in sampling deviations over six other seeds, offsets 11..66
 * added to every seed, and offset 0, against 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                      tolerance       sd multiple  worst other
 *   Black               89.2400%       whole-breed family (1.0M)           0.1302          4.20         1.88 (all families)
 *                                      forced, 2 names within family (2.0M) 0.1454         4.20         1.27 (all seeds)
 *   Seal Brown           1.2416%       whole-breed shade, 7 names (1.0M)   0.0183          4.20         2.56 (all shades)
 *                                      whole-breed family (1.0M)           0.0486          4.20         1.88 (all families)
 *   (no shadeBias entry) Chestnut 3.0000% and Bay 6.5184%: one name each, whole-breed family check (0.0716 / 0.1035).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 3%, E/e 30%, E/E 67%, a/a 92%.
 * Families under 5% of founders (Chestnut, Seal Brown) are checked on the whole-breed stream, where their tolerance is
 * tight enough (at least 4.2 sd at under 0.15 points); only Black needs the forced stream.
 * Seeds: whole-breed 20261371, forced 20261372 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: the real breed's white frequency is unpublished; one step is the most the audit's evidence supports
 * (Q-DESK-783 A), so broad and high white may still be commoner than the breed's; later steps await Stacey.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Menorquín horse.txt');
const tolerance = 0.003;
const wholeRolls = 1000000;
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
const wholeSeed = 20261371;
const blackNameOfShade = { standard: 'Nonfading Black', faded: 'Fading Black' };
const blackStream = {
  family: 'Black',
  seed: 20261372,
  loci: { E_Extension: 'E/E', A_Agouti: 'a/a' },
  shares: { standard: 60, faded: 40 },
  names: ['Nonfading Black', 'Fading Black'],
};
// Percent of the whole breed, hard-coded (Seal Brown 1.2416 / 7 = 0.177371 each).
const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
// Equoria-j6cg4: Chestnut 3 is split 29/32/11/7/21; Bay 6.5184 less Wild Bay 0.0582 is 6.4602, split 49/9/12/9/16/5.
const shadeTargets = [
  { names: ['Standard Chestnut'], percent: 0.87 },
  { names: ['Red Chestnut'], percent: 0.96 },
  { names: ['Light Chestnut'], percent: 0.33 },
  { names: ['Golden Chestnut'], percent: 0.21 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.63 },
  { names: ['Standard Bay'], percent: 3.1655 },
  { names: ['Golden Bay'], percent: 0.5814 },
  { names: ['Blood Bay'], percent: 0.7752 },
  { names: ['Copper Bay'], percent: 0.5814 },
  { names: ['Mahogany Bay'], percent: 1.0336 },
  { names: ['Honey Bay'], percent: 0.323 },
  { names: ['Wild Bay'], percent: 0.0582 },
  ...sealNames.map(name => ({ names: [name], percent: 0.2069 })),
];
const familyShareTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 3 },
  { label: 'Bay', names: bayNames, percent: 6.5184 },
  { label: 'Seal Brown', names: sealNames, percent: 1.2416 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 89.24 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 3 },
  { label: 'Chestnut carrier E/e', percent: 30 },
  { label: 'No Chestnut gene E/E', percent: 67 },
  { label: 'Agouti a/a', percent: 92 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no
// gene for any of them (no Dun, Roan, Cream, Pearl, Champagne, Silver, Snowdrop, Sunshine or Mushroom). The lockstep test below
// enumerates the namer, so a name added to or dropped from it fails here until this list is updated.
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
const knownNames = new Set([...shadeTargets.flatMap(target => target.names), ...blackStream.names]);

describe('Menorquin horse coat colors and white markings (Equoria-27npk)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0 };
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Menorquín horse.txt'));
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
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const { family, seed, loci } = blackStream;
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
      if (phenotype.shade !== 'standard' || phenotype.colorName !== blackNameOfShade[shade]) {
        mismatches++;
      }
    }
    forced = { colorNames: [...colorNames].sort(), tallies, mismatches };
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Menorquín horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Menorquín horse');
    expect(offList).toBe(0);
  });

  it('keeps the coat weights, shade weights and modifiers exactly as the seed states them (colors do not change)', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.03, 'E/e': 0.3, 'E/E': 0.67 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.92,
      'A/a': 0.0475,
      'A/A': 0.0127,
      'A/At': 0.0064,
      'At/At': 0.0008,
      'At/a': 0.012,
      'A+/A': 0.0001,
      'A+/a': 0.0005,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const locus of ['Cr_Cream', 'G_Gray', 'Rn_Roan', 'Z_Silver', 'Ch_Champagne']) {
      expect(Object.values(profile.alleleWeights[locus])).toEqual([1]);
    }
    // W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test).
    // Old contract: w/w 1. New contract: W20/w on 1 in 200 founders; it only adds white to the markings.
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.6, faded: 0.4 });
    expect(profile.shadeBias['Seal Brown']).toEqual(
      Object.fromEntries(['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(key => [key, 0.167])),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0, pangare: 0.03, rabicano: 0.03 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 557, status: 'derived' });
  });

  it('holds the white markings at the Q-DESK-783 A step: small white stays, nothing is prohibited', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.22, strip: 0.09, blaze: 0.04, snip: 0.05 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.08);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.48,
      pastern: 0.32,
      sock: 0.12,
      stocking: 0.08,
    });
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.maxLegsMarked).toBe(2);
  });

  it('moves each white group exactly 5 points: broad face marks and high leg marks down, small marks kept or raised', () => {
    // Old: face none 0.55 strip 0.12 blaze 0.06 star 0.22 snip 0.05; legs coronet 0.45 pastern 0.30 sock 0.15 stocking 0.10.
    const { face, legSpecificProbabilities: legs } = profile.markingBias;
    expect(0.12 + 0.06 - (face.strip + face.blaze)).toBeCloseTo(0.05, 12);
    expect(face.none - 0.55).toBeCloseTo(0.05, 12);
    expect(face.star).toBe(0.22);
    expect(face.snip).toBe(0.05);
    expect(0.15 + 0.1 - (legs.sock + legs.stocking)).toBeCloseTo(0.05, 12);
    expect(legs.coronet + legs.pastern - 0.75).toBeCloseTo(0.05, 12);
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Agouti a/a': genotypeCounts['a/a'],
    })[label] / wholeRolls;

  it('rolls the Extension and Agouti genotypes where they were (colors unchanged)', () => {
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

  it('rolls every Chestnut, Bay and Seal Brown name within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('names every Black horse of the real generator and namer as the direct shade roll does, and rolls both Black shades within 0.15 points on a forced stream', () => {
    expect(forced.colorNames).toEqual([...blackStream.names].sort());
    expect(forced.mismatches).toBe(0);
    expect([...forced.tallies.keys()].sort()).toEqual(Object.keys(blackStream.shares).sort());
    for (const [key, percent] of Object.entries(blackStream.shares)) {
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
      ...Object.entries(blackStream.shares).map(([key, percent]) => [
        `Black ${key}`,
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

  it('never rolls Grey, Dun, Roan or Cream coats', () => {
    const unwanted = [...shadeCounts.keys()].filter(name =>
      /Grey|Dun|Roan|Grulla|Cream|Cremello|Palomino|Buckskin/.test(name),
    );
    expect(unwanted).toEqual([]);
  });
});
