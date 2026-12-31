/**
 * Danish Sport Pony coat colors (Equoria-etro2). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 34%        Standard 16.66, Golden 3.06, Blood 4.08, Copper 3.06, Mahogany 5.44, Honey 1.7, Wild 0
 *   Chestnut 23%   Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Black 16%      Nonfading 12.32, Fading 3.68
 *   Grey 13%       every gray coat together
 *   Palomino 7%    Classic 2.45, Golden 1.75, Light 1.05, Dark 0.84, Chocolate 0.56, Isabella 0.35
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Tobiano 3%     (a pattern on top of any coat; tobiano horses are counted apart here)
 * Solved in order: tobiano (TO/to 0.03), gray (G/g 0.134 of the rest), then the E and A loci and
 * cream (n/Cr 0.154) on the remaining 84 percent. No dun, roan, splash or leopard among starting
 * horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two
 * tobiano parents can foal a TO/TO, two gray parents a G/G and two cream carriers a Cr/Cr; this
 * test covers starting horses only. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. Dark and
 * Liver Chestnut share one shade weight and split it evenly, so the two are tested together.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay and the bead's palomino 7 / buckskin 4 cannot both be hit.
 * disallowedCombinations works per locus, so it cannot tie cream to base colour. The shipped
 * least-squares fit gives palomino about 4.3 (target 7) and buckskin about 6.0 (target 4), with
 * chestnut about 23.7 and bay about 34.0; cream on black makes Smoky Black (about 2.4, counted in
 * the black family, so plain Nonfading and Fading Black total about 13.5 of the 16). This test pins
 * that fit and the other targets, and states the deviations explicitly.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Danish Sport Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.72% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8928;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Danish Sport Pony coat colors (Equoria-etro2)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Danish Sport Pony.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 3 and gray at 13 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 3) < 0.15).toBe(true);
    near(grayNames(), 13, 0.25);
  });

  it('rolls bay 34 and black 16 at the targets, chestnut and the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], 34, 0.3);
    near(sealBrownNames, 34 * (1 - bayKept), 0.3);
    near(blackNames, 15.9, 0.25);
    near(chestnutNames, 23.7, 0.3);
    near(palominoNames, 4.13, 0.2);
    near([...buckskinNames, 'Seal Buckskin'], 5.86, 0.25);
    near(['Seal Buckskin'], 5.86 * (1 - bayKept), 0.25);
  });

  it('rolls Smoky Black from cream on black: about 2.4 of the whole breed', () => {
    near(['Smoky Black'], 2.36, 0.2);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 16.66 * bayKept, 0.25);
    near(['Golden Bay'], 3.06 * bayKept, 0.15);
    near(['Blood Bay'], 4.08 * bayKept, 0.15);
    near(['Copper Bay'], 3.06 * bayKept, 0.15);
    near(['Mahogany Bay'], 5.44 * bayKept, 0.2);
    near(['Honey Bay'], 1.7 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the plain black shades 12.32 : 3.68 of the 16, less the Smoky Black cream takes', () => {
    near(['Nonfading Black'], 10.4, 0.2);
    near(['Fading Black'], 3.1, 0.15);
  });

  it('rolls the chestnut shades at the fit (targets 6.67, 7.36, 2.53, 1.61, Dark and Liver 4.83)', () => {
    near(['Standard Chestnut'], 6.87, 0.2);
    near(['Red Chestnut'], 7.57, 0.2);
    near(['Light Chestnut'], 2.6, 0.15);
    near(['Golden Chestnut'], 1.66, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.97, 0.2);
  });

  it('rolls the palomino shades at the fit (targets 2.45, 1.75, 1.05, 0.84, 0.56, 0.35 of 7)', () => {
    near(['Classic Palomino'], 1.446, 0.15);
    near(['Golden Palomino'], 1.033, 0.12);
    near(['Light Palomino'], 0.62, 0.1);
    near(['Dark Palomino'], 0.496, 0.1);
    near(['Chocolate Palomino'], 0.331, 0.08);
    near(['Isabella Palomino'], 0.207, 0.08);
  });

  it('rolls the buckskin shades at the fit (targets 1.8, 1.12, 0.68, 0.4 of 4)', () => {
    near(['Classic Buckskin'], 2.353, 0.2);
    near(['Golden Buckskin'], 1.464, 0.15);
    near(['Buttermilk Buckskin'], 0.889, 0.12);
    near(['Copper Buckskin'], 0.523, 0.1);
  });

  it('keeps the seed file to base color, cream, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.846, 'n/Cr': 0.1476, 'Cr/Cr': 0.0064 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(twoCreamNames, 0.538, 0.08);
  });
});
