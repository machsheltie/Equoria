/**
 * Sorraia founder colors (Equoria-ze3fx, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.05, E/e 0.35, E/E 0.60, so 5% of founders were visible Red Dun (Chestnut base with
 * Dun), 52.25% Grulla, 34.96% Bay Dun and 7.79% Seal Dun (A_Agouti a/a 0.55, A/a 0.32, A/A 0.032, A/At 0.016, At/At 0.002, At/a 0.08).
 * Evidence: the Portuguese origin standard and the pedigree study describe yellow to mouse Dun with dark points; the Kjollerstrom
 * dissertation (chapter 2, pp. 55-56) records 40 selected stallions in two historic cohorts, all mouse, dark mouse or yellow Dun, none
 * Red Dun. That does not prove the e allele is absent, so it stays hidden in carriers (E/e 0.35) and e/e stays an allowed pair.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, ONE 5-point step: Red Dun 5 -> 0 (e/e 0.05 -> 0), the
 * freed 5 points to E/E (0.60 -> 0.65). The Dun-on-black and Dun-on-bay colours rise by less than one step each: Grulla 52.25 -> 55,
 * Bay Dun 34.96 -> 36.80, Seal Dun 7.79 -> 8.20. Agouti, Dun, markings, modifiers, shade maps, ratings and temperaments are unchanged.
 * Existing horses keep their coats.
 *
 * Colors by name (the engine names them): Grulla (five shades: light, standard, mouse, slate, dark), Bay Dun (light, standard, dark),
 * Seal Dun (the one Seal Brown modifier this profile can roll; the engine gives it one shade). The profile has no Cream, Silver,
 * Champagne, Pearl, Mushroom, Roan, Grey or pattern gene (nd1 and nd2 are not Dun, and every founder carries a true Dun D allele), so
 * Red Dun, every seal brown modifier name the namer has but Seal Dun (sealBrownModifierNames.mjs) and every other modifier or
 * Roan or Grey name have their own never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed, enumerated from the E, A and D genotype weights and the shade maps (each
 * Grulla shade 1/5 of Grulla, Bay Dun 0.3/0.4/0.3), never read from the seed under test. Every tolerance is 4.2 sampling deviations of
 * its own share, capped at 0.15 points for a shade or name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The E weight
 * map is also pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family; shares of the whole breed; one whole-breed stream of 1,000,000 real-generator rolls, seed 20261801;
 * no family is under 5%, so no forced-loci stream is needed; "worst" is the largest deviation in sampling deviations over the
 * committed seed and six more, offsets 11, 22, 33, 44, 55 and 66 added to the seed, against a limit of 4.2; measured by script):
 *   family / check                          founder share   stream (rolls 1.0M)        tolerance  sd multiple  worst
 *   Grulla, light/standard/mouse/slate/dark    each 11.0000%   names+shades               0.1314     4.20         1.12-2.28
 *   Grulla, whole family                       55.0000%        family                     0.2089     4.20         2.27
 *   Bay Dun, light / dark                      11.0400% each   names+shades               0.1316     4.20         1.05-1.65
 *   Bay Dun, standard                          14.7200%        names+shades               0.1488     4.20         1.28
 *   Bay Dun, whole family                      36.8000%        family                     0.2025     4.20         2.54
 *   Seal Dun (modifier on the seal brown base) 8.2000%         names+shades and family    0.1152     4.20         2.32
 *   Genotype E/e, E/E                          35% / 65%       genotype                   0.3        6.29         1.77
 *   Genotype a/a                               55%             genotype                   0.3        6.03         2.27
 *   Genotype D/D, D/nd1, D/nd2                 30 / 45 / 25%   genotype                   0.3        6.55 / 6.03 / 6.93 2.11 / 1.38 / 2.41
 * Largest deviation over all seven seeds and every check: 2.54 sampling deviations (Bay Dun family). Seeds: whole-breed 20261801, fixed before
 * any run; the six offset seeds are a scratch sweep, not committed.
 *
 * Documented cost (constants only, Q-DESK-682 B): the sources give no percentage, so no gap to a target exists; Grulla (mouse) is still
 * only 55% against a Dun palette that is entirely mouse or yellow, and yellow Dun against mouse Dun is left for later steps and for Dot's
 * research. White markings, the A weights and the Dun dosage are not moved (no figure, Q-DESK-783).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: Seal Dun rolled one shade and
 * only plain A pairs made Bay Dun. New contract: Seal Dun rolls light, standard and dark, and the rare Wild Bay pairs (A+) are
 * counted with the plain pair they came from. Color family totals are unchanged.
 *
 * Owner rulings 2026-12-30 (Equoria-dklvd.2, Q-DESK-1327 and chat-1230-no-foal-only-colors; authorise changing this test). Old
 * contract: no new horse is e/e, so Red Dun came in foals only. New contract: e/e 0.005 and E/e 0.345, so 0.5% of new horses are
 * Red Dun and every other color has 0.995 of its share; no foal may have a pair without Dun. The coverage table above was
 * measured with the weights before this change; its shares and worst deviations were not measured again.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sorraia.txt');
const tolerance = 0.003;
const rolls = 1000000;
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

// Seal brown modifier names this breed's own seed genes can roll (D_Dun). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun'];
// Every name the namer gives a Red Dun, Seal Brown modifier, Cream, Silver, Pearl, Mushroom, Champagne, Roan, Grey, white or pattern coat
// that this profile cannot roll: it has no gene for them.
const neverRollNames = [
  'Red Dun Roan',
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Sable',
  'Seal Dun Roan',
  'Bay Dun Roan',
  'Grulla Roan',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Silver Bay',
  'Brindle',
  'Dapple Grey',
  'Red Roan',
  'Standard Seal Brown',
  'Red Chestnut',
];
// Equoria-ze3fx: percent of the whole breed, hard-coded (enumerated from the weights, see the header).
const shadeTargets = [
  { key: 'Grulla|light', percent: 10.945 },
  { key: 'Grulla|standard', percent: 10.945 },
  { key: 'Grulla|mouse', percent: 10.945 },
  { key: 'Grulla|slate', percent: 10.945 },
  { key: 'Grulla|dark', percent: 10.945 },
  { key: 'Bay Dun|light', percent: 10.9848 },
  { key: 'Bay Dun|standard', percent: 14.6464 },
  { key: 'Bay Dun|dark', percent: 10.9848 },
  { key: 'Seal Dun|light', percent: 2.4477 },
  { key: 'Seal Dun|standard', percent: 3.2636 },
  { key: 'Seal Dun|dark', percent: 2.4477 },
  { key: 'Red Dun|light', percent: 0.2 },
  { key: 'Red Dun|standard', percent: 0.15 },
  { key: 'Red Dun|dark', percent: 0.15 },
];
const familyTargets = [
  { label: 'Grulla', prefix: 'Grulla|', percent: 54.725 },
  { label: 'Bay Dun', prefix: 'Bay Dun|', percent: 36.616 },
  { label: 'Seal Dun', prefix: 'Seal Dun|', percent: 8.159 },
  { label: 'Red Dun', prefix: 'Red Dun|', percent: 0.5 },
];
const genotypeTargets = [
  { label: 'Hidden Chestnut carriers (E/e)', percent: 34.5 },
  { label: 'Homozygous Extension (E/E)', percent: 65 },
  { label: 'Black (a/a)', percent: 55 },
  { label: 'Dun D/D', percent: 30 },
  { label: 'Dun D/nd1', percent: 45 },
  { label: 'Dun D/nd2', percent: 25 },
];

describe('Sorraia coat colors (Equoria-ze3fx)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sorraia.txt'));
    const rng = seededRng(20261801);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`E:${genotype.E_Extension}`);
      bump(`A:${genotype.A_Agouti === 'a/a' ? 'black' : 'other'}`);
      bump(`D:${genotype.D_Dun}`);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      const key = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(key, (shadeCounts.get(key) ?? 0) + 1);
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Sorraia, and only listed genotypes roll', () => {
    expect(breedName).toBe('Sorraia');
    expect(offList).toBe(0);
  });

  it('has Red Dun very rarely, keeps the hidden e in carriers, forbids every pair without Dun, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.345, 'E/E': 0.65 });
    expect(profile.disallowedCombinations).toEqual({ D_Dun: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'] });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.3168,
      'A/A': 0.0317,
      'A/At': 0.016,
      'At/At': 0.002,
      'At/a': 0.08,
      'A+/A': 0.0003,
      'A+/a': 0.0032,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.45, 'D/nd2': 0.25, 'D/D': 0.3 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'D/nd2', 'D/D']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: the e/e founders are the Red Duns, near 0.5% and not the old 5% or none', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.05);
    expect(shadeCounts.size).toBeGreaterThan(0);
    const redDun = [...shadeCounts].filter(([key]) => key.startsWith('Red Dun')).reduce((sum, [, n]) => sum + n, 0);
    expect(redDun).toBe(genotypeCounts['E:e/e']);
    expect(Math.abs((redDun / rolls) * 100 - 0.5)).toBeLessThan(shareTolerance(0.5, rolls, shadeCap));
  });

  it('moves each colour at most one 5-point step from the old contract (5 Red Dun, 52.25 Grulla, 34.96 Bay Dun, 7.79 Seal Dun), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step per colour, never to a quoted number. The shares are computed from the
    // seed's own E and A weight maps; the old contract is the literal set the seed held on master.
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const visibleExtension = 1 - e['e/e'];
    const shares = {
      'Red Dun': e['e/e'] * 100,
      Grulla: visibleExtension * a['a/a'] * 100,
      // A Wild Bay pair (A+) counts with the plain pair it came from.
      'Bay Dun': visibleExtension * (a['A/a'] + a['A+/a'] + a['A/A'] + a['A+/A'] + a['A/At']) * 100,
      'Seal Dun': visibleExtension * (a['At/At'] + a['At/a']) * 100,
    };
    const before = { 'Red Dun': 5, Grulla: 52.25, 'Bay Dun': 34.96, 'Seal Dun': 7.79 };
    expect(shares['Red Dun'] - before['Red Dun']).toBeCloseTo(-4.5, 6);
    for (const colour of Object.keys(before)) {
      expect([colour, Math.abs(shares[colour] - before[colour]) <= 5.001]).toEqual([colour, true]);
    }
    expect(shares.Grulla).toBeCloseTo(54.725, 6);
    expect(shares['Bay Dun']).toBeCloseTo(36.616, 6);
    expect(shares['Seal Dun']).toBeCloseTo(8.159, 6);
    // The e allele is mostly hidden: carriers are 34.5%.
    expect(e['E/e']).toBe(0.345);
  });

  const shareOfKeys = keys => keys.reduce((sum, key) => sum + (shadeCounts.get(key) ?? 0), 0) / rolls;
  const near = (label, keys, percent, cap) =>
    expect([label, Math.abs(shareOfKeys(keys) * 100 - percent) < shareTolerance(percent, rolls, cap)]).toEqual([
      label,
      true,
    ]);

  it('rolls only the named coats: Grulla, Bay Dun, Seal Dun and Red Dun', () => {
    const known = new Set(shadeTargets.map(target => target.key));
    expect([...shadeCounts.keys()].filter(key => !known.has(key))).toEqual([]);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { key, percent } of shadeTargets) {
      near(key, [key], percent, shadeCap);
    }
  });

  it('rolls each Dun family within its tolerance (Grulla, Bay Dun, Seal Dun, Red Dun; cap 0.3 points)', () => {
    for (const { label, prefix, percent } of familyTargets) {
      near(
        label,
        shadeTargets.filter(target => target.key.startsWith(prefix)).map(target => target.key),
        percent,
        familyCap,
      );
    }
  });

  it('rolls Seal Dun, the Seal Brown base with Dun, by its own name (the one modifier on the seal brown base)', () => {
    expect(shadeCounts.get('Seal Dun|standard') > 0).toBe(true);
  });

  it('rolls the genotype shares within 0.3 points of the hard-coded shares', () => {
    const counts = {
      'Hidden Chestnut carriers (E/e)': genotypeCounts['E:E/e'],
      'Homozygous Extension (E/E)': genotypeCounts['E:E/E'],
      'Black (a/a)': genotypeCounts['A:black'],
      'Dun D/D': genotypeCounts['D:D/D'],
      'Dun D/nd1': genotypeCounts['D:D/nd1'],
      'Dun D/nd2': genotypeCounts['D:D/nd2'],
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / rolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ key, percent }) => [key, deviationsInTolerance(percent, rolls, shadeCap)]),
      ...genotypeTargets.map(({ label, percent }) => [label, (tolerance * 100) / sampleDeviation(percent, rolls)]),
      ...familyTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, rolls, familyCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no gene for it in this profile)', name => {
    const rolled = [...shadeCounts.keys()].some(key => key.split('|')[0] === name);
    expect([name, rolled]).toEqual([name, false]);
  });

  it('leaves markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.9, star: 0.06, strip: 0.02, blaze: 0, snip: 0.02 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.04);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.04, pangare: 0.1, rabicano: 0.04 });
  });
});
