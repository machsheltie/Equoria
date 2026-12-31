/**
 * Arabo-Friesian coat colors (Equoria-23paf). The bead's targets, as shares of the whole
 * generated breed:
 *   Black 100%  Nonfading 77, Fading 23
 * Wild Bay has no shade (no low black-point evidence) and never rolls. The odds are the bead's
 * game estimates, never shown to players.
 * Representation: E_Extension allows only E/E and A_Agouti only a/a, so every starting horse is
 * black. A bred foal inherits only alleles of its parents, and neither an e nor an A allele is in
 * the breed's allowed list, so foals stay black as well. No chestnut, bay, cream, dun, gray, roan
 * or pinto allele is allowed.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Arabo-Friesian.txt');
const rolls = 100000;

const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Arabo-Friesian coat colors (Equoria-23paf)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Arabo-Friesian.txt'));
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

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only black coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls black for every horse, split nonfading 77 / fading 23', () => {
    near(blackNames, 100, 0.001);
    near(['Nonfading Black'], 77, 0.5);
    near(['Fading Black'], 23, 0.5);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay).toBeUndefined();
  });

  it('keeps the seed file to black: every locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      expect([locus, pairs.length]).toEqual([locus, 1]);
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    expect(Object.keys(profile.shadeBias)).toEqual(['Black']);
  });
});

/**
 * White markings (Equoria-7j4v4, owner-requested breed color audit). Old contract: face none 70 /
 * star 24 / strip 3 / snip 3 and marked legs coronet 55 / pastern 30 / sock 10 / stocking 5.
 * New contract: the studbook admits head white only above the eye line and leg white no higher than
 * 10 cm above the fetlock, so the face is none 76 / star 24 and a marked leg is coronet 65 /
 * pastern 35. A leg is marked 5% of the time and at most one leg is marked.
 */
describe('Arabo-Friesian white markings (Equoria-7j4v4)', () => {
  const faceCounts = new Map();
  const legCounts = new Map();
  let markedLegHorses = 0;
  let markedLegs = 0;
  let maxMarked = 0;

  beforeAll(() => {
    const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Arabo-Friesian.txt');
    const rng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const { faceMarking, legMarkings } = generateMarkings(profile, 'Nonfading Black', rng, null);
      faceCounts.set(faceMarking, (faceCounts.get(faceMarking) ?? 0) + 1);
      const marked = Object.values(legMarkings).filter(word => word !== 'none');
      markedLegs += marked.length;
      maxMarked = Math.max(maxMarked, marked.length);
      if (marked.length > 0) {
        markedLegHorses++;
      }
      for (const word of marked) {
        legCounts.set(word, (legCounts.get(word) ?? 0) + 1);
      }
    }
  });

  const faceShare = word => ((faceCounts.get(word) ?? 0) / rolls) * 100;
  const legShare = word => ((legCounts.get(word) ?? 0) / markedLegs) * 100;

  it('rolls only no face white or a star, never a strip, blaze or snip', () => {
    expect([...faceCounts.keys()].sort()).toEqual(['none', 'star']);
    expect(Math.abs(faceShare('none') - 76)).toBeLessThan(0.5);
    expect(Math.abs(faceShare('star') - 24)).toBeLessThan(0.5);
  });

  it('rolls only a coronet or pastern on a marked leg, never a sock or stocking', () => {
    expect([...legCounts.keys()].sort()).toEqual(['coronet', 'pastern']);
    expect(Math.abs(legShare('coronet') - 65)).toBeLessThan(1);
    expect(Math.abs(legShare('pastern') - 35)).toBeLessThan(1);
  });

  it('keeps one marked leg at most, on about 5% of horses', () => {
    expect(maxMarked).toBe(1);
    expect(Math.abs((markedLegHorses / rolls) * 100 - (1 - 0.95 ** 4) * 100)).toBeLessThan(0.5);
  });
});
// throwaway: run by name for Equoria-lvdh1
