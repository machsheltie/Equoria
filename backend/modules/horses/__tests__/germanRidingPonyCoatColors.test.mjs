/**
 * German Riding Pony coat colors (Equoria-lcy0w). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 30%        Standard 14.7, Golden 2.7, Blood 3.6, Copper 2.7, Mahogany 4.8, Honey 1.5, Wild 0
 *   Chestnut 25%   Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75 + Liver 1.5
 *   Black 15%      Nonfading 11.55, Fading 3.45
 *   Grey 14%       every gray coat together
 *   Palomino 10%   Classic 3.5, Golden 2.5, Light 1.5, Dark 1.2, Chocolate 0.8, Isabella 0.5
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Tobiano 2%     (a pattern on top of any coat; tobiano horses are counted apart here)
 * Solved in order: tobiano (TO/to 0.02), gray (G/g 0.14 / 0.98), then the E and A loci and cream
 * (n/Cr 0.2) on the remaining 84 percent. No dun, roan, splash or leopard among starting horses.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two tobiano
 * parents can foal a TO/TO, two gray parents a G/G and two cream carriers a Cr/Cr; this test
 * covers starting horses only. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. Dark and Liver
 * Chestnut share one shade weight and split it evenly, so the two are tested together.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay and the bead's palomino 10 / buckskin 4 cannot both be hit.
 * The shipped least-squares fit gives palomino 6.48 (target 10), buckskin 7.32 (target 4),
 * chestnut 25.94 (target 25) and bay 29.26 (target 30); cream on black makes Smoky Black (3.0,
 * counted in the black family, so plain Nonfading and Fading Black total 12 of the 15).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 10.73% of the
 * bay family rolls as seal brown (At/At and At/a) and the rest keeps the bay coats. Modifiers on
 * the seal brown base have their own names and are counted here: cream on At gives Seal Buckskin
 * (inside the buckskin family, 10.73% of it); gray hides the base; tobiano is counted apart.
 * Cream on black is Smoky Black. There is no seal brown roan, dun or other modifier because the
 * breed carries no roan or dun allele.
 *
 * Expected shares are hard-coded constants from the bead's targets and the fit above (not
 * computed from the seed). Family totals are asserted on a 100k stream. Shade splits are asserted
 * as a share inside the family (so family sampling noise cancels) on their own 400k stream, with
 * tolerances at most 0.15 points and each below the shift a 0.05 change of that shade's own
 * weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'German Riding Pony.txt');
const familyRolls = 100000;
const shadeRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// At/At 0.0165 + At/a 0.0596 of the 0.7092 non-a/a horses: 10.73% of the bay family is seal brown.
const bayKept = 0.8927;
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

// Fit family totals (percent of the whole breed), bead Equoria-lcy0w.
const bayFamily = 29.26;
const chestnutFamily = 25.94;
const blackFamily = 14.83;
const plainBlack = 12;
const smokyBlack = 2.83;
const palominoFamily = 6.12;
const buckskinFamily = 6.91;

// Shade share of the whole breed = family percent x bead shade weight / family total of weights;
// weights are each bead target / its family target, written out here from the bead.
// [family key, shade names, expected percent, tolerance, the shadeBias entry]
const shadeTargets = [
  ['bay', ['Standard Bay'], bayFamily * bayKept * 0.49, 0.15, ['Bay', 'standard']],
  ['bay', ['Golden Bay'], bayFamily * bayKept * 0.09, 0.15, ['Bay', 'light']],
  ['bay', ['Blood Bay'], bayFamily * bayKept * 0.12, 0.15, ['Bay', 'blood']],
  ['bay', ['Copper Bay'], bayFamily * bayKept * 0.09, 0.15, ['Bay', 'copper']],
  ['bay', ['Mahogany Bay'], bayFamily * bayKept * 0.16, 0.15, ['Bay', 'dark']],
  ['bay', ['Honey Bay'], bayFamily * bayKept * 0.05, 0.15, ['Bay', 'honey']],
  ['chestnut', ['Standard Chestnut'], chestnutFamily * 0.29, 0.15, ['Chestnut', 'standard']],
  ['chestnut', ['Red Chestnut'], chestnutFamily * 0.32, 0.15, ['Chestnut', 'medium']],
  ['chestnut', ['Light Chestnut'], chestnutFamily * 0.11, 0.15, ['Chestnut', 'light']],
  ['chestnut', ['Golden Chestnut'], chestnutFamily * 0.07, 0.15, ['Chestnut', 'golden']],
  ['chestnut', ['Dark Chestnut', 'Liver Chestnut'], chestnutFamily * 0.21, 0.15, ['Chestnut', 'dark']],
  ['black', ['Nonfading Black'], plainBlack * 0.77, 0.1, ['Black', 'standard']],
  ['black', ['Fading Black'], plainBlack * 0.23, 0.15, ['Black', 'faded']],
  ['palomino', ['Classic Palomino'], palominoFamily * 0.35, 0.15, ['Palomino', 'standard']],
  ['palomino', ['Golden Palomino'], palominoFamily * 0.25, 0.15, ['Palomino', 'golden']],
  ['palomino', ['Light Palomino'], palominoFamily * 0.15, 0.15, ['Palomino', 'light']],
  ['palomino', ['Dark Palomino'], palominoFamily * 0.12, 0.15, ['Palomino', 'dark']],
  ['palomino', ['Chocolate Palomino'], palominoFamily * 0.08, 0.15, ['Palomino', 'chocolate']],
  ['palomino', ['Isabella Palomino'], palominoFamily * 0.05, 0.15, ['Palomino', 'isabella']],
  ['buckskin', ['Classic Buckskin'], buckskinFamily * bayKept * 0.45, 0.15, ['Buckskin', 'standard']],
  ['buckskin', ['Golden Buckskin'], buckskinFamily * bayKept * 0.28, 0.15, ['Buckskin', 'golden']],
  ['buckskin', ['Buttermilk Buckskin'], buckskinFamily * bayKept * 0.17, 0.15, ['Buckskin', 'cream']],
  ['buckskin', ['Copper Buckskin'], buckskinFamily * bayKept * 0.1, 0.15, ['Buckskin', 'copper']],
];
const shadeFamilies = {
  bay: bayNames,
  chestnut: chestnutNames,
  black: plainBlackNames,
  palomino: palominoNames,
  buckskin: buckskinNames,
};

function roll(profile, seed, rolls, countTobiano) {
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;
  const rng = seededRng(seed);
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
  return { counts, flags, tobiano, rolls, countTobiano };
}
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('German Riding Pony coat colors (Equoria-lcy0w)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'German Riding Pony.txt'));
    family = roll(profile, 20261214, familyRolls);
    shades = roll(profile, 20261215, shadeRolls);
  }, 45000);

  const share = names => names.reduce((sum, name) => sum + (family.counts.get(name) ?? 0), 0) / familyRolls;
  const grayNames = () => [...family.counts.keys()].filter(name => name.endsWith('Grey'));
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
    for (const run of [family, shades]) {
      expect([...run.counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
      expect([...run.flags]).toEqual([]);
    }
  });

  it('rolls tobiano at 2 and gray at 14 of the whole breed', () => {
    expect(Math.abs((family.tobiano / familyRolls) * 100 - 2) < 0.15).toBe(true);
    near(grayNames(), 14, 0.25);
  });

  it('rolls bay 29.26 (target 30), black 14.83, chestnut 25.94 (target 25) and the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], bayFamily, 0.3);
    near(sealBrownNames, bayFamily * (1 - bayKept), 0.3);
    near(blackNames, blackFamily, 0.25);
    near(chestnutNames, chestnutFamily, 0.3);
    near(palominoNames, palominoFamily, 0.2);
    near([...buckskinNames, 'Seal Buckskin'], buckskinFamily, 0.25);
    near(['Seal Buckskin'], buckskinFamily * (1 - bayKept), 0.25);
  });

  it('rolls Smoky Black from one cream on black: 2.83 of the whole breed', () => {
    near(['Smoky Black'], smokyBlack, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every shade at its share of its family (400k rolls, family noise cancelled)', () => {
    const familyCount = names => names.reduce((sum, name) => sum + (shades.counts.get(name) ?? 0), 0);
    const familyPercent = {
      bay: bayFamily * bayKept,
      chestnut: chestnutFamily,
      black: plainBlack,
      palomino: palominoFamily,
      buckskin: buckskinFamily * bayKept,
    };
    for (const [familyKey, names, expected, tolerance] of shadeTargets) {
      const inFamily = familyCount(shadeFamilies[familyKey]);
      const measured = (familyCount(names) / inFamily) * familyPercent[familyKey];
      expect([names, familyKey, Math.abs(measured - expected) < tolerance]).toEqual([names, familyKey, true]);
    }
  });

  it('keeps every shade tolerance at most 0.15 and below the shift a 0.05 change of its own weight causes', () => {
    const familyPercent = {
      Bay: bayFamily * bayKept,
      Chestnut: chestnutFamily,
      Black: plainBlack,
      Palomino: palominoFamily,
      Buckskin: buckskinFamily * bayKept,
    };
    for (const [, names, , tolerance, [familyName, key]] of shadeTargets) {
      const weights = profile.shadeBias[familyName];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const weight = weights[key];
      const base = (familyPercent[familyName] * weight) / total;
      const up = Math.abs((familyPercent[familyName] * (weight + 0.05)) / (total + 0.05) - base);
      const down = Math.abs((familyPercent[familyName] * (weight - 0.05)) / (total - 0.05) - base);
      expect([names, tolerance <= 0.15, tolerance < Math.min(up, down)]).toEqual([names, true, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.8, 'n/Cr': 0.1889, 'Cr/Cr': 0.0111 });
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
    near(twoCreamNames, 0.932, 0.15);
  });
});
