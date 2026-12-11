/**
 * Every bay breed can be seal brown (Equoria-2raf5).
 *
 * Owner ruling 2026-12-11 (Q-DESK-672): "Any breed that carries bay should carry
 * seal." Seal brown is the At allele of A_Agouti. Before this ruling only the
 * Abaga, the American Saddlebred and the Morgan allowed At.
 *
 * Rarity (Claude's decision, recorded on the bead): 20% of each breed's A allele
 * copies moved to At, genotype by genotype (A/A p -> A/A 0.64p, A/At 0.32p,
 * At/At 0.04p; A/a q -> A/a 0.8q, At/a 0.2q; a/a unchanged). The Saddlebred and
 * the Morgan keep their own researched weights.
 *
 * Reads every real seed file and drives the real genotype generator and color
 * engine with a seeded RNG; nothing is mocked.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');

const sealShades = ['standard', 'dark', 'light', 'sealskin', 'black', 'mahogany', 'chocolate'];
// Bred before the ruling with their own sourced agouti weights.
const ownResearch = new Set(['American Saddlebred', 'Morgan USA']);
const maxRolls = 20000;

const alleles = pair => pair.split('/');
const agoutiWeights = profile => profile.alleleWeights?.A_Agouti ?? {};
const carriesWeighted = (profile, allele) =>
  Object.entries(agoutiWeights(profile)).some(([pair, weight]) => alleles(pair).includes(allele) && weight > 0);

/** Share of allele copies in the breed's A_Agouti genotype weights. */
function alleleShare(profile, allele) {
  let share = 0;
  for (const [pair, weight] of Object.entries(agoutiWeights(profile))) {
    share += (alleles(pair).filter(a => a === allele).length / 2) * weight;
  }
  return share;
}

const isSealBased = colorName => /Seal/.test(colorName);

describe('every bay breed can be seal brown (owner ruling 2026-12-11, Q-DESK-672)', () => {
  const profiles = new Map();
  let bayBreeds;

  beforeAll(() => {
    for (const file of readdirSync(breedsDir).filter(f => f.endsWith('.txt'))) {
      const { name, profile } = parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file);
      profiles.set(name, profile);
    }
    bayBreeds = [...profiles.keys()].filter(name => carriesWeighted(profiles.get(name), 'A')).sort();
  });

  it('reads every breed and finds the bay breeds', () => {
    expect(profiles.size).toBeGreaterThan(350);
    expect(bayBreeds.length).toBeGreaterThan(350);
  });

  it('every breed with a weighted A allows At and weights it above zero', () => {
    const missing = bayBreeds.filter(name => {
      const profile = profiles.get(name);
      const allowed = profile.allowedAlleles.A_Agouti ?? [];
      const allowedAt = allowed.some(pair => alleles(pair).includes('At'));
      const weightedPairsAllowed = Object.entries(agoutiWeights(profile))
        .filter(([pair, weight]) => alleles(pair).includes('At') && weight > 0)
        .every(([pair]) => allowed.includes(pair));
      return !(allowedAt && carriesWeighted(profile, 'At') && weightedPairsAllowed);
    });
    expect(missing).toEqual([]);
  });

  it('spells the new pairs the way the Saddlebred does: A/At, At/At, At/a', () => {
    const spelled = new Set(['A/At', 'At/At', 'At/a']);
    const odd = bayBreeds.flatMap(name =>
      Object.keys(agoutiWeights(profiles.get(name)))
        .filter(pair => alleles(pair).includes('At') && !spelled.has(pair))
        .map(pair => `${name}: ${pair}`),
    );
    expect(odd).toEqual([]);
  });

  it('moves 20% of the A copies to At in every bay breed without its own seal brown research', () => {
    const off = bayBreeds
      .filter(name => !ownResearch.has(name))
      .map(name => {
        const profile = profiles.get(name);
        const at = alleleShare(profile, 'At');
        return [name, at / (at + alleleShare(profile, 'A'))];
      })
      .filter(([, ratio]) => Math.abs(ratio - 0.2) > 0.001);
    expect(off).toEqual([]);
  });

  it('keeps every A_Agouti weight map summing to 1', () => {
    const off = [...profiles.entries()]
      .map(([name, profile]) => [name, Object.values(agoutiWeights(profile)).reduce((s, w) => s + w, 0)])
      .filter(([, sum]) => Math.abs(sum - 1) > 1e-9);
    expect(off).toEqual([]);
  });

  it('gives every bay breed a Seal Brown shade map listing all seven shades', () => {
    const missing = bayBreeds.filter(name => {
      const shades = profiles.get(name).shadeBias?.['Seal Brown'];
      return !shades || !sealShades.every(shade => shades[shade] > 0);
    });
    expect(missing).toEqual([]);
  });

  it('leaves the black-only Arabo-Friesian without bay or seal brown', () => {
    const profile = profiles.get('Arabo-Friesian');
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'a/a': 1.0 });
    expect(profile.shadeBias['Seal Brown']).toBeUndefined();
    expect(bayBreeds).not.toContain('Arabo-Friesian');
  });

  it('every bay breed rolls a seal brown horse through the real generator and color engine', () => {
    const never = [];
    const chestnutOnly = [];
    for (const name of bayBreeds) {
      const profile = profiles.get(name);
      const showsBlackPigment = (profile.allowedAlleles.E_Extension ?? []).some(pair => alleles(pair).includes('E'));
      if (!showsBlackPigment) {
        chestnutOnly.push(name);
      }
      const rng = seededRng(20261211);
      let found = false;
      for (let i = 0; i < maxRolls && !found; i++) {
        const genotype = generateGenotype(profile, rng);
        if (!showsBlackPigment) {
          // A chestnut-only breed hides its agouti; its At shows in a foal that
          // inherits E from a black-based parent of another breed.
          genotype.E_Extension = 'E/e';
        }
        found = isSealBased(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
      if (!found) {
        never.push(name);
      }
    }
    expect(never).toEqual([]);
    expect(chestnutOnly.sort()).toEqual(['Gidran', 'Haflinger', 'Suffolk Punch']);
  });
});
