/**
 * American Warmblood: documented one-copy Champagne (Equoria-emkrd, Q-DESK-681 A), from Dot's color audit.
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Ch_Champagne locked to n/n, so Champagne could never roll.
 * Evidence: the AWSSR registry lists Cloud 9's I Woke Up Like This (AWSSR #2023040), described and photographed as
 * Classic Champagne, and AWSSR-registered offspring of a one-copy Champagne sire. It is known only from one or a few
 * registered horses, so it is a very rare roll of 1 in 200 founders (Q-DESK-681 A): Ch/n 0.005, never Ch/Ch. The audit's
 * other point applied here is Q-DESK-784 A (owner 2026-12-14): a very rare spotted (Leopard Complex) coat for registered
 * Appaloosa Sport Horses, which the AWSSR admits. Old contract: LP_LeopardComplex locked to lp/lp. New contract: one copy
 * only, LP/lp 0.005 (1 in 200 founders, Q-DESK-681 A), never LP/LP. The breed-data audit needs a Pattern 1 allele beside
 * any LP allele, so Pattern 1 is allowed one copy. Old contract: PATN1 0.5 (half of founders carried it hidden). New
 * ruling Q-DESK-790 A (owner 2026-12-15): founders carry the hidden full-spots gene about as rarely as the spotting gene,
 * PATN1/patn1 0.005 (1 in 200, matching LP). A carrier shows one of the 11 Leopard-complex names.
 * Camarillo White W4 and W22 (Q-DESK-612) and every other locus or weight are not changed.
 *
 * Later change (Equoria-7ffk9): old contract, founders rolled W4/w at 0.004 and the seed listed W4/w. New contract: no W4.
 * It is known only from one family of another breed and no registered horse of this breed is known to carry it
 * (Q-DESK-760). Its share goes to w/w (0.988 -> 0.992); W20 and W22 stay. With W4 gone no founder is named plain
 * "Dominant White"; the seed keeps that shade table for horses that already carry W4.
 *
 * Measured coverage (400000 rolls each; shares in per cent of founders; sd 0.011; tolerance 0.06 = 5.4 sd):
 *   family               founder share  stream             rolls   measured (this seed)  worst over seeds 1-5
 *   Champagne Ch/n       0.5            one shared stream  400000  0.498                 0.523 (+0.023, 2.1 sd)
 *   Leopard LP/lp        0.5            one shared stream  400000  0.487                 0.489 (-0.011, 1.0 sd)
 *   Pattern 1 PATN1/patn1 0.5           one shared stream  400000  0.502                 0.511 (+0.011, 1.0 sd)
 * The double copies (Ch/Ch, LP/LP, PATN1/PATN1) measured 0 on every seed.
 *
 * Each tolerance is at least 5 standard deviations of the sampling error of its stream (400000 rolls, sd 0.011 points
 * at 0.5 per cent). Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: W20
 * and Leopard Complex in one copy only in a new horse, and only a one-copy horse has a leopard name. New contract: a fifth of
 * the carriers have two copies, and every carrier has a leopard name with a shade set; no more horses carry either gene. This
 * replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Warmblood.txt');
const rolls = 400000;

/** The leopard names with a shade table of their own. */
const shadeTableNames = [
  'Varnish Roan',
  'Fewspot Leopard',
  'Snowcap',
  'Blanket',
  'Leopard',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
// Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: the breed's leopard
// horses have those names only. New: also these two, which read the Leopard shades.
const leopardNames = [...shadeTableNames, 'Near Leopard', 'Peacock Leopard'];

describe('American Warmblood one-copy Champagne and Leopard Complex (Equoria-emkrd)', () => {
  let profile;
  const counts = new Map();
  let champagneNames = 0;
  let notChampagneCarrier = 0;
  let missingShade = 0;
  let offList = 0;
  let leopardCarrierShown = 0;
  let leopardCarrierBadName = 0;
  let leopardNameNotCarrier = 0;
  let w4Founders = 0;
  let plainDominantWhite = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Warmblood.txt'));
    const rng = seededRng(20261218);
    const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`champagne:${genotype.Ch_Champagne}`);
      bump(`lp:${genotype.LP_LeopardComplex}`);
      bump(`patn1:${genotype.PATN1_Pattern1}`);
      if (genotype.W_DominantWhite.includes('W4')) {
        w4Founders++;
      }
      if (phenotype.colorName === 'Dominant White') {
        plainDominantWhite++;
      }
      const lpCarrier = genotype.LP_LeopardComplex !== 'lp/lp';
      if (leopardNames.includes(phenotype.colorName) && !lpCarrier) {
        leopardNameNotCarrier++;
      }
      if (lpCarrier && genotype.G_Gray === 'g/g' && !/^(Dominant )?White/.test(phenotype.colorName)) {
        leopardCarrierShown++;
        const readsLeopard = ['Near Leopard', 'Peacock Leopard'].includes(phenotype.colorName);
        const shades = profile.shadeBias[readsLeopard ? 'Leopard' : phenotype.colorName];
        if (!leopardNames.includes(phenotype.colorName) || !Object.hasOwn(shades ?? {}, phenotype.shade)) {
          leopardCarrierBadName++;
        }
      }
      if (/Champagne/.test(phenotype.colorName)) {
        champagneNames++;
        if (genotype.Ch_Champagne !== 'Ch/n') {
          notChampagneCarrier++;
        }
        if (!/Dun|Roan/.test(phenotype.colorName) && !profile.shadeBias[phenotype.colorName]) {
          missingShade++;
        }
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
  });

  it('rolls only genotypes the seed lists, never a double copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('champagne:Ch/Ch') ?? 0).toBe(0);
  });

  it('rolls one-copy Champagne on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('champagne:Ch/n') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('shows a Champagne color only on a one-copy carrier, with a shade set for each plain name', () => {
    expect(champagneNames).toBeGreaterThan(0);
    expect(notChampagneCarrier).toBe(0);
    expect(missingShade).toBe(0);
  });

  it('names the documented Classic Champagne on a one-copy carrier with a black base', () => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/n',
      Z_Silver: 'n/n',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Ch_Champagne: 'Ch/n',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toBe('Classic Champagne');
  });

  it('stores Leopard Complex exactly and rolls it on 1 in 200 horses (was none), a fifth of them LP/LP', () => {
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp', 'LP/lp', 'LP/LP']);
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.995, 'LP/lp': 0.004, 'LP/LP': 0.001 });
    expect(Object.keys(profile.shadeBias)).toEqual(expect.arrayContaining(shadeTableNames));
    expect(profile.allowedAlleles.PATN1_Pattern1).toEqual(['patn1/patn1', 'PATN1/patn1']);
    expect(profile.alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.995, 'PATN1/patn1': 0.005 });
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1.0);
    expect(profile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(1.0);
    // 4.2 sampling deviations of 0.1 percent in this stream.
    expect(Math.abs(share(counts.get('lp:LP/LP') ?? 0) - 0.1)).toBeLessThan(0.021);
    expect(Math.abs(share(counts.get('lp:LP/lp') ?? 0) - 0.4)).toBeLessThan(0.06);
  });

  it('rolls the hidden full-spots gene on 1 in 200 founders, never double (Q-DESK-790 A; was 1 in 2)', () => {
    expect(counts.get('patn1:PATN1/PATN1') ?? 0).toBe(0);
    expect(Math.abs(share(counts.get('patn1:PATN1/patn1') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('shows a Leopard-complex name only on a carrier, and a carrier shows one with a shade set', () => {
    expect(leopardNameNotCarrier).toBe(0);
    expect(leopardCarrierShown).toBeGreaterThan(0);
    expect(leopardCarrierBadName).toBe(0);
  });

  it('rolls no W4 founder, and no founder named plain Dominant White (Equoria-7ffk9)', () => {
    expect(w4Founders).toBe(0);
    expect(plainDominantWhite).toBe(0);
  });

  it('adds no other new locus and leaves coat weights, white genes and markings alone', () => {
    for (const locus of ['Prl_Pearl', 'EDXW', 'BR1_Brindle1', 'MFSD12_Mushroom']) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20', 'W22/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.992,
      'W20/w': 0.0032,
      'W22/w': 0.004,
      'W20/W20': 0.0008,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.88, 'n/Cr': 0.1, 'Cr/Cr': 0.02 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.78, 'G/g': 0.18, 'G/G': 0.04 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.6);
  });
});
