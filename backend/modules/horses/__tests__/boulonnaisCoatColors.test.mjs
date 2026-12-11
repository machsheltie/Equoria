/**
 * Boulonnais coat colors (Equoria-z5q0t, Dot's color audit; the owner asked for the audit's
 * corrections). The breed standard accepts Grey (typical), Chestnut, Red Roan, Bay Roan and Bay
 * through Black, and refuses Pinto. Old contract: no roan at all among starting horses. New
 * contract: Rn/rn rolls at 0.10 of the non-gray horses, so roan is about 3.5 percent of the breed
 * and Grey stays predominant at 65 percent.
 *
 * Seal brown (Q-DESK-672: every breed that carries bay carries seal brown) counts inside the bay
 * share, and Seal Brown Roan inside Bay Roan.
 *
 * Representation, solved in order: gray first (G/g 0.50 + G/G 0.15 = 65 percent, gray hides roan and
 * the base coat), then roan (0.10 of the other 35 percent = 3.5 percent of the breed), then the E and
 * A loci give the black : bay : chestnut mix 38.5 : 31.5 : 30 of the remaining 31.5 percent, so
 * black 12.13, bay 9.92, chestnut 9.45 of the whole breed. Roan is named by its base coat: Bay Roan
 * on bay (Seal Brown Roan on seal brown), Red Roan on chestnut, and Blue Roan on black (the engine cannot keep roan off black, so
 * the audit's two named roans arrive with their black-based cousin). No true dun, cream, silver,
 * pinto or leopard. Breeding keeps any non-lethal genotype whose alleles both belong to the breed,
 * so two roan parents can foal an Rn/Rn roan; this test covers starting horses only.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a seeded
 * RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Boulonnais.txt');
const rolls = 100000;

describe('Boulonnais coat colors (Equoria-z5q0t)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Boulonnais.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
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
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const names = test => [...counts.keys()].filter(test);
  const share = list => list.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const isGray = name => name.endsWith('Grey');
  const isRoan = name => name.endsWith('Roan');
  const family = word => names(name => !isGray(name) && !isRoan(name) && name.includes(word));
  // The bay family: plain bay plus the seven seal brown shades (named Sealskin for one of them).
  const isBlack = name => !isGray(name) && !isRoan(name) && /Black/.test(name) && !/Seal/.test(name);
  const isBay = name => !isGray(name) && !isRoan(name) && /Bay|Seal/.test(name);
  const isBayRoan = name => name === 'Bay Roan' || name === 'Seal Brown Roan';
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (list, percent, tolerance) =>
    expect([list, Math.abs(share(list) * 100 - percent) < tolerance]).toEqual([list, true]);

  it('rolls Red Roan and Bay Roan, and no pattern or overlay flags', () => {
    expect(names(isRoan).sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
    expect([...flags]).toEqual([]);
  });

  it('rolls only grays, roans and plain bay, chestnut and black coats (no dun, cream, silver)', () => {
    const other = names(name => !isGray(name) && !isRoan(name));
    expect(other.filter(name => !/Bay|Chestnut|Black|Seal/.test(name))).toEqual([]);
    expect(other.filter(name => /Dun|Grulla|Cream|Palomino|Buckskin|Silver|Champagne|Pinto/.test(name))).toEqual([]);
  });

  it('keeps Grey predominant: 65 percent, far above every other family', () => {
    near(names(isGray), 65, 0.5);
    expect(share(names(isGray))).toBeGreaterThan(share(names(isBlack)) * 4);
  });

  it('rolls the roans at about 3.5 percent of the breed, split by base coat', () => {
    near(names(isRoan), 3.5, 0.2);
    near(names(isBayRoan), 1.1, 0.12);
    near(['Red Roan'], 1.05, 0.12);
    near(['Blue Roan'], 1.35, 0.12);
  });

  it('rolls the non-gray, non-roan families at 0.9 of their old shares: black 12.13, bay 9.92, chestnut 9.45', () => {
    near(names(isBlack), 12.13, 0.3);
    near(names(isBay), 9.92, 0.3);
    near(family('Chestnut'), 9.45, 0.3);
  });

  it('allows roan only as Rn/rn, and keeps every other locus off the new colors', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9, 'Rn/rn': 0.1 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
  });
});
