/**
 * Kerry Bog Pony coat colors (Equoria-sl5we). The bead's targets, as shares of the whole
 * generated breed (game estimates, never shown to players):
 *   Bay 46%      Standard 22.54, Golden 4.14, Blood 5.52, Copper 4.14, Mahogany 7.36, Honey 2.3, Wild 0
 *   Black 24%    Nonfading 18.48, Fading 5.52
 *   Chestnut 16% Standard 4.64, Red 5.12, Light 1.76, Golden 1.12, Dark 2.4 + Liver 0.96
 *   Gray 8%      Dun 6%   every dun coat together (Bay Dun, Grulla, Red Dun)
 * Representation: the Kerry Bog Pony studbook prefers whole colors and emphasizes brown,
 * brownish-black and bay; chestnut, gray and dun also occur, with no proportions given. Dark Bay
 * and fading black are the engine's bins for brown tones (Mahogany Bay, Fading Black). Solved in
 * order: gray 8 (G/g); dun 6 / (1 - gray) on D/nd2 (true dun only; gray hides dun); the E and A
 * loci then give the bay : black : chestnut mix 46 : 24 : 16 of the 86 left. Dun shows as Bay Dun,
 * Grulla or Red Dun by the base underneath, so those three follow the base mix: a documented game
 * default (spread in proportion). No cream, silver, roan or pattern is allowed. Dark Chestnut never
 * rolls on its own; the engine names it Liver Chestnut, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Kerry Bog Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.96% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8504;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'];

describe('Kerry Bog Pony coat colors (Equoria-sl5we)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Kerry Bog Pony.txt'));
    const rng = seededRng(20261214);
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
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 46, black 24, chestnut 16, gray 8, dun 6', () => {
    near([...bayNames, ...sealBrownNames], 46, 0.5);
    near(sealBrownNames, 46 * (1 - bayKept), 0.5);
    near(blackNames, 24, 0.4);
    near(chestnutNames, 16, 0.4);
    near(grayNames(), 8, 0.3);
    near(dunNames, 6, 0.25);
  });

  it('spreads the dun coats in proportion to the base mix: Bay Dun most, Red Dun least', () => {
    expect(share(['Bay Dun', 'Seal Dun'])).toBeGreaterThan(share(['Grulla']));
    expect(share(['Grulla'])).toBeGreaterThan(share(['Red Dun']));
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 22.54 * bayKept, 0.5);
    near(['Golden Bay'], 4.14 * bayKept, 0.25);
    near(['Blood Bay'], 5.52 * bayKept, 0.3);
    near(['Copper Bay'], 4.14 * bayKept, 0.25);
    near(['Mahogany Bay'], 7.36 * bayKept, 0.35);
    near(['Honey Bay'], 2.3 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 18.48, fading 5.52', () => {
    near(['Nonfading Black'], 18.48, 0.4);
    near(['Fading Black'], 5.52, 0.3);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.36)', () => {
    near(['Standard Chestnut'], 4.64, 0.3);
    near(['Red Chestnut'], 5.12, 0.3);
    near(['Light Chestnut'], 1.76, 0.2);
    near(['Golden Chestnut'], 1.12, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 3.36, 0.25);
  });

  it('keeps the seed file to supported genes: dun and gray beyond base color, no cream or pattern', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
