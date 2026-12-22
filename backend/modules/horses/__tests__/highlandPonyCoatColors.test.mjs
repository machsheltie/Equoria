/**
 * Highland pony coat colors (Equoria-0r52j). The bead's targets, as shares of the whole
 * generated breed (game estimates, never shown to players):
 *   Dun 52%       every dun coat together (Bay Dun, Grulla, Red Dun)
 *   Gray 25%      Bay 11%    Standard 5.39, Golden 0.99, Blood 1.32, Copper 0.99, Mahogany 1.76, Honey 0.55, Wild 0
 *   Black 9%      Nonfading 6.93, Fading 2.07
 *   Chestnut 3%   Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45 + Liver 0.18
 * Representation: the Highland Pony Society lists mouse, yellow, gray and cream duns plus gray,
 * brown, black, bay and occasional liver chestnut; broken colors are excluded (no tobiano, roan or
 * other pattern). Mouse is Grulla and yellow is Bay Dun; the engine names dun by the base color
 * underneath, so Grulla : Bay Dun : Red Dun follow black : bay : chestnut of the non-dun, non-gray
 * horses (9 : 11 : 3 of 23). Historic color terms do not establish Cream, Silver or Gray
 * modifiers, so no cream, silver or champagne is allowed: there are no cream or gray dun coats
 * (the bead's "small cream and gray dun weights" cannot be expressed without a cream locus that
 * would also leak onto every bay and chestnut), and the gray target is the gray coat itself.
 * Solved in order: gray 25; dun 52 / (1 - gray); the E and A loci then give the bay : chestnut :
 * black mix 11 : 3 : 9 of what is left. Gray hides dun. Dark Chestnut never rolls on its own;
 * the engine names it Liver Chestnut, so the two are tested together. Wild Bay has no shade weight.
 * Each dun coat has one shade (the research gives no dun shade split).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Highland pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 17.09% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8291;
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

describe('Highland pony coat colors (Equoria-0r52j)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Highland pony.txt'));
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

  it('rolls the families at the targets: dun 52, gray 25, bay 11, black 9, chestnut 3', () => {
    near(dunNames, 52, 0.5);
    near(grayNames(), 25, 0.4);
    near([...bayNames, ...sealBrownNames], 11, 0.35);
    near(sealBrownNames, 11 * (1 - bayKept), 0.35);
    near(blackNames, 9, 0.3);
    near(chestnutNames, 3, 0.2);
  });

  it('favors mouse (Grulla) and yellow (Bay Dun) over Red Dun', () => {
    expect(share(['Grulla'])).toBeGreaterThan(share(['Red Dun']) * 2);
    expect(share(['Bay Dun', 'Seal Dun'])).toBeGreaterThan(share(['Red Dun']) * 2);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 5.39 * bayKept, 0.25);
    near(['Golden Bay'], 0.99 * bayKept, 0.15);
    near(['Blood Bay'], 1.32 * bayKept, 0.15);
    near(['Copper Bay'], 0.99 * bayKept, 0.15);
    near(['Mahogany Bay'], 1.76 * bayKept, 0.2);
    near(['Honey Bay'], 0.55 * bayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 6.93, fading 2.07', () => {
    near(['Nonfading Black'], 6.93, 0.25);
    near(['Fading Black'], 2.07, 0.15);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 0.63)', () => {
    near(['Standard Chestnut'], 0.87, 0.12);
    near(['Red Chestnut'], 0.96, 0.12);
    near(['Light Chestnut'], 0.33, 0.1);
    near(['Golden Chestnut'], 0.21, 0.08);
    near(['Dark Chestnut', 'Liver Chestnut'], 0.63, 0.1);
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
