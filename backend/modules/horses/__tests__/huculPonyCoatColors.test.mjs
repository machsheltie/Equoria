/**
 * Hucul pony coat colors (Equoria-0v61k). The bead's targets (Stachurska et al., Polish studbook:
 * 51.0% bay, 21.5% tobiano, 14.8% blue dun; game estimates, never shown to players), as shares of
 * the whole generated breed:
 *   Bay 51%        Standard 24.99, Golden 4.59, Blood 6.12, Copper 4.59, Mahogany 8.16, Honey 2.55, Wild 0
 *   Tobiano 22%    Dun 16%    every dun coat together (Bay Dun, Grulla, Red Dun)
 *   Black 7%       Nonfading 5.39, Fading 1.61
 *   Chestnut 4%    Standard 1.16, Red 1.28, Light 0.44, Golden 0.28, Dark 0.6 + Liver 0.24
 * Representation: "pinto means tobiano" (TO/to, 22% of all horses), rolled apart from the coat, so
 * tobiano horses count as tobiano only and the other families are read on the other 78% of the
 * breed; the study recorded no bases for tobianos, so they take the breed's base mix. Gray is
 * excluded (the current Polish program excludes it). Solved in order: tobiano 22; dun 16 / 78; the
 * E and A loci then give the bay : chestnut : black mix 51 : 4 : 7 of what is left. Dark Chestnut
 * never rolls on its own; the engine names it Liver Chestnut, so the two are tested together.
 * Wild Bay has no shade weight. Each dun coat has one shade (the research gives no dun shade split).
 * Documented difference: the bead's illustrative dun split (93% blue dun/grulla, 7% yellow dun)
 * cannot be expressed. The engine rolls the dun and base loci independently and names a dun by the
 * base underneath (Grulla = dun on black), so Bay Dun : Grulla : Red Dun follow bay : black :
 * chestnut (51 : 7 : 4) and yellow (Bay Dun) dominates; the dun total is the target.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hucul pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.01% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8599;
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

describe('Hucul pony coat colors (Equoria-0v61k)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobianoCount = 0; // horses with the pinto pattern, counted apart from their coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hucul pony.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobianoCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and the tobiano pattern: no gray, roan or other pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 51, tobiano 22, dun 16, black 7, chestnut 4', () => {
    expect(Math.abs((tobianoCount / rolls) * 100 - 22)).toBeLessThan(0.4);
    near(dunNames, 16, 0.4);
    near([...bayNames, ...sealBrownNames], 51, 0.5);
    near(sealBrownNames, 51 * (1 - bayKept), 0.5);
    near(blackNames, 7, 0.3);
    near(chestnutNames, 4, 0.2);
  });

  it('shows dun by the base underneath: Bay Dun leads, as the breed is mostly bay', () => {
    expect(share(['Bay Dun', 'Seal Dun'])).toBeGreaterThan(share(['Grulla']) * 3);
    expect(share(['Grulla'])).toBeGreaterThan(share(['Red Dun']));
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 24.99 * bayKept, 0.4);
    near(['Golden Bay'], 4.59 * bayKept, 0.25);
    near(['Blood Bay'], 6.12 * bayKept, 0.25);
    near(['Copper Bay'], 4.59 * bayKept, 0.25);
    near(['Mahogany Bay'], 8.16 * bayKept, 0.3);
    near(['Honey Bay'], 2.55 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 5.39, fading 1.61', () => {
    near(['Nonfading Black'], 5.39, 0.25);
    near(['Fading Black'], 1.61, 0.15);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 0.84)', () => {
    near(['Standard Chestnut'], 1.16, 0.12);
    near(['Red Chestnut'], 1.28, 0.12);
    near(['Light Chestnut'], 0.44, 0.1);
    near(['Golden Chestnut'], 0.28, 0.08);
    near(['Dark Chestnut', 'Liver Chestnut'], 0.84, 0.1);
  });

  it('keeps the seed file to supported genes: tobiano and dun beyond base color, no gray, cream or roan', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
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
