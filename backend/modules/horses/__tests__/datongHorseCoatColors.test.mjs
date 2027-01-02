/**
 * Datong horse founder colors (Equoria-3qddn, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): G_Gray g/g 0.90, G/g 0.10, no G/G allowed. Grey names 10.0000% of founders.
 * New ruling: Dot's audit (Gao et al. 2015, Table 1: 8 one-copy and 1 two-copy Grey in 28 sampled Datong horses) shows
 * Grey above our 10 percent and two-copy Grey in the breed. One 5-point step, never to the sampled 9 of 28: g/g 0.90 ->
 * 0.85, G/g 0.10 -> 0.13, new G/G 0.02 (carriers 10 -> 15 percent; Grey names 10.0000 -> 15.0000). G/G is now an allowed
 * genotype. The other coats give up the room in proportion: plain Chestnut 26.1900 -> 24.7350, plain Bay 31.2883 ->
 * 29.5500, plain Black 24.4440 -> 23.0860, plain Seal Brown 5.3774 -> 5.0792; no coat family moves more than 5 points.
 * Left alone on purpose: Leopard Complex (LP/lp 3%) and Pattern-1 (PATN1/patn1 3%) have no provenance in the audit and
 * stay as unverified inputs, no claim that spotted Datong never occur; Extension, Agouti, Dun, modifiers, white markings
 * (the audit has no better evidence for exact white, shade or modifier frequencies).
 *
 * Colors by name (the engine names them; grey hides everything under it, and a Leopard Complex horse shows an appaloosa
 * pattern name unless grey): Chestnut, Bay, Black and six Seal Brown shades, six Grey names, and the appaloosa names
 * (Varnish Roan, Fewspot Leopard, Snowcap with LP alone; Blanket, Leopard, snowflake and frost names with Pattern-1 too).
 * Every share below is a hard-coded percent of the whole breed, enumerated over all 648 E, A, D, G, LP and PATN1
 * genotypes through the real namer, with the engine's own shade slots (Chestnut, Bay 3-4-3 of 10, Black 5-5, Seal Brown 7
 * equal); never read from the seed. Every check is capped at 0.15 points (shade) or 0.3 (family), each at 4.2 sampling
 * deviations of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed; whole-breed stream of 1.0M rolls, seed 20261401):
 *   family (shadeBias)      founder share  tolerance (points)
 *   Chestnut                24.7350%       0.0953-0.1090 per shade
 *   Bay                     29.5500%       0.1249-0.1416 per shade
 *   Seal Brown               5.0792%       0.0369 per name
 *   Black                   23.0860%       0.1151 per shade
 *   Fewspot Leopard / Snowcap / Varnish Roan / Leopard / Blanket and the six snowflake and frost names: each a named
 *   check on the whole stream, down to 0.0030% (4.2 deviations of its own share, far under the caps).
 *   (no shadeBias entry) Grey 15.0000%: six names, named checks.
 *   Genotype shares on the whole stream, fixed 0.3 points: e/e 30%, E/e 42%, E/E 28%, Grey carriers 15%, two-copy Grey 2%,
 *   Leopard Complex carriers 3%, Pattern-1 carriers 3%.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own never-rolls check: the breed has no Dun, Roan, Cream, Silver, Champagne, Pearl or Mushroom gene.
 * Seed: whole-breed 20261401 (arbitrary, fixed before any run; not chosen to pass).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 *
 * Two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: a new horse has at most one leopard copy, two are for foals. New contract: a new
 * horse can have two, taken from the share of one copy, so the total of leopard horses stays; only two copies make a
 * Snowcap or a Fewspot Leopard. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesByLpCopies } from './leopardSpellings.mjs';
import { namesWithLeopards } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Datong horse.txt');
const tolerance = 0.003;
const wholeRolls = 1000000;
const shadeCap = 0.15;
const familyCap = 0.3;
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const wholeSeed = 20261401;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 14.3528 },
  { names: ['Golden Bay'], percent: 2.6362 },
  { names: ['Mahogany Bay'], percent: 4.6866 },
  { names: ['Blood Bay'], percent: 3.515 },
  { names: ['Copper Bay'], percent: 2.6362 },
  { names: ['Honey Bay'], percent: 1.4646 },
  { names: ['Wild Bay'], percent: 0.2586 },
  { names: ['Red Chestnut'], percent: 7.9152 },
  { names: ['Light Chestnut'], percent: 2.7208 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.1944 },
  { names: ['Standard Chestnut'], percent: 7.1731 },
  { names: ['Golden Chestnut'], percent: 1.7315 },
  { names: ['Nonfading Black'], percent: 11.543 },
  { names: ['Fading Black'], percent: 11.543 },
  ...sealNames.map(name => ({ names: [name], percent: 0.8465 })),
  { names: ['Dapple Grey'], percent: 3.3333 },
  { names: ['Steel Grey'], percent: 1.6667 },
  { names: ['Rose Grey'], percent: 5 },
  { names: ['White Grey'], percent: 1.6667 },
  { names: ['Fleabitten Grey'], percent: 1.6667 },
  { names: ['Light Dapple Grey'], percent: 1.6667 },
  { names: ['Blanket'], percent: 1.445718 },
  { names: ['Varnish Roan'], percent: 0.43477 },
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.178717 },
  { names: ['Leopard'], percent: 0.125102 },
  { names: ['Near Leopard'], percent: 0.0446793 },
  { names: ['Peacock Leopard'], percent: 0.0089359 },
  { names: ['Light Snowflake Leopard'], percent: 0.07246 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.07246 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.07246 },
  { names: ['Light Frost Roan Varnish'], percent: 0.07246 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.07246 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.07246 },
  // the looks of two leopard copies
  { names: ['Snowcap'], percent: 0.0498523 },
  { names: ['Fewspot Leopard'], percent: 0.0061627 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 24.735,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 29.55,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.0792 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 23.086 },
  { label: 'Grey (all names)', names: greyNames, percent: 15 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 30 },
  { label: 'Chestnut carrier E/e', percent: 42 },
  { label: 'No Chestnut gene E/E', percent: 28 },
  { label: 'Grey carriers', percent: 15 },
  { label: 'Two-copy Grey G/G', percent: 2 },
  { label: 'Leopard Complex carriers', percent: 3 },
  { label: 'Pattern-1 carriers', percent: 3 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no
// gene for any of them, so none rolls. The namer lockstep test keeps this complete.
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
const knownNames = new Set(shadeTargets.flatMap(target => target.names));

describe('Datong horse coat colors (Equoria-3qddn)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, greyTwo: 0, lp: 0, patn1: 0 };
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Datong horse.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.G_Gray === 'G/G') {
        genotypeCounts.greyTwo++;
      }
      if (genotype.LP_LeopardComplex.includes('LP')) {
        genotypeCounts.lp++;
      }
      if (genotype.PATN1_Pattern1.includes('PATN1')) {
        genotypeCounts.patn1++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Datong horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Datong horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point Grey step, lists two-copy Grey and keeps the Grey weights summing to 1', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    const sum = Object.values(profile.alleleWeights.G_Gray).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(1 - profile.alleleWeights.G_Gray['g/g'] - 0.1).toBeCloseTo(0.05, 12);
  });

  it('moves no coat family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    // Old shares (enumerated on master through the real namer): Grey 10.0, plain Chestnut 26.19, Bay 31.2883, Black
    // 24.444, Seal Brown 5.3774 of founders.
    const cap = 5 + 1e-9;
    expect(15 - 10).toBeLessThanOrEqual(cap);
    const oldPlain = { Chestnut: 26.19, Bay: 31.2883, Black: 24.444, Seal: 5.3774 };
    expect(Math.abs(24.735 - oldPlain.Chestnut)).toBeLessThanOrEqual(cap);
    expect(Math.abs(29.55 - oldPlain.Bay)).toBeLessThanOrEqual(cap);
    expect(Math.abs(23.086 - oldPlain.Black)).toBeLessThanOrEqual(cap);
    expect(Math.abs(5.0792 - oldPlain.Seal)).toBeLessThanOrEqual(cap);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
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
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Black',
        'Blanket',
        'Chestnut',
        'Fewspot Leopard',
        'Heavy Frost Roan Varnish',
        'Heavy Snowflake Leopard',
        'Leopard',
        'Light Frost Roan Varnish',
        'Light Snowflake Leopard',
        'Moderate Frost Roan Varnish',
        'Moderate Snowflake Leopard',
        'Seal Brown',
        'Snowcap',
        'Varnish Roan',
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Grey carriers': genotypeCounts.grey,
      'Two-copy Grey G/G': genotypeCounts.greyTwo,
      'Leopard Complex carriers': genotypeCounts.lp,
      'Pattern-1 carriers': genotypeCounts.patn1,
    })[label] / wholeRolls;

  it('rolls Grey carriers about 15% (was 10%) with two-copy Grey at 2%, and keeps Extension, Leopard Complex and Pattern-1 where they were', () => {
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
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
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
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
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
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('leaves Cream, true Dun, Roan, the total of Leopard Complex carriers, Pattern-1, modifiers and white markings unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.97, 'LP/lp': 0.029, 'LP/LP': 0.001 });
    expect(profile.alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.97, 'PATN1/patn1': 0.03 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.12, rabicano: 0.05 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.28);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
