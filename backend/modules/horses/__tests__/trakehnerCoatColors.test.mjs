/**
 * Trakehner coat colors (Equoria-t2dff, Q-DESK-681 A, Q-DESK-665 A). Game estimates, never observations, never shown to players.
 * Old contract: Splash White n/n only (no splash among starting horses).
 * New contract: one copy Splash White 1 (SW1/n) at 0.005 of founders. Hauswirth 2012 Table 2 and OMIA 000214 record SW1 in typed
 * Trakehners: a known gene in a few registered horses, no breed-wide rate, so about 1 in 200 founders; never SW1/SW1 at the start.
 * Splash is a pattern flag over any coat, so it never changes the coat name shares. Everything else is unchanged: e/e 0.28, E/e 0.45,
 * E/E 0.27; a/a 0.2, A/a 0.384, A/A 0.2048, A/At 0.1024, At/At 0.0128, At/a 0.096; Gray G/g 0.1; no cream, silver, champagne,
 * roan, tobiano, frame, sabino or leopard; nd1/nd2 is not dun. Breeding keeps any non-lethal genotype whose alleles both belong to
 * the breed, so two splash carriers can foal an SW1/SW1; this test covers starting horses only.
 *
 * Whole-breed shares (percent), solved by hand from the seed weights (never read from the seed under test):
 *   Gray 10 | the other 90 percent splits E then A:
 *   Chestnut 25.2 (Light .3, Red .4, Dark+Liver .3) | Bay 44.79 (Standard .4, Golden .3, Mahogany .3) |
 *   Seal Brown 7.05 (six shades, one sixth each) | Black 12.96 (Nonfading .5, Fading .5) | splash carriers 0.5 of all founders.
 * Coverage table (family, founder share, stream, rolls, tolerance, measured sd multiple at the measured stream):
 *   Gray 10 whole 1,000,000 0.25 (sd 0.030, 8.3) | Chestnut 25.2 whole 1,000,000 0.25 (sd 0.044, 5.7)
 *   Bay 44.79 whole 1,000,000 0.25 (sd 0.050, 5.0) | Seal Brown 7.05 whole 1,000,000 0.25 (sd 0.026, 9.6)
 *   Black 12.96 whole 1,000,000 0.25 (sd 0.034, 7.4) | every shade 0.15 (sd <= 0.038, >= 3.9)
 *   Splash carriers 0.5 whole 1,000,000 0.05 (sd 0.0071, 7.0; halving or doubling the weight fails)
 *   Coats of the splash carriers (same shares as the whole breed) forced-splash stream 40,000 1.0 (sd <= 0.25, >= 4.0).
 * Phenotype rolls use a seeded stream of their own, never the genotype stream. Drives the real generator and color engine.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1286 and Q-DESK-1088 A; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: one copy .005 and never two. New contract: one copy .004 and two .001, so two splash genes are sold too. Carriers
 * stay .5 percent.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const file = new URL('../../../data/breeds/Trakehner.txt', import.meta.url);
// Equoria-j6cg4: 1,250,000 rolls, not 1,000,000. The tolerances are unchanged and hold four sampling deviations.
const rolls = 1250000;
const splashRolls = 40000;

const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Hard-coded targets in percent of all founders (see the header).
const targets = { gray: 10, chestnut: 25.2, bay: 44.79, sealBrown: 7.05, black: 12.96 };
const sealBrownShadeTarget = 7.05 / 6;

describe('Trakehner coat colors (Equoria-t2dff)', () => {
  let profile;
  let breedName;
  const counts = new Map();
  const flags = new Set();
  let splashCarriers = 0;
  let splashHomozygous = 0;
  const wrongNames = new Set();
  const wrongSplash = new Set();
  const splashStream = new Map();
  let splashStreamFlagged = 0;

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Trakehner.txt'));
    const rng = seededRng(20261231);
    const phenotypeRng = seededRng(20261232);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const copies = genotype.SW_SplashWhite.split('/').filter(allele => allele === 'SW1').length;
      splashCarriers += copies > 0 ? 1 : 0;
      splashHomozygous += copies > 1 ? 1 : 0;
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
      if (phenotype.hasSplash !== copies > 0) {
        wrongSplash.add(`${genotype.SW_SplashWhite}: ${phenotype.hasSplash}`);
      }
      for (const flag of ['isWhite', 'hasFrameOvero', 'hasSabino', 'isBrindle', 'hasTobiano', 'isAppaloosa']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }

    // Forced-splash stream: the seed's real profile with only the splash weights replaced, so every other weight is the seed's.
    const forced = { ...profile, alleleWeights: { ...profile.alleleWeights, SW_SplashWhite: { 'SW1/n': 1 } } };
    const forcedRng = seededRng(20261233);
    const forcedPhenotypeRng = seededRng(20261234);
    for (let i = 0; i < splashRolls; i++) {
      const genotype = generateGenotype(forced, forcedRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, forcedPhenotypeRng);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
      splashStreamFlagged += phenotype.hasSplash ? 1 : 0;
      const key = phenotype.colorName.endsWith('Grey') ? 'gray' : phenotype.colorName;
      splashStream.set(key, (splashStream.get(key) ?? 0) + 1);
    }
  }, 240000);

  const percent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const grayPercent = () =>
    ([...counts.keys()].filter(name => name.endsWith('Grey')).reduce((sum, name) => sum + counts.get(name), 0) /
      rolls) *
    100;
  const streamPercent = names =>
    (names.reduce((sum, name) => sum + (splashStream.get(name) ?? 0), 0) / splashRolls) * 100;
  const within = (value, target, tolerance) =>
    expect([value, Math.abs(value - target) < tolerance]).toEqual([value, true]);

  it('parses as the Trakehner seed', () => {
    expect(breedName).toBe('Trakehner');
  });

  it('seeds Splash White 1 with one copy at 0.004 and two at 0.001, and nothing else new', () => {
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });

  it('rolls splash in about 1 in 200 founders: one copy at 0.4 percent and two at 0.1', () => {
    within((splashCarriers / rolls) * 100, 0.5, 0.05);
    // 4.2 sampling deviations of each share or more.
    within(((splashCarriers - splashHomozygous) / rolls) * 100, 0.4, 0.024);
    within((splashHomozygous / rolls) * 100, 0.1, 0.012);
  });

  it('gives every horse a name, and the splash pattern or none, that fits its own genes', () => {
    expect([...wrongNames]).toEqual([]);
    expect([...wrongSplash]).toEqual([]);
  });

  it('rolls no other pattern flag, and no dun or cream coat among starting horses', () => {
    expect([...flags]).toEqual([]);
    const known = new Set([...chestnutNames, ...bayNames, ...sealBrownNames, ...blackNames]);
    const unknown = [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'));
    expect(unknown).toEqual([]);
  });

  it('rolls gray 10, chestnut 25.2, bay 44.79, seal brown 7.05 and black 12.96 of the whole breed', () => {
    within(grayPercent(), targets.gray, 0.25);
    within(percent(chestnutNames), targets.chestnut, 0.25);
    within(percent(bayNames), targets.bay, 0.25);
    within(percent(sealBrownNames), targets.sealBrown, 0.25);
    within(percent(blackNames), targets.black, 0.25);
  });

  it('rolls every shade at its weight: chestnut, bay and black shades within 0.15 points of the whole breed', () => {
    within(percent(['Standard Chestnut']), 7.308, 0.15);
    within(percent(['Red Chestnut']), 8.064, 0.15);
    within(percent(['Light Chestnut']), 2.772, 0.15);
    within(percent(['Golden Chestnut']), 1.764, 0.15);
    within(percent(['Dark Chestnut', 'Liver Chestnut']), 5.292, 0.15);
    within(percent(['Standard Bay']), 21.763, 0.15);
    within(percent(['Golden Bay']), 3.997, 0.15);
    within(percent(['Mahogany Bay']), 7.106, 0.15);
    within(percent(['Blood Bay']), 5.33, 0.15);
    within(percent(['Copper Bay']), 3.997, 0.15);
    within(percent(['Honey Bay']), 2.221, 0.15);
    within(percent(['Wild Bay']), 0.376, 0.05);
    within(percent(['Nonfading Black']), 6.48, 0.15);
    within(percent(['Fading Black']), 6.48, 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of seal brown', () => {
    for (const name of sealBrownNames) {
      within(percent([name]), sealBrownShadeTarget, 0.15);
    }
  });

  it('splash carriers carry the pattern on every coat at the same base-color shares (forced stream)', () => {
    expect(splashStreamFlagged).toBe(splashRolls);
    const grayShare = ((splashStream.get('gray') ?? 0) / splashRolls) * 100;
    within(grayShare, targets.gray, 1.0);
    within(streamPercent(chestnutNames), targets.chestnut, 1.0);
    within(streamPercent(bayNames), targets.bay, 1.0);
    within(streamPercent(sealBrownNames), targets.sealBrown, 1.0);
    within(streamPercent(blackNames), targets.black, 1.0);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
