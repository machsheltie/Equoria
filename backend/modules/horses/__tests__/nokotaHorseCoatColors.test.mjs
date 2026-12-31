/**
 * Nokota horse founder color step (Equoria-0j9ot, Q-DESK-682 B), from Dot's color audit. Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): A_Agouti a/a 0.40, A/a 0.32, A/A 0.128, A/At 0.064, At/At 0.008, At/a 0.08;
 * E_Extension unchanged (E_ 0.90, e/e 0.10). Base colors before roan, gray and the other modifiers: Bay family
 * 54, Black 36, Chestnut 10 of the starting horses. Independently weighted, that put Bay Roan ahead of Blue Roan
 * (about 0.46 : 0.36 of the roans).
 * Research direction (never copied as a target): the Nokota Horse Conservancy names Blue Roan, Black and Gray as the
 * characteristic colors. It gives no shares.
 * New contract: one step toward Black, under the five-point cap: a/a 0.40 -> 0.45 (Black 36 -> 40.5, Bay family
 * 54 -> 49.5), the other Agouti weights scaled by 0.55 / 0.6 so the Seal Brown split of the bay family stays the same;
 * the derived bay-to-black mean is 549 (generator rule). Roan 0.42, Gray 0.15, Cream, Dun, Sabino 1, the markings and
 * every other key are untouched. No Tobiano: the Conservancy calls it a crossbreeding outcome.
 *
 * Frame Overo (Equoria-zzaox, Q-DESK-763): the Conservancy's Nokota Type page lists frame overos, with sabinos, as
 * characteristic of the breed, and its registry requires every stallion owner to report a Lethal White Overo test, so
 * Frame is allowed. No source gives a share; the rough estimate is one copy (O/n) in 5 of 100 founders, a minority
 * pattern behind blue roan, black and gray. O/O (lethal white) is disallowed and never rolled.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Nokota horse.txt');
const rolls = 400000;

// The old contract's constants (the seed before Equoria-0j9ot).
const old = { 'a/a': 0.4, 'A/a': 0.32, 'A/A': 0.128, 'A/At': 0.064, 'At/At': 0.008, 'At/a': 0.08 };
const extensionDominant = 0.9; // E/E 0.5 + E/e 0.4, unchanged
const sealShare = old['At/At'] + old['At/a']; // of all Agouti weight, old
const oldBlackBase = extensionDominant * old['a/a'];
const oldBayFamilyBase = extensionDominant * (1 - old['a/a']);

describe('Nokota horse coat colors (Equoria-0j9ot, Equoria-zzaox)', () => {
  let profile;
  const genotypeCounts = new Map();
  const names = new Map();
  let offList = 0;
  let frameCopies = 0;
  let doubleFrame = 0;
  let frameNamed = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Nokota horse.txt'));
    const rng = seededRng(20261214);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.O_FrameOvero === 'O/n') {
        frameCopies++;
      }
      if (genotype.O_FrameOvero === 'O/O') {
        doubleFrame++;
      }
      if (phenotype.hasFrameOvero) {
        frameNamed++;
      }
      const black = genotype.E_Extension !== 'e/e' && genotype.A_Agouti === 'a/a';
      const chestnut = genotype.E_Extension === 'e/e';
      bump(genotypeCounts, black ? 'base:black' : chestnut ? 'base:chestnut' : 'base:bay');
      bump(names, phenotype.isGrey ? 'GRAY' : phenotype.colorName);
    }
  }, 120000);

  const baseShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;
  const nameCount = list => list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0);

  it('parses the Nokota horse seed and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(offList).toBe(0);
  });

  it('stores the stepped Agouti weights exactly, keeps the Seal Brown split and the derived mean', () => {
    const a = profile.alleleWeights.A_Agouti;
    expect(a).toEqual({
      'a/a': 0.45,
      'A/a': 0.2905,
      'A/A': 0.1161,
      'A/At': 0.0587,
      'At/At': 0.0073,
      'At/a': 0.0733,
      'A+/A': 0.0012,
      'A+/a': 0.0029,
    });
    expect(Object.values(a).reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 12);
    // Seal Brown carriers (At/At, At/a) keep their old share of the bay family within rounding.
    const newSeal = (a['At/At'] + a['At/a']) / (1 - a['a/a']);
    expect(Math.abs(newSeal - sealShare / (1 - old['a/a']))).toBeLessThan(0.0005);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 547, status: 'derived' });
    expect(ruleComputedMeans(profile).bayBlackDistribution).toBe(547);
  });

  it('rolls the base colors at the new shares: Black 40.5, Bay family 49.5, Chestnut 10', () => {
    expect(Math.abs(baseShare('base:black') - 40.5)).toBeLessThan(0.35);
    expect(Math.abs(baseShare('base:bay') - 49.5)).toBeLessThan(0.35);
    expect(Math.abs(baseShare('base:chestnut') - 10)).toBeLessThan(0.25);
  });

  it('puts Blue Roan level with Bay Roan; the old seed left it well behind', () => {
    const blueRoan = nameCount(['Blue Roan']);
    const bayRoan = nameCount(['Bay Roan']);
    const ratio = blueRoan / bayRoan;
    // New weights give 0.405 : (0.495 x 0.8533) = 0.96; the old ones gave 0.36 : (0.54 x 0.8533) = 0.78.
    expect([ratio > 0.9 && ratio < 1.03, ratio.toFixed(3)]).toEqual([true, ratio.toFixed(3)]);
    const oldRatio = oldBlackBase / (oldBayFamilyBase * (1 - sealShare / (1 - old['a/a'])));
    expect(oldRatio).toBeLessThan(0.8);
  });

  it('moves no base family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const a = profile.alleleWeights.A_Agouti;
    const black = extensionDominant * a['a/a'];
    const bayFamily = extensionDominant * (1 - a['a/a']);
    expect(black - oldBlackBase).toBeGreaterThan(0.04);
    expect(Math.abs(black - oldBlackBase)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - oldBayFamilyBase)).toBeLessThanOrEqual(cap);
  });

  it('leaves Gray, Roan, Dun, Sabino 1 and the markings alone, holds the ruled Cream, and adds no Tobiano', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.58, 'Rn/rn': 0.42 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.92, 'SB1/n': 0.08 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
    expect(names.get('GRAY') / rolls).toBeGreaterThan(0.145);
    expect(names.get('GRAY') / rolls).toBeLessThan(0.155);
  });

  it('allows Frame Overo as one copy only: O/n at 5 of 100 founders, O/O disallowed (Q-DESK-763)', () => {
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.95, 'O/n': 0.05 });
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'] });
  });

  it('rolls Frame at about 5 per cent of founders and never a double copy', () => {
    expect(doubleFrame).toBe(0);
    const share = frameCopies / rolls;
    expect(share).toBeGreaterThan(0.047);
    expect(share).toBeLessThan(0.053);
    expect(frameNamed).toBeGreaterThan(0);
  });
});
