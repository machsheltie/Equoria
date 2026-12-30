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
 * the Morgan (and the Abaga, which has no weighted A) keep their own researched weights.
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

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises this change to an existing test): Sealskin needs cream, so
// it is a Seal Buckskin shade. Old contract: seven plain seal brown shades at 0.143. New contract: six, evenly.
const sealShades = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const sealShadeWeight = 0.167;
// Exempt: owner-approved At odds of their own (Saddlebred, Morgan, Abaga). The Abaga
// has no weighted A at all (a/a, At/a, At/At), so it is also outside bayBreeds.
const ownResearch = new Set(['American Saddlebred', 'Morgan', 'Abaga']);
// Breeds whose own wild bay odds came first (Q-DESK-649), scaled out of every pair.
// The Saddlebred and the Morgan left this set with Q-DESK-1098 B (Equoria-jjeol), and the Adaev with Q-DESK-1133 A
// (2026-12-24, Equoria-g3xl4; authorises this change to an existing test. Old contract: the Adaev kept the odds of
// Q-DESK-941): their wild bay odds are now the ones every other bay breed has.
const ownWildBay = new Set(['Abyssinian']);
// The seeds round each weight to 4 decimals (error e <= 0.00005 per term). The test recovers
// each breed's original A/A and A/a weight from the rounded new ones, so for A/A the
// deviation is 0.36*e1 - 0.64*e2 - 0.64*e3, at most 0.000082; the largest seed deviation
// is 0.00006. 0.0001 admits the rounding and nothing else: a split off by 0.0002 on a
// breed with a 2% A/A share, or by 0.02 on any breed, fails.
const splitTolerance = 0.0001;
const maxRolls = 20000;

const alleles = pair => pair.split('/');
const agoutiWeights = profile => profile.alleleWeights?.A_Agouti ?? {};
const carriesWeighted = (profile, allele) =>
  Object.entries(agoutiWeights(profile)).some(([pair, weight]) => alleles(pair).includes(allele) && weight > 0);

const isSealBased = colorName => /Seal/.test(colorName);

// Q-DESK-751 (Stacey, 2026-12-14; authorises this change to an existing test): a breed whose founders
// are always dominant white (every allowed W_DominantWhite pair carries W4, no non-white pair can
// roll) cannot show a seal brown founder, because the white hides the coat. It keeps its At alleles
// (every other assertion in this file still covers it); only the visible founder roll is exempt, and
// there the non-white allele is forced, as E is forced for a chestnut-only breed, so the real
// generator and color engine still prove seal brown can appear in a non-white descendant.
const isAlwaysWhite = profile => {
  const allowed = profile.allowedAlleles.W_DominantWhite ?? [];
  const weights = Object.entries(profile.alleleWeights?.W_DominantWhite ?? {});
  return (
    allowed.length > 0 &&
    allowed.every(pair => alleles(pair).includes('W4')) &&
    weights.filter(([, weight]) => weight > 0).every(([pair]) => alleles(pair).includes('W4'))
  );
};

// Q-DESK-792 A (Stacey, 2026-12-15; authorises this change to an existing test): the Camargue horse is treated
// like the Camarillo White exception. Every founder is grey (every allowed G_Gray pair carries G), so a seal
// brown founder cannot show; hidden bay and seal brown sit under the grey and no visible seal brown is
// required. It keeps its At alleles and Seal Brown shades (every other assertion here covers it); only the
// visible founder roll is exempt, and there G_Gray is forced to g/g so the real generator and color engine
// still prove seal brown shows in a non-grey descendant.
const isAlwaysGrey = profile => {
  const allowed = profile.allowedAlleles.G_Gray ?? [];
  const weights = Object.entries(profile.alleleWeights?.G_Gray ?? {});
  return (
    allowed.length > 0 &&
    allowed.every(pair => alleles(pair).includes('G')) &&
    weights.filter(([, weight]) => weight > 0).every(([pair]) => alleles(pair).includes('G'))
  );
};

// Q-DESK-680 A (Stacey, 2026-12-14; Equoria-wboyb; authorises this change to an existing test): a breed stands for its
// main studbook, and the American Cream Draft's takes only chestnut-based horses with Champagne. Old contract: a breed
// was chestnut-only when its allowed pairs had no E, and the American Cream Draft started bay and seal brown horses. New
// contract: it is chestnut-only when no E pair has a starting weight; the American Cream Draft is one of them, and its
// allowed E and At still reach the foals of owned horses. Equoria-ivxf3 (owner ruling 2026-12-30): its file allows no E
// any more, so only its At is left, which shows in a crossbred descendant.
const startsBlackBased = profile =>
  Object.entries(profile.alleleWeights?.E_Extension ?? {}).some(
    ([pair, weight]) => alleles(pair).includes('E') && weight > 0,
  );

