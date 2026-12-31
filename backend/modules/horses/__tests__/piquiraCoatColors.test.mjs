/**
 * Piquira coat colors (Equoria-40pc8). The bead's targets (game estimates, never observations,
 * never shown to players), as shares of the whole generated breed:
 *   Bay 28%        Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *   Black 13%      Nonfading 10.01, Fading 2.99
 *   Gray 14%       every gray coat together
 *   Pinto 9%       tobiano (a pattern on top of any coat; tobiano horses are counted apart here)
 *   Palomino 5%    Classic 1.75, Golden 1.25, Light 0.75, Dark 0.6, Chocolate 0.4, Isabella 0.25
 *   Buckskin 5%    Classic 2.25, Golden 1.4, Buttermilk 0.85, Copper 0.5
 *   Roan 4%        every roan coat together
 * Solved in order: tobiano (TO/to 0.09), gray (G/g 0.1538 of the rest), roan (Rn/rn 0.0519 of the
 * rest), then the E and A loci and cream (n/Cr 0.165) on the remaining 73 percent. No dun, splash or
 * leopard among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to
 * the breed, so two tobiano parents can foal a TO/TO, two gray parents a G/G, two roans an Rn/Rn and
 * two cream carriers a Cr/Cr; this test covers starting horses only. Wild Bay has no shade weight: it comes from
 * the A+ pairs, rarely. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay and the bead's palomino 5 / buckskin 5 cannot both be hit.
 * disallowedCombinations works per locus, so it cannot tie cream to base colour. The shipped
 * least-squares fit gives palomino about 4.46 (target 5) and buckskin about 5.45 (target 5), with
 * chestnut about 22.55 and bay about 27.56; cream on black makes Smoky Black (about 2.15, counted
 * in the black family, so plain Nonfading and Fading Black total about 10.85 of the 13). Seal brown
 * (Q-DESK-672) takes 12.92 percent of the bay and buckskin shares (the At/a and At/At horses among
 * bay-based ones), so the bay coats keep bayKept of each.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seeds, so each tolerance is a statement
 * about the fit, and the shade test proves every shade tolerance is smaller than the shift a 0.05
 * change in that shade's own weight would cause (so a wrong weight cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Piquira.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At; At/a and At/At horses (0.08 + 0.0127 of all genotypes) are seal
// brown, the brown end of the bay range. A bay-based horse (E/- with an A copy) is 0.7174 of all
// genotypes, so seal brown is 0.0927 / 0.7174 = 12.92% of the bay and buckskin shares and the
// bay coats keep bayKept of each.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealShare = 0.0927 / 0.7174;
const bayKept = 1 - sealShare;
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
const roanNames = [
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Palomino Roan',
  'Buckskin Roan',
  'Seal Brown Roan',
  'Perlino Roan',
];

// Fit shares of the whole breed (percent), derived from the loci weights in the seed.
const bayAll = 27.56;
const bayPlain = bayAll * bayKept;
const chestnutAll = 22.55;
const blackPlain = 10.85;
const palominoAll = 4.256;
const buckskinAll = 5.201;
const buckskinPlain = buckskinAll * bayKept;

// Every shade check: the names, the fitted share, the tolerance, and where its weight lives.
const shadeChecks = [
  ...[
    ['Standard Bay', 'standard', 0.49],
    ['Golden Bay', 'light', 0.09],
    ['Blood Bay', 'blood', 0.12],
    ['Copper Bay', 'copper', 0.09],
    ['Mahogany Bay', 'dark', 0.16],
    ['Honey Bay', 'honey', 0.05],
  ].map(([name, key, weight]) => ({
    names: [name],
    percent: bayPlain * weight,
    tolerance: 0.25,
    family: 'Bay',
    key,
    familyPercent: bayPlain,
  })),
  ...[
    [['Standard Chestnut'], 'standard', 0.29],
    [['Red Chestnut'], 'medium', 0.32],
    [['Light Chestnut'], 'light', 0.11],
    [['Golden Chestnut'], 'golden', 0.07],
    [['Dark Chestnut', 'Liver Chestnut'], 'dark', 0.21],
  ].map(([names, key, weight]) => ({
    names,
    percent: chestnutAll * weight,
    tolerance: 0.25,
    family: 'Chestnut',
    key,
    familyPercent: chestnutAll,
  })),
  {
    names: ['Nonfading Black'],
    percent: blackPlain * 0.77,
    tolerance: 0.11,
    family: 'Black',
    key: 'standard',
    familyPercent: blackPlain,
  },
  {
    names: ['Fading Black'],
    percent: blackPlain * 0.23,
    tolerance: 0.3,
    family: 'Black',
    key: 'faded',
    familyPercent: blackPlain,
  },
  ...[
    ['Classic Palomino', 'standard', 0.35],
    ['Golden Palomino', 'golden', 0.25],
    ['Light Palomino', 'light', 0.15],
    ['Dark Palomino', 'dark', 0.12],
    ['Chocolate Palomino', 'chocolate', 0.08],
    ['Isabella Palomino', 'isabella', 0.05],
  ].map(([name, key, weight]) => ({
    names: [name],
    percent: palominoAll * weight,
    tolerance: 0.12,
    family: 'Palomino',
    key,
    familyPercent: palominoAll,
  })),
  ...[
    ['Classic Buckskin', 'standard', 0.45],
    ['Golden Buckskin', 'golden', 0.28],
    ['Buttermilk Buckskin', 'cream', 0.17],
    ['Copper Buckskin', 'copper', 0.1],
  ].map(([name, key, weight]) => ({
    names: [name],
    percent: buckskinPlain * weight,
    tolerance: 0.11,
    family: 'Buckskin',
    key,
    familyPercent: buckskinPlain,
  })),
];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Piquira coat colors (Equoria-40pc8)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Piquira.txt'));
    // Genotypes and phenotype shade rolls draw from separate seeded streams, so a change in how many
    // draws a coat's shade roll takes (seal brown, Equoria-2raf5) cannot reshuffle the genotype sample.
    const rng = seededRng(20261214);
    const shadeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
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
  // The sample is fixed by the seeds, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays, the roans and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...roanNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 9, gray at 14 and roan at 4 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 9) < 0.15).toBe(true);
    near(grayNames(), 14, 0.25);
    near(roanNames, 4, 0.15);
  });

  it('rolls the roans over the base coats (Bay, Red and Blue Roan, plus the cream and seal roans)', () => {
    for (const name of ['Bay Roan', 'Red Roan', 'Blue Roan']) {
      expect([name, counts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('rolls bay 27.56 and black 12.90 at the fit, chestnut and the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], bayAll, 0.3);
    near(sealBrownNames, bayAll * sealShare, 0.3);
    near(blackNames, 12.904, 0.3);
    near(chestnutNames, chestnutAll, 0.3);
    near(palominoNames, palominoAll, 0.2);
    near([...buckskinNames, 'Seal Buckskin'], buckskinAll, 0.25);
    near(['Seal Buckskin'], buckskinAll * sealShare, 0.2);
  });

  it('rolls Smoky Black from cream on black: about 2.05 of the whole breed', () => {
    near(['Smoky Black'], 2.049, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every shade at its fitted share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      near(names, percent, tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray, roan and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.835, 'n/Cr': 0.1576, 'Cr/Cr': 0.0074 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // roans included: only a bay base shows its roan in the name
    near(twoCreamNames, 0.5698, 0.1);
  });
});
