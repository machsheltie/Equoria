/**
 * Bardigiano coat colors and white markings (Equoria-9f1hr), corrected per Dot's color audit.
 * Registered-standard coats run from ordinary Bay through dark Bay to near-black. Chestnut is
 * very rare; near-black is Black or Seal Brown. Face white is none, a star or a strip
 * (no blaze, no snip). Q-DESK-701 B allows a coronet or pastern on at most one leg for male
 * founders and two for mares.
 *
 * Expected values are hard-coded constants from the seed's genotype weights written out by hand,
 * never read from the profile under test (game estimates, never shown to players):
 *   E locus: e/e 0.005 is Chestnut; E/e 0.375, E/E 0.62. The A shares below are of the other 0.995.
 *   A locus: a/a 0.05 is Black; At/At 0.02 + At/a 0.09 = 0.11 is Seal Brown (A is dominant over At,
 *            so A/At is Bay); A/a 0.36 + A/A 0.32 + A/At 0.16 = 0.84 is Bay (Standard Bay 0.40,
 *            and the Dark Bay shade, which the engine names Mahogany Bay, 0.60 of it).
 *   Face: none 0.60, star 0.27, strip 0.13. Legs: 0.07 per leg, so for either sex
 *   P(a marked leg) = 1 - 0.93^4 = 0.2518, coronet 0.57 and pastern 0.43 of the marked ones.
 *
 * Drives the real generator, colour engine and marking generators with the breed's real seed file
 * profile and seeded RNGs: phenotype rolls on their own stream, markings on theirs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream.
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: no new horse is
 * Chestnut; only the foals of two carriers are. New contract: no color comes in foals only, so e/e rolls at 0.005.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bardigiano.txt');
const rolls = 100000;
const markingRolls = 100000;

const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Percent of the whole breed: the shade weights on the 0.5 of e/e.
const chestnutShares = [
  ['Standard Chestnut', 0.145],
  ['Red Chestnut', 0.16],
  ['Light Chestnut', 0.055],
  ['Golden Chestnut', 0.035],
  ['Dark Chestnut', 0.0525],
  ['Liver Chestnut', 0.0525],
];
const chestnutNames = chestnutShares.map(([name]) => name);
// A rare coat is checked within 4.2 sampling deviations of its own share.
const rareTolerance = percent => 4.2 * 100 * Math.sqrt(((percent / 100) * (1 - percent / 100)) / rolls);

describe('Bardigiano coat colors and markings (Equoria-9f1hr)', () => {
  let profile;
  const counts = new Map();
  const faces = new Map();
  const legTypes = new Map();
  const legCountTally = new Map();
  let genotypeHasChestnut = false;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bardigiano.txt'));
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      if (genotype.E_Extension === 'e/e') {
        genotypeHasChestnut = true;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    const markingRng = seededRng(20261215);
    for (let i = 0; i < markingRolls; i++) {
      const face = generateFaceMarking(profile.markingBias, markingRng);
      faces.set(face, (faces.get(face) ?? 0) + 1);
      const legs = Object.values(generateLegMarkings(profile.markingBias, markingRng, 0, 'Stallion'));
      const marked = legs.filter(leg => leg !== 'none');
      legCountTally.set(marked.length, (legCountTally.get(marked.length) ?? 0) + 1);
      for (const leg of marked) {
        legTypes.set(leg, (legTypes.get(leg) ?? 0) + 1);
      }
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls the Chestnut pair, and no coat outside the bay, seal brown, black and chestnut names', () => {
    expect(genotypeHasChestnut).toBe(true);
    const known = new Set([
      'Standard Bay',
      'Mahogany Bay',
      'Golden Bay',
      'Blood Bay',
      'Copper Bay',
      'Honey Bay',
      'Wild Bay',
      ...sealBrownNames,
      ...blackNames,
      ...chestnutNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(counts.has('Light Bay')).toBe(false);
  });

  it('rolls the families at the targets: bay 83.58, seal brown 10.945, black 4.975, chestnut 0.5', () => {
    near(
      ['Standard Bay', 'Mahogany Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
      83.58,
      0.15,
    );
    near(sealBrownNames, 10.945, 0.15);
    near(blackNames, 4.975, 0.15);
    near(chestnutNames, 0.5, rareTolerance(0.5));
  });

  it('rolls each Chestnut shade at its own rare share', () => {
    for (const [name, percent] of chestnutShares) {
      near([name], percent, rareTolerance(percent));
    }
  });

  it('rolls each bay shade at its share: the researched 40 / 60 of Standard and Mahogany keeps its proportion', () => {
    // Old contract: Standard Bay 33.6 and Mahogany Bay 50.4 only. New contract (Equoria-j6cg4): Golden 9, Blood 12,
    // Copper 9 and Honey 5 in a hundred join, Standard and Mahogany share the other 65 as 26 and 39, and Wild Bay
    // takes one part in a hundred of the bays (84 before Equoria-dklvd.2, 83.58 since).
    const plainBay = 83.58 * 0.99;
    near(['Standard Bay'], 0.26 * plainBay, 0.15);
    near(['Mahogany Bay'], 0.39 * plainBay, 0.15);
    near(['Golden Bay'], 0.09 * plainBay, 0.15);
    near(['Blood Bay'], 0.12 * plainBay, 0.15);
    near(['Copper Bay'], 0.09 * plainBay, 0.15);
    near(['Honey Bay'], 0.05 * plainBay, 0.15);
  });

  it('keeps the bay shade tolerance smaller than the shift a 0.05 change in its weight causes', () => {
    const weights = profile.shadeBias.Bay;
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    for (const key of Object.keys(weights)) {
      const base = (weights[key] / total) * 83.58;
      for (const delta of [0.05, -0.05]) {
        const changed = Math.max(0, weights[key] + delta);
        const shift = Math.abs((changed / (total - weights[key] + changed)) * 83.58 - base);
        expect([key, 0.15 < shift]).toEqual([key, true]);
      }
    }
  });

  it('rolls the face as none 60, star 27, strip 13 and never a blaze or a snip', () => {
    expect([...faces.keys()].sort()).toEqual(['none', 'star', 'strip']);
    const faceShare = name => (faces.get(name) ?? 0) / markingRolls;
    expect(Math.abs(faceShare('none') - 0.6)).toBeLessThan(0.0015 * 3);
    expect(Math.abs(faceShare('star') - 0.27)).toBeLessThan(0.0015 * 3);
    expect(Math.abs(faceShare('strip') - 0.13)).toBeLessThan(0.0015 * 3);
  });

  it('allows two low white legs on a founder mare when every leg rolls white', () => {
    const legs = generateLegMarkings(profile.markingBias, () => 0, 0, 'Mare');
    expect(Object.values(legs).filter(leg => leg !== 'none')).toEqual(['coronet', 'coronet']);
  });

  it('marks at most one leg, only a coronet or a pastern, on about 25 percent of horses', () => {
    expect([...legTypes.keys()].sort()).toEqual(['coronet', 'pastern']);
    expect(Math.max(...legCountTally.keys())).toBe(1);
    const markedHorses = markingRolls - (legCountTally.get(0) ?? 0);
    expect(Math.abs(markedHorses / markingRolls - 0.2518)).toBeLessThan(0.005);
    const markedLegs = (legTypes.get('coronet') ?? 0) + (legTypes.get('pastern') ?? 0);
    expect(Math.abs((legTypes.get('coronet') ?? 0) / markedLegs - 0.57)).toBeLessThan(0.01);
  });

  it('keeps the seed to the colors: E/e, E/E and the rare e/e, every unrelated locus fixed', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/e', 'E/E', 'e/e']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
  });
});
