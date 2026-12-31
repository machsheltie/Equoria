/**
 * Esperia Pony coat colors (Equoria-kejse). The bead's targets, as shares of the whole
 * generated breed:
 *   Black 100%  Nonfading Black 77, Fading Black 23
 * The published standard requires an even black coat; the 100% models the registration
 * phenotype, not proven allele fixation. Wild Bay has no shade (no low black-point evidence) and
 * never rolls. The odds are the bead's game estimates, never shown to players.
 * Representation: E_Extension allows only E/E and A_Agouti only a/a, so every starting horse is
 * black. The breed has no bay, so no At (seal brown) allele is weighted and there is no seal
 * brown base for a modifier to sit on. No chestnut, cream, dun, gray, roan or pinto allele is
 * allowed either.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. The shade split has its own seeded stream with more rolls than the other checks, so its
 * tolerance (0.15 points) comes from the fit, not from luck.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Esperia Pony.txt');
const rolls = 100000;
const shadeRolls = 300000;

const blackNames = ['Nonfading Black', 'Fading Black'];
// Targets of Equoria-kejse, hard-coded (never computed from the seed).
const nonfadingTarget = 77;
const fadingTarget = 23;
const shadeTolerance = 0.15;

const rollColors = (profile, seed, count) => {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < count; i++) {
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
  return { counts, flags };
};

describe('Esperia Pony coat colors (Equoria-kejse)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Esperia Pony.txt'));
    family = rollColors(profile, 20261214, rolls);
    shades = rollColors(profile, 20261215, shadeRolls);
  });

  const share = (counts, count, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / count;
  const near = (counts, count, names, percent, tolerance) =>
    expect([names, Math.abs(share(counts, count, names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only black coats, and no pattern or overlay flags', () => {
    expect([...family.counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
    expect([...family.flags]).toEqual([]);
    expect([...shades.counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
  });

  it('rolls black for every horse (no seal brown, bay, chestnut or any other family)', () => {
    near(family.counts, rolls, blackNames, 100, 0.001);
    for (const name of family.counts.keys()) {
      expect(name).not.toMatch(/Seal|Bay|Chestnut|Roan|Dun|Gray|Palomino|Buckskin/);
    }
  });

  it('splits black Nonfading 77 / Fading 23 within 0.15 points on its own seeded stream', () => {
    near(shades.counts, shadeRolls, ['Nonfading Black'], nonfadingTarget, shadeTolerance);
    near(shades.counts, shadeRolls, ['Fading Black'], fadingTarget, shadeTolerance);
  });

  it('keeps each shade tolerance well below the shift a 0.05 change of its weight would cause', () => {
    const { standard, faded } = profile.shadeBias.Black;
    const total = standard + faded;
    const shift = ((standard + 0.05) / (total + 0.05) - standard / total) * 100;
    const fadedShift = ((faded + 0.05) / (total + 0.05) - faded / total) * 100;
    expect(shadeTolerance).toBeLessThan(Math.min(shift, fadedShift));
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(family.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay).toBeUndefined();
  });

  it('keeps the seed file to black: every locus has exactly one allowed pair, and no At', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      expect([locus, pairs.length]).toEqual([locus, 1]);
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    expect(Object.keys(profile.shadeBias)).toEqual(['Black']);
  });
});

/**
 * White markings: the standard permits only small traces of white. The sources give no
 * frequency, so the game default is a face of none 80 / star 20, a 5% chance of a marked leg, a
 * marked leg coronet 65 / pastern 35, and at most one leg marked.
 */
describe('Esperia Pony white markings (Equoria-kejse)', () => {
  const faceCounts = new Map();
  const legCounts = new Map();
  let markedLegHorses = 0;
  let markedLegs = 0;
  let maxMarked = 0;

  beforeAll(() => {
    const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Esperia Pony.txt');
    const rng = seededRng(20261216);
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
    expect(Math.abs(faceShare('none') - 80)).toBeLessThan(0.5);
    expect(Math.abs(faceShare('star') - 20)).toBeLessThan(0.5);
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
