/**
 * American Saddlebred silver and the shade sets for its unshaded colors (Equoria-ml2mc).
 *
 * Owner rulings: 2026-12-10 (chat) Saddlebreds carry silver; Q-DESK-644 (2026-12-14) silver at 0.5 per cent
 * of founders, hidden chestnut carriers counted; Q-DESK-645 A the gap colors borrow the closest color's shades
 * (Seal Buckskin like Buckskin, Seal Perlino like Perlino, Sable Champagne like Classic Champagne, Sable Cream
 * Champagne like Amber Cream Champagne, Ivory Champagne like Cremello) and every silver color the breed can
 * now roll takes the shade set other breeds use for it, or its closest match. Older ruling q296 keeps every
 * color's shades equally likely in this breed.
 *
 * Wild colors (A+, Q-DESK-941 A) roll their own light, standard and dark shades (Wild Bay is itself a shade of
 * Bay, so it has only its name); they do not take the plain color's set. Before Equoria-j6cg4 they had no shade key and rolled only 'standard'.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a seeded RNG.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Saddlebred.txt');
const breed = 'American Saddlebred';
const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Saddlebred.txt');

const buckskinShades = ['cream', 'golden', 'burnished'];
const perlinoShades = ['cream', 'peachy'];
const classicChampagneShades = ['faded', 'standard', 'rich'];
const amberCreamShades = ['light', 'rich', 'dark'];
const cremelloShades = ['ice', 'peachy'];
const silverBayShades = ['light', 'standard', 'dark'];
const silverSealShades = ['light', 'brushed bronze', 'burnished'];
const silverBlackShades = ['steel', 'rich black'];
const lightStandardDark = ['light', 'standard', 'dark'];
const silverBuckskinShades = lightStandardDark;

// colorName before a family word is added, a genotype that makes it, and the shades it must roll.
const cases = [
  ['Seal Buckskin', { A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }, buckskinShades],
  ['Seal Perlino', { A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' }, perlinoShades],
  ['Sable Champagne', { A_Agouti: 'At/a', Ch_Champagne: 'Ch/n' }, classicChampagneShades],
  ['Sable Cream Champagne', { A_Agouti: 'At/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/Cr' }, amberCreamShades],
  ['Ivory Champagne', { A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/Cr' }, cremelloShades],
  ['Silver Bay', { A_Agouti: 'A/a', Z_Silver: 'Z/n' }, silverBayShades],
  ['Silver Black', { A_Agouti: 'a/a', Z_Silver: 'Z/n' }, lightStandardDark],
  ['Silver Buckskin', { A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' }, silverBuckskinShades],
  ['Silver Seal', { A_Agouti: 'At/a', Z_Silver: 'Z/n' }, silverSealShades],
  ['Silver Smoky Black', { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' }, silverBlackShades],
  ['Silver Perlino', { A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' }, perlinoShades],
  ['Silver Smoky Cream', { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' }, ['light cream', 'dark cream']],
  ['Silver Amber Champagne', { A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' }, ['light', 'medium', 'deep']],
  ['Silver Classic Champagne', { A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' }, classicChampagneShades],
  ['Silver Sable Champagne', { A_Agouti: 'At/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' }, classicChampagneShades],
  [
    'Silver Amber Cream Champagne',
    { A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    amberCreamShades,
  ],
  [
    'Silver Classic Cream Champagne',
    { A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    ['light', 'silver', 'charcoal'],
  ],
  [
    'Silver Sable Cream Champagne',
    { A_Agouti: 'At/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    amberCreamShades,
  ],
  [
    'Silver Ivory Champagne',
    { A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' },
    cremelloShades,
  ],
];

describe('American Saddlebred silver (Equoria-ml2mc, Q-DESK-644)', () => {
  const rolls = 200000;
  let carriers = 0;
  let chestnutCarriers = 0;
  let chestnuts = 0;
  let homozygous = 0;

  beforeAll(() => {
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const isChestnut = genotype.E_Extension === 'e/e';
      if (isChestnut) {
        chestnuts++;
      }
      if (genotype.Z_Silver === 'Z/n') {
        carriers++;
        if (isChestnut) {
          chestnutCarriers++;
        }
      }
      if (genotype.Z_Silver === 'Z/Z') {
        homozygous++;
      }
    }
  });

  it('allows only n/n and Z/n, weighted 0.995 and 0.005', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
  });

  it('makes about 0.5 per cent of founders silver carriers, never Z/Z', () => {
    expect(homozygous).toBe(0);
    expect(carriers / rolls).toBeGreaterThan(0.0042);
    expect(carriers / rolls).toBeLessThan(0.0058);
  });

  it('counts hidden carriers on chestnut at the same rate as on any other base', () => {
    expect(chestnutCarriers).toBeGreaterThan(0);
    expect(chestnutCarriers / chestnuts).toBeGreaterThan(0.0035);
    expect(chestnutCarriers / chestnuts).toBeLessThan(0.0065);
    // The carrier shows nothing on chestnut: it is still a plain chestnut.
    const chestnut = calculatePhenotype({ E_Extension: 'e/e', A_Agouti: 'A/a', Z_Silver: 'Z/n' });
    expect(chestnut.colorName).toBe('Standard Chestnut');
  });
});

describe('American Saddlebred shade sets for the gap and silver colors (Equoria-ml2mc, Q-DESK-645 A)', () => {
  it.each(cases)('%s rolls exactly its set, each shade about equally often', (colorName, loci, shades) => {
    const genotype = { E_Extension: 'E/e', ...loci };
    // The engine names the color the shade key is for.
    const unshaded = calculatePhenotype(genotype, null, null);
    expect(unshaded.colorName).toBe(colorName);
    expect(Object.keys(profile.shadeBias[colorName]).sort()).toEqual([...shades].sort());

    const rng = seededRng(20261217 + colorName.length);
    const total = 30000;
    const counts = new Map();
    for (let i = 0; i < total; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      const { shade } = phenotype;
      expect(phenotype.colorName).toBe(colorName);
      counts.set(shade, (counts.get(shade) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([...shades].sort());
    const fair = total / shades.length;
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(fair * 0.9);
      expect(count).toBeLessThan(fair * 1.1);
    }
  });

  it('gives every color the breed can roll a shade set', () => {
    const loci = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'Z_Silver', 'Ch_Champagne'];
    const missing = new Set();
    const wild = new Map();
    const walk = (index, genotype) => {
      if (index === loci.length) {
        const bare = calculatePhenotype(genotype, null, null).colorName;
        // Family colors (Bay, Chestnut ...) are named by their shade; a shade key exists for each.
        const stripped = bare.replace(/^(Standard|Nonfading|Classic) /, '');
        if (/^Wild /.test(bare)) {
          // A Wild color (A+) has a shade set of its own: light, standard and dark. Checked below.
          wild.set(bare, genotype);
          return;
        }
        const hasSet =
          [bare, stripped].some(name => profile.shadeBias[name]) || /^Standard |Nonfading|Classic /.test(bare);
        if (!hasSet) {
          missing.add(bare);
        }
        return;
      }
      for (const pair of profile.allowedAlleles[loci[index]]) {
        walk(index + 1, { ...genotype, [loci[index]]: pair });
      }
    };
    const base = Object.fromEntries(Object.entries(profile.allowedAlleles).map(([locus, pairs]) => [locus, pairs[0]]));
    walk(0, base);
    expect([...missing].sort()).toEqual([]);

    // Wild colors never borrow the plain color's shade set: each rolls its own three shades and no other. Wild
    // Bay is itself a shade of Bay, so it has only its name.
    expect(wild.size).toBeGreaterThan(0);
    const rng = seededRng(7);
    for (const [colorName, genotype] of wild) {
      const shades = new Set();
      for (let i = 0; i < 100; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, rng);
        expect(phenotype.colorName).toBe(colorName);
        shades.add(phenotype.shade);
      }
      expect([colorName, [...shades].sort()]).toEqual([
        colorName,
        colorName === 'Wild Bay' ? ['standard'] : [...lightStandardDark].sort(),
      ]);
    }
  });

  it('every silver color has a portrait to show, none broken', () => {
    for (const [colorName, , shades] of cases.filter(([name]) => name.startsWith('Silver'))) {
      for (const shade of shades) {
        expect([colorName, shade, coatImageUrl(breed, { colorName, shade }) !== null]).toEqual([
          colorName,
          shade,
          true,
        ]);
      }
    }
    for (const colorName of [
      'Seal Buckskin',
      'Seal Perlino',
      'Sable Champagne',
      'Sable Cream Champagne',
      'Ivory Champagne',
    ]) {
      expect(coatImageUrl(breed, { colorName, shade: 'standard' })).not.toBeNull();
    }
  });
});
