/**
 * AraAppaloosa coat colors (Equoria-plm6c). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed, in four exclusive categories that sum to 100:
 *   Leopard Complex 86%   every horse that carries LP (the game's Appaloosa mechanism)
 *   Bay 6%        Standard 2.94, Golden 0.54, Blood 0.72, Copper 0.54, Mahogany 0.96, Honey 0.3, Wild 0
 *   Chestnut 5%   Standard 1.45, Red 1.6, Light 0.55, Golden 0.35, Dark 0.75, Liver 0.3
 *   Black 3%      Nonfading 2.31, Fading 0.69
 * No other coat is in the starting list (no cream, dun, gray, roan, pinto or white genes), so no
 * unknown share is spread. LP/lp is 0.70 and LP/LP 0.16 (carriers 0.86); the plain base coats roll
 * independently on the rest. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together (1.05). Wild Bay has no shade weight.
 *
 * PATTERN NAMES: the pattern name inside the leopard family (Blanket, Leopard, snowflake, frost
 * varnish; or Varnish Roan, Fewspot, Snowcap without PATN1) is chosen by a hash of the genotype
 * string shared by every Appaloosa-coat breed. Before Equoria-mgw17 that hash ignored allele case,
 * so every patterned horse got Moderate Snowflake Leopard and Blanket never rolled; since the fix all
 * names occur, weighted by how many distinct genotypes land on each. The bead's "favor the spotted
 * blanket" is expressed as data: the Blanket shade map
 * (spotted blanket 0.55) and a PATN1 weight that keeps 85 of 100 leopards in the patterned family.
 * Existing horses keep the names stored when they were created (Q-DESK-670 default).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { leopardGroup } from './leopardSpellings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'AraAppaloosa.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.8% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.852;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('AraAppaloosa coat colors (Equoria-plm6c)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const leopardNames = new Map(); // leopard-complex coat names
  let leopard = 0;
  let lpHomozygous = 0;
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'AraAppaloosa.txt'));
    const rng = seededRng(20261213);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.isGrey ||
        phenotype.isRoan ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
      if (phenotype.isAppaloosa) {
        leopard++;
        if (genotype.LP_LeopardComplex === 'LP/LP') {
          lpHomozygous++;
        }
        bump(leopardNames, phenotype.colorName);
      } else {
        bump(counts, phenotype.colorName);
      }
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls the four coat families near the bead targets: leopard 86, bay 6, chestnut 5, black 3', () => {
    // 100,000 seeded rolls: one standard deviation of an 86% share is about 0.11 points; the sample
    // is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs((leopard / rolls) * 100 - 86)).toBeLessThan(0.4);
    nearTarget([...bayNames, ...sealBrownNames], 6, 0.25);
    nearTarget(sealBrownNames, 6 * (1 - bayKept), 0.25);
    nearTarget(chestnutNames, 5, 0.25);
    nearTarget(blackNames, 3, 0.2);
  });

  it('carries LP/LP on about 16 of every 100 horses and LP/lp on about 70', () => {
    expect(Math.abs((lpHomozygous / rolls) * 100 - 16)).toBeLessThan(0.5);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 2.94 * bayKept, 0.2);
    nearTarget(['Golden Bay'], 0.54 * bayKept, 0.12);
    nearTarget(['Blood Bay'], 0.72 * bayKept, 0.14);
    nearTarget(['Copper Bay'], 0.54 * bayKept, 0.12);
    nearTarget(['Mahogany Bay'], 0.96 * bayKept, 0.15);
    nearTarget(['Honey Bay'], 0.3 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 1.05)', () => {
    nearTarget(['Standard Chestnut'], 1.45, 0.15);
    nearTarget(['Red Chestnut'], 1.6, 0.15);
    nearTarget(['Light Chestnut'], 0.55, 0.12);
    nearTarget(['Golden Chestnut'], 0.35, 0.1);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 1.05, 0.15);
  });

  it('rolls the black shades: nonfading 2.31, fading 0.69', () => {
    nearTarget(['Nonfading Black'], 2.31, 0.18);
    nearTarget(['Fading Black'], 0.69, 0.12);
  });

  // Owner ruling Q-DESK-1252 (Equoria-2shnm; it authorises changing this check). Old contract: PATN1 alone chose
  // between eight patterned names and three others. New: one LP copy gives dark spots, two copies few or none,
  // and PATN1 much white. Percent of the leopard horses, from the breed's own gene shares.
  it('rolls leopard-complex coats by what LP and PATN1 give: the three Leopards 56.0, Blanket 17.7, Fewspot 12.8, Snowcap 4.0', () => {
    const patterned = [
      'Blanket',
      'Leopard',
      'Near Leopard',
      'Peacock Leopard',
      'Heavy Snowflake Leopard',
      'Light Snowflake Leopard',
      'Moderate Snowflake Leopard',
      'Heavy Frost Roan Varnish',
      'Light Frost Roan Varnish',
      'Moderate Frost Roan Varnish',
    ];
    const minimal = ['Varnish Roan', 'Fewspot Leopard', 'Snowcap'];
    for (const [name, percent] of [
      // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
      // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
      ['Leopard', 39.1713],
      ['Near Leopard', 13.98975],
      ['Peacock Leopard', 2.79795],
      ['Blanket', 17.703],
      ['Fewspot Leopard', 12.791],
      // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 (D1; it authorises these numbers). Old contract: two
      // copies of LP without PATN1 gave 25, 70 and 5 in 100. New: 35, 60 and 5, so Snowcap gives to the scattered names.
      ['Snowcap', 4.047],
      ['Varnish Roan', 4.75],
    ]) {
      const got = ((leopardNames.get(name) ?? 0) / leopard) * 100;
      expect([name, Math.abs(got - percent) < 0.8]).toEqual([name, true]);
    }
    // Together they still have the whole share Leopard had (Q-DESK-1284 A).
    const together = leopardGroup.reduce((sum, name) => sum + (leopardNames.get(name) ?? 0), 0);
    expect(Math.abs((together / leopard) * 100 - 55.959)).toBeLessThan(0.8);
    // every leopard coat is a real Appaloosa name from the shared lists
    expect([...leopardNames.keys()].filter(name => !patterned.includes(name) && !minimal.includes(name))).toEqual([]);
  });

  it('rolls only the named plain coats, never white, brindle, gray, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