// Q-DESK-680 A (Stacey, 2026-12-14; Equoria-wboyb; authorises this change to an existing test): the main studbook of the
// American Cream Draft takes only horses with Champagne, so every founder carries Ch, and seal brown with Champagne is
// named Sable Champagne. Old contract: its founders could lack Champagne, so one had to read seal brown. New contract:
// only the visible founder roll is exempt, and there Ch_Champagne is forced to n/n, so the real generator and color engine
// still prove seal brown shows in a descendant without Champagne. Owner ruling 2026-12-30 (chat-1230-cream-draft,
// Equoria-ivxf3; authorises this change): old contract, the breed also had to allow n/n, for its own foals. New: its foals
// always have Champagne, so that descendant is a crossbred one and the starting weights alone decide.
const isAlwaysChampagne = profile => {
  const weighted = Object.entries(profile.alleleWeights?.Ch_Champagne ?? {}).filter(([, weight]) => weight > 0);
  return weighted.length > 0 && weighted.every(([pair]) => alleles(pair).includes('Ch'));
};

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

  it('splits every A genotype by the ruled fractions in every bay breed without its own seal brown research', () => {
    // Recover the pre-ruling weights: original A/A p = A/A + A/At + At/At and
    // original A/a q = A/a + At/a. The ruling then fixes each new pair:
    //   A/A 0.64p, A/At 0.32p, At/At 0.04p; A/a 0.8q, At/a 0.2q.
    const off = [];
    const covered = bayBreeds.filter(name => !ownResearch.has(name));
    expect(covered.length).toBeGreaterThan(340);
    for (const name of covered) {
      const weights = { ...agoutiWeights(profiles.get(name)) };
      // Owner ruling 2026-12-22 (Equoria-j6cg4; authorises this change to an existing test): every bay
      // breed also carries wild bay, A+. Its share came out of A/A and A/a, one for one, after the seal
      // brown split, so it is put back before the split is checked. Old contract: no A+ in these breeds.
      if (!ownWildBay.has(name)) {
        // A chestnut-only breed (no E) can never show bay, so it needs no wild bay.
        const canRollBlackPigment = profiles
          .get(name)
          .allowedAlleles.E_Extension.some(pair => alleles(pair).includes('E'));
        for (const [plain, wild] of [
          ['A/A', 'A+/A'],
          ['A/a', 'A+/a'],
        ]) {
          if (canRollBlackPigment && weights[plain] > 0 && !(weights[wild] > 0)) {
            off.push(`${name}: ${wild} has no weight, so this ${plain} never gives wild bay`);
          }
          weights[plain] = (weights[plain] ?? 0) + (weights[wild] ?? 0);
        }
      }
      const w = pair => weights[pair] ?? 0;
      const originalAA = w('A/A') + w('A/At') + w('At/At');
      const originalAa = w('A/a') + w('At/a');
      const ruled = {
        'A/A': 0.64 * originalAA,
        'A/At': 0.32 * originalAA,
        'At/At': 0.04 * originalAA,
        'A/a': 0.8 * originalAa,
        'At/a': 0.2 * originalAa,
      };
      for (const [pair, expected] of Object.entries(ruled)) {
        if (Math.abs(w(pair) - expected) > splitTolerance) {
          off.push(`${name} ${pair}: ${w(pair)} (ruled ${expected.toFixed(5)})`);
        }
      }
    }
    expect(off).toEqual([]);
  });

  // Owner ruling 2026-12-15 (Stacey, chat; authorises this change to an existing test): the Saddlebred and the Morgan carry the wild bay
  // allele A+ at the Abyssinian's rates (A+/A+ 0.0020, A+/A 0.0120, A+/a 0.0323); their own researched
  // weights are scaled by 0.9537 to make room (4 decimals, the rounding remainder on a/a). Old contract:
  // no A+ and the unscaled weights (Saddlebred a/a 0.268, A/a 0.37, A/A 0.22, A/At 0.036, At/At 0.01,
  // At/a 0.096; Morgan a/a 0.293, A/a 0.41, A/A 0.143, A/At 0.061, At/At 0.006, At/a 0.087).
  // Owner ruling Q-DESK-1098 B (2026-12-24, Equoria-jjeol; authorises this change to an existing test): the two breeds
  // are as rare in Wild Bay as other breeds. Old contract: the scaled weights above with A+ at the Abyssinian's rates.
  // New contract: their own unscaled weights, with A+ taken from A/A and A/a only, 1% of each, as for every other bay
  // breed (Equoria-j6cg4). Every At weight is their researched one again.
  it('keeps the exempt breeds out of the split: Saddlebred, Morgan and Abaga hold their own At odds', () => {
    expect(profiles.get('American Saddlebred').alleleWeights.A_Agouti).toEqual({
      'a/a': 0.268,
      'A/a': 0.3663,
      'A/A': 0.2178,
      'A/At': 0.036,
      'At/At': 0.01,
      'At/a': 0.096,
      'A+/A': 0.0022,
      'A+/a': 0.0037,
    });
    expect(profiles.get('Morgan').alleleWeights.A_Agouti).toEqual({
      'a/a': 0.293,
      'A/a': 0.4059,
      'A/A': 0.14157,
      'A/At': 0.061,
      'At/At': 0.006,
      'At/a': 0.087,
      'A+/A': 0.00143,
      'A+/a': 0.0041,
    });
    expect(profiles.get('Abaga').alleleWeights.A_Agouti).toEqual({ 'a/a': 0.974, 'At/a': 0.0258, 'At/At': 0.0002 });
    expect(bayBreeds).toContain('American Saddlebred');
    expect(bayBreeds).toContain('Morgan');
    expect(bayBreeds).not.toContain('Abaga');
  });

  it('keeps every A_Agouti weight map summing to 1', () => {
    const off = [...profiles.entries()]
      .map(([name, profile]) => [name, Object.values(agoutiWeights(profile)).reduce((s, w) => s + w, 0)])
      .filter(([, sum]) => Math.abs(sum - 1) > 1e-9);
    expect(off).toEqual([]);
  });

  it('gives every bay breed a Seal Brown shade map listing every shade it has', () => {
    const missing = bayBreeds.filter(name => {
      const shades = profiles.get(name).shadeBias?.['Seal Brown'];
      return !shades || !sealShades.every(shade => shades[shade] > 0);
    });
    expect(missing).toEqual([]);
  });

  it('weights the Seal Brown shades equally in every breed the ruling covers', () => {
    const off = [];
    for (const name of bayBreeds.filter(n => !ownResearch.has(n))) {
      const shades = profiles.get(name).shadeBias['Seal Brown'];
      if (Object.keys(shades).sort().join() !== [...sealShades].sort().join()) {
        off.push(`${name}: shades ${Object.keys(shades).join(',')}`);
        continue;
      }
      for (const shade of sealShades) {
        if (shades[shade] !== sealShadeWeight) {
          off.push(`${name} ${shade}: ${shades[shade]}`);
        }
      }
    }
    expect(off).toEqual([]);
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
    const alwaysWhite = [];
    const alwaysGrey = [];
    const alwaysChampagne = [];
    for (const name of bayBreeds) {
      const profile = profiles.get(name);
      const whiteFounders = isAlwaysWhite(profile);
      if (whiteFounders) {
        alwaysWhite.push(name);
      }
      const greyFounders = isAlwaysGrey(profile);
      if (greyFounders) {
        alwaysGrey.push(name);
      }
      const champagneFounders = isAlwaysChampagne(profile);
      if (champagneFounders) {
        alwaysChampagne.push(name);
      }
      const showsBlackPigment = startsBlackBased(profile);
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
        if (whiteFounders) {
          // Q-DESK-751: the white founder shows white, never seal; its non-white descendant
          // (w/w) shows the At it carries.
          genotype.W_DominantWhite = 'w/w';
        }
        if (greyFounders) {
          // Q-DESK-792 A: the grey founder shows grey, never seal; its non-grey (g/g) descendant
          // shows the At it carries.
          genotype.G_Gray = 'g/g';
        }
        if (champagneFounders) {
          // Q-DESK-680 A: the Champagne founder never reads seal brown; its descendant without
          // Champagne (n/n) shows the At it carries.
          genotype.Ch_Champagne = 'n/n';
        }
        found = isSealBased(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
      if (!found) {
        never.push(name);
      }
    }
    expect(never).toEqual([]);
    expect(chestnutOnly.sort()).toEqual(['American Cream Draft', 'Gidran', 'Haflinger', 'Suffolk Punch']);
    expect(alwaysWhite.sort()).toEqual(['Camarillo White Horse']);
    expect(alwaysGrey.sort()).toEqual(['Camargue horse']);
    expect(alwaysChampagne.sort()).toEqual(['American Cream Draft']);
  });
});
