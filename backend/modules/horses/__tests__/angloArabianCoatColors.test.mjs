/**
 * Anglo-Arabian color corrections from Dot's audit (Equoria-bjt1q). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Tobiano to/to only, Cream n/n only, Grey 38% (g/g 0.62, G/g 0.30, G/G 0.08).
 * Evidence (registered Anglo-Arabian horses, Q-DESK-786 B counts a registered cross): a tested one-copy Tobiano main-book
 * horse (ANAA 2026 directory) and Tobiano and single-Cream offspring in a registered family (Gossett et al. 2025). Both
 * are occurrences of a known gene, not frequencies.
 * New contract:
 *   - Tobiano TO/to is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A.
 *   - Single Cream n/Cr is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A. The evidence is red-base
 *     (Palomino) offspring; the engine gives the gene to any base, so Buckskin, Smoky Black and Seal Buckskin also roll.
 *   - Grey moves ONE 5-point step down per Q-DESK-682 B (38% -> 33%: G/g 0.30 -> 0.26, G/G 0.08 -> 0.07, g/g 0.62 -> 0.67),
 *     in the direction of IFCE-record counts (Equisearch, roughly 10% Grey), never to a quoted number.
 * Not changed here: Roan (waits on Dot color research, Q-DESK-752/684), white markings (Q-DESK-683), Sabino 1, Dun,
 * Frame, Champagne, Silver, dominant white (the linked W35/W37 route already lives in the founder-provenance rule),
 * agouti, extension, shades. There is no Roan, no true Dun and no double Cream in this breed, so the Seal Brown Roan, Seal
 * Dun, Seal Brown Dunskin and double-Cream coats cannot roll; Seal Buckskin is the one Cream coat on the Seal Brown base.
 * Each tolerance is at least 4 standard deviations of the sampling error of its own seeded stream.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Anglo-Arabian.txt');
const locusRolls = 400000;
const fullRolls = 400000;
const forcedRolls = 500000;

describe('Anglo-Arabian Tobiano, single Cream and Grey step (Equoria-bjt1q)', () => {
  let profile;
  let parsedName;
  const grey = new Map();
  const tobiano = new Map();
  const cream = new Map();
  let fullGrey = 0;
  let fullTobiano = 0;
  let offList = 0;
  const forced = new Map();
  let forcedTobianoAll = true;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Anglo-Arabian.txt');
    profile = parsed.profile;
    parsedName = parsed.name;
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    const only = locus => ({
      ...profile,
      allowedAlleles: { [locus]: profile.allowedAlleles[locus] },
      alleleWeights: { [locus]: profile.alleleWeights[locus] },
    });

    let rng = seededRng(20261791);
    for (let i = 0; i < locusRolls; i++) {
      bump(grey, generateGenotype(only('G_Gray'), rng).G_Gray);
    }
    rng = seededRng(20261792);
    for (let i = 0; i < locusRolls; i++) {
      bump(tobiano, generateGenotype(only('TO_Tobiano'), rng).TO_Tobiano);
    }
    rng = seededRng(20261793);
    for (let i = 0; i < locusRolls; i++) {
      bump(cream, generateGenotype(only('Cr_Cream'), rng).Cr_Cream);
    }

    rng = seededRng(20261794);
    for (let i = 0; i < fullRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (phenotype.isGrey) {
        fullGrey++;
      }
      if (phenotype.hasTobiano) {
        fullTobiano++;
      }
    }

    // Forced single Cream on a non-grey coat: the small family checked within itself.
    rng = seededRng(20261795);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), Cr_Cream: 'n/Cr', G_Gray: 'g/g' };
      bump(forced, calculateBreedPhenotype(genotype, profile, rng).colorName);
    }

    // Forced TO/to: every such horse shows Tobiano.
    rng = seededRng(20261796);
    for (let i = 0; i < 20000; i++) {
      const genotype = { ...generateGenotype(profile, rng), TO_Tobiano: 'TO/to', G_Gray: 'g/g' };
      if (!calculateBreedPhenotype(genotype, profile, rng).hasTobiano) {
        forcedTobianoAll = false;
      }
    }
  }, 150000);

  const pct = (map, key, total) => ((map.get(key) ?? 0) / total) * 100;

  it('parses the Anglo-Arabian seed and rolls only genotypes it lists', () => {
    expect(parsedName).toBe('Anglo-Arabian');
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(offList).toBe(0);
  });

  it('stores the corrected weights exactly', () => {
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.67, 'G/g': 0.26, 'G/G': 0.07 });
  });

  it('rolls Grey one 5-point step down: 33 per cent in the family, each genotype at its weight', () => {
    expect(Math.abs(pct(grey, 'g/g', locusRolls) - 67)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/g', locusRolls) - 26)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/G', locusRolls) - 7)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/g', locusRolls) + pct(grey, 'G/G', locusRolls) - 33)).toBeLessThan(0.3);
  });

  it('shows the Grey family at 33 per cent of full-roll phenotypes', () => {
    expect(Math.abs((fullGrey / fullRolls) * 100 - 33)).toBeLessThan(0.3);
  });

  it('rolls Tobiano TO/to about 1 in 200 and shows it, never a double copy', () => {
    expect(Math.abs(pct(tobiano, 'TO/to', locusRolls) - 0.5)).toBeLessThan(0.06);
    expect(tobiano.get('TO/to')).toBeGreaterThan(0);
    expect(tobiano.has('TO/TO')).toBe(false);
    expect(Math.abs((fullTobiano / fullRolls) * 100 - 0.5)).toBeLessThan(0.06);
    expect(forcedTobianoAll).toBe(true);
  });

  it('rolls single Cream n/Cr about 1 in 200, never a double copy', () => {
    expect(Math.abs(pct(cream, 'n/Cr', locusRolls) - 0.5)).toBeLessThan(0.06);
    expect(cream.get('n/Cr')).toBeGreaterThan(0);
    expect(cream.has('Cr/Cr')).toBe(false);
  });

  it('single Cream shows only its four coats, each by name, shares within the Cream family', () => {
    expect([...forced.keys()].sort()).toEqual(['Classic Buckskin', 'Classic Palomino', 'Seal Buckskin', 'Smoky Black']);
    expect(Math.abs(pct(forced, 'Classic Palomino', forcedRolls) - 35)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Smoky Black', forcedRolls) - 18.2)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Classic Buckskin', forcedRolls) - 40.3)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Seal Buckskin', forcedRolls) - 6.5)).toBeLessThan(0.3);
  });

  it('documented cost: Roan, white markings, Sabino 1, Dun and the other genes are unchanged (Q-DESK-752, 683, 684)', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 });
    expect(profile.markingBias.face).toEqual({ none: 0.25, star: 0.28, strip: 0.18, blaze: 0.17, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });
});
