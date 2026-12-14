/**
 * Anglo-Arabian color corrections from Dot's audit (Equoria-bjt1q). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Tobiano to/to only, Cream n/n only, Grey 38% (g/g 0.62, G/g 0.30, G/G 0.08).
 * Evidence (registered Anglo-Arabian horses, Q-DESK-786 B counts a registered cross): a tested one-copy Tobiano main-book
 * horse (ANAA 2026 directory) and Tobiano and single-Cream offspring in a registered family (Gossett et al. 2025). Both
 * are occurrences of a known gene, not frequencies.
 * New contract:
 *   - Tobiano TO/to is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A.
 *   - Single Cream n/Cr is a very rare founder roll, about 1 in 200 (0.005), per Q-DESK-681 A. The evidence is red-base
 *     (Palomino) offspring; the engine gives the gene to any base, so Buckskin, Smoky Black and Seal Buckskin also roll.
 *   - Grey moves ONE 5-point step down per Q-DESK-682 B (38% -> 33%: G/g 0.30 -> 0.26, G/G 0.08 -> 0.07, g/g 0.62 -> 0.67),
 *     in the direction of IFCE-record counts (Equisearch, roughly 10% Grey), never to a quoted number.
 * Not changed here: Roan (waits on Dot color research, Q-DESK-752/684), white markings (Q-DESK-683), Sabino 1, Dun,
 * Frame, Champagne, Silver, dominant white (the linked W35/W37 route already lives in the founder-provenance rule),
 * agouti, extension, shades. There is no Roan, no true Dun and no double Cream in this breed, so the Seal Brown Roan, Seal
 * Dun, Seal Brown Dunskin and double-Cream coats cannot roll; Seal Buckskin is the one Cream coat on the Seal Brown base.
 * Each tolerance is at least 4 standard deviations of the sampling error of its own seeded stream.
 * Shade checks (fix round 1): forced-loci streams (no Grey, no Cream, no Tobiano; Extension and Agouti fixed to one base
 * family) check the stored shades inside Chestnut (200k rolls: Light 30, Red 40, Dark with Liver 30; tolerance 0.64),
 * Bay (200k: Golden 30, Standard 40, Mahogany 30; 0.56), Black (100k: Fading 50, Nonfading 50; 1.2) and Seal Brown (60k:
 * seven shades at 14.2857; 1.8). Those within-family tolerances equal 0.15 points of a whole-breed share once multiplied
 * by the base family's share of the breed (Chestnut 23.3, Bay 26.8, Black 12.1, Seal Brown 4.4 per cent, non-Grey, non-Cream).
 * Whole-breed family shares (400k rolls of Grey, Cream, Extension and Agouti) are checked at those tolerances too; they
 * are what moves with the Grey step, so the shade checks fail on the old seed through them.
 * The single-Cream base split (Palomino 35, Smoky Black 18.2, Buckskin 40.248, Seal Buckskin 6.552) is checked at 0.15
 * on a 1.8M-roll Extension and Agouti stream. Worst deviation across six seeds: Chestnut 0.102, Bay 0.102, Black 0.278,
 * Seal Brown 0.378, Cream split 0.0955, base families 0.156, 0.089, 0.036, 0.044. The file takes about two minutes, so its setup timeout is 260 s.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Anglo-Arabian.txt');
const locusRolls = 400000;
const fullRolls = 400000;
const forcedRolls = 500000;
const shadeRolls = 200000;
const blackRolls = 100000;
const sealRolls = 60000;
const creamSplitRolls = 1800000;
const baseRolls = 400000;

// Forced-loci profile: no Grey, no Cream, no Tobiano, Extension and Agouti fixed to one base family. Equal weights are
// used inside the family on purpose; the shade share does not depend on them.
const forceFamily = (profile, extension, agouti) => {
  const forcedProfile = JSON.parse(JSON.stringify(profile));
  const fix = (locus, alleles) => {
    forcedProfile.allowedAlleles[locus] = alleles;
    forcedProfile.alleleWeights[locus] = Object.fromEntries(alleles.map(a => [a, 1 / alleles.length]));
  };
  fix('G_Gray', ['g/g']);
  fix('Cr_Cream', ['n/n']);
  fix('TO_Tobiano', ['to/to']);
  fix('E_Extension', extension);
  if (agouti) {
    fix('A_Agouti', agouti);
  }
  return forcedProfile;
};

describe('Anglo-Arabian Tobiano, single Cream and Grey step (Equoria-bjt1q)', () => {
  let profile;
  let parsedName;
  const grey = new Map();
  const tobiano = new Map();
  const cream = new Map();
  let fullGrey = 0;
  let fullTobiano = 0;
  let offList = 0;
  const forced = new Map();
  let forcedTobianoAll = true;
  let chestnutShades;
  let bayShades;
  let blackShades;
  let sealShades;
  const greyNames = new Set();
  const creamSplit = { chestnut: 0, black: 0, bay: 0, seal: 0 };
  const creamClassNames = new Map();
  const baseShare = { chestnut: 0, black: 0, bay: 0, seal: 0 };

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Anglo-Arabian.txt');
    profile = parsed.profile;
    parsedName = parsed.name;
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    const only = locus => ({
      ...profile,
      allowedAlleles: { [locus]: profile.allowedAlleles[locus] },
      alleleWeights: { [locus]: profile.alleleWeights[locus] },
    });

    let rng = seededRng(20261791);
    for (let i = 0; i < locusRolls; i++) {
      bump(grey, generateGenotype(only('G_Gray'), rng).G_Gray);
    }
    rng = seededRng(20261792);
    for (let i = 0; i < locusRolls; i++) {
      bump(tobiano, generateGenotype(only('TO_Tobiano'), rng).TO_Tobiano);
    }
    rng = seededRng(20261793);
    for (let i = 0; i < locusRolls; i++) {
      bump(cream, generateGenotype(only('Cr_Cream'), rng).Cr_Cream);
    }

    rng = seededRng(20261794);
    for (let i = 0; i < fullRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (phenotype.isGrey) {
        fullGrey++;
      }
      if (phenotype.hasTobiano) {
        fullTobiano++;
      }
    }

    // Forced single Cream on a non-grey coat: the small family checked within itself.
    rng = seededRng(20261795);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), Cr_Cream: 'n/Cr', G_Gray: 'g/g' };
      bump(forced, calculateBreedPhenotype(genotype, profile, rng).colorName);
    }

    // Forced TO/to: every such horse shows Tobiano.
    rng = seededRng(20261796);
    for (let i = 0; i < 20000; i++) {
      const genotype = { ...generateGenotype(profile, rng), TO_Tobiano: 'TO/to', G_Gray: 'g/g' };
      if (!calculateBreedPhenotype(genotype, profile, rng).hasTobiano) {
        forcedTobianoAll = false;
      }
    }

    const rollNames = (forcedProfile, seed, rolls) => {
      const names = new Map();
      const familyRng = seededRng(seed);
      for (let i = 0; i < rolls; i++) {
        bump(
          names,
          calculateBreedPhenotype(generateGenotype(forcedProfile, familyRng), forcedProfile, familyRng).colorName,
        );
      }
      return names;
    };
    // Per-shade checks inside each base family that the Grey step shifts, from forced-loci streams (Equoria-bjt1q).
    chestnutShades = rollNames(forceFamily(profile, ['e/e']), 20261797, shadeRolls);
    bayShades = rollNames(forceFamily(profile, ['E/e', 'E/E'], ['A/a', 'A/A', 'A/At']), 20261798, shadeRolls);
    blackShades = rollNames(forceFamily(profile, ['E/e', 'E/E'], ['a/a']), 20261799, blackRolls);
    sealShades = rollNames(forceFamily(profile, ['E/e', 'E/E'], ['At/At', 'At/a']), 20261800, sealRolls);

    // Grey coat names: every Grey genotype shows a Grey coat on every base family.
    rng = seededRng(20261801);
    for (const grey of ['G/g', 'G/G']) {
      for (const [extension, agouti] of [
        [['e/e']],
        [['E/e', 'E/E'], ['a/a']],
        [['E/e', 'E/E'], ['A/a']],
        [['E/e', 'E/E'], ['At/a']],
      ]) {
        const greyProfile = forceFamily(profile, extension, agouti);
        greyProfile.allowedAlleles.G_Gray = [grey];
        greyProfile.alleleWeights.G_Gray = { [grey]: 1 };
        for (let i = 0; i < 5000; i++) {
          const phenotype = calculateBreedPhenotype(generateGenotype(greyProfile, rng), greyProfile, rng);
          greyNames.add(phenotype.isGrey ? phenotype.colorName : 'NOT GREY');
        }
      }
    }

    // Single Cream by base family: each family maps to one named coat, and the base split is rolled from Extension and
    // Agouti alone (the Cream gene sits on top of whichever base the horse has).
    for (const [family, extension, agouti] of [
      ['chestnut', ['e/e'], ['a/a']],
      ['black', ['E/E'], ['a/a']],
      ['bay', ['E/E'], ['A/a']],
      ['seal', ['E/E'], ['At/a']],
    ]) {
      const creamProfile = forceFamily(profile, extension, agouti);
      creamProfile.allowedAlleles.Cr_Cream = ['n/Cr'];
      creamProfile.alleleWeights.Cr_Cream = { 'n/Cr': 1 };
      creamClassNames.set(family, rollNames(creamProfile, 20261802, 2000));
    }
    // Whole-breed base families (non-Grey, non-Cream): Grey, Cream, Extension and Agouti rolled together.
    const baseProfile = {
      ...profile,
      allowedAlleles: Object.fromEntries(
        ['G_Gray', 'Cr_Cream', 'E_Extension', 'A_Agouti'].map(locus => [locus, profile.allowedAlleles[locus]]),
      ),
      alleleWeights: Object.fromEntries(
        ['G_Gray', 'Cr_Cream', 'E_Extension', 'A_Agouti'].map(locus => [locus, profile.alleleWeights[locus]]),
      ),
    };
    rng = seededRng(20261804);
    for (let i = 0; i < baseRolls; i++) {
      const g = generateGenotype(baseProfile, rng);
      if (g.G_Gray !== 'g/g' || g.Cr_Cream !== 'n/n') {
        continue;
      }
      if (g.E_Extension === 'e/e') {
        baseShare.chestnut++;
      } else if (g.A_Agouti === 'a/a') {
        baseShare.black++;
      } else if (['At/At', 'At/a'].includes(g.A_Agouti)) {
        baseShare.seal++;
      } else {
        baseShare.bay++;
      }
    }
    const splitProfile = {
      ...profile,
      allowedAlleles: { E_Extension: profile.allowedAlleles.E_Extension, A_Agouti: profile.allowedAlleles.A_Agouti },
      alleleWeights: { E_Extension: profile.alleleWeights.E_Extension, A_Agouti: profile.alleleWeights.A_Agouti },
    };
    rng = seededRng(20261803);
    for (let i = 0; i < creamSplitRolls; i++) {
      const { E_Extension: e, A_Agouti: a } = generateGenotype(splitProfile, rng);
      if (e === 'e/e') {
        creamSplit.chestnut++;
      } else if (a === 'a/a') {
        creamSplit.black++;
      } else if (['At/At', 'At/a'].includes(a)) {
        creamSplit.seal++;
      } else {
        creamSplit.bay++;
      }
    }
  }, 260000);

  const pct = (map, key, total) => ((map.get(key) ?? 0) / total) * 100;

  it('parses the Anglo-Arabian seed and rolls only genotypes it lists', () => {
    expect(parsedName).toBe('Anglo-Arabian');
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(offList).toBe(0);
  });

  it('stores the corrected weights exactly', () => {
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.67, 'G/g': 0.26, 'G/G': 0.07 });
  });

  it('rolls Grey one 5-point step down: 33 per cent in the family, each genotype at its weight', () => {
    expect(Math.abs(pct(grey, 'g/g', locusRolls) - 67)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/g', locusRolls) - 26)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/G', locusRolls) - 7)).toBeLessThan(0.3);
    expect(Math.abs(pct(grey, 'G/g', locusRolls) + pct(grey, 'G/G', locusRolls) - 33)).toBeLessThan(0.3);
  });

  it('shows the Grey family at 33 per cent of full-roll phenotypes', () => {
    expect(Math.abs((fullGrey / fullRolls) * 100 - 33)).toBeLessThan(0.3);
  });

  it('rolls Tobiano TO/to about 1 in 200 and shows it, never a double copy', () => {
    expect(Math.abs(pct(tobiano, 'TO/to', locusRolls) - 0.5)).toBeLessThan(0.06);
    expect(tobiano.get('TO/to')).toBeGreaterThan(0);
    expect(tobiano.has('TO/TO')).toBe(false);
    expect(Math.abs((fullTobiano / fullRolls) * 100 - 0.5)).toBeLessThan(0.06);
    expect(forcedTobianoAll).toBe(true);
  });

  it('rolls single Cream n/Cr about 1 in 200, never a double copy', () => {
    expect(Math.abs(pct(cream, 'n/Cr', locusRolls) - 0.5)).toBeLessThan(0.06);
    expect(cream.get('n/Cr')).toBeGreaterThan(0);
    expect(cream.has('Cr/Cr')).toBe(false);
  });

  it('single Cream shows only its four coats, each by name, shares within the Cream family', () => {
    expect([...forced.keys()].sort()).toEqual(['Classic Buckskin', 'Classic Palomino', 'Seal Buckskin', 'Smoky Black']);
    expect(Math.abs(pct(forced, 'Classic Palomino', forcedRolls) - 35)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Smoky Black', forcedRolls) - 18.2)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Classic Buckskin', forcedRolls) - 40.3)).toBeLessThan(0.3);
    expect(Math.abs(pct(forced, 'Seal Buckskin', forcedRolls) - 6.5)).toBeLessThan(0.3);
  });

  it('Chestnut shades keep their shares inside the family: Light 30, Red 40, Dark 30 (Dark includes Liver)', () => {
    const near = (names, expected) => {
      const share = names.reduce((sum, name) => sum + pct(chestnutShades, name, shadeRolls), 0);
      expect(Math.abs(share - expected)).toBeLessThan(0.64);
    };
    expect([...chestnutShades.keys()].sort()).toEqual([
      'Dark Chestnut',
      'Light Chestnut',
      'Liver Chestnut',
      'Red Chestnut',
    ]);
    near(['Light Chestnut'], 30);
    near(['Red Chestnut'], 40);
    near(['Dark Chestnut', 'Liver Chestnut'], 30);
  });

  it('whole-breed base families move with the Grey step: Chestnut 23.333, Bay 26.831, Black 12.133, Seal Brown 4.368', () => {
    // Tolerance = 0.15 points of the largest shade in the family divided by that shade's family share, so every stored
    // shade (share inside the family, checked below, times this) stays within 0.15 points of its whole-breed target.
    const share = key => (baseShare[key] / baseRolls) * 100;
    expect(Math.abs(share('chestnut') - 23.333)).toBeLessThan(0.375);
    expect(Math.abs(share('bay') - 26.831)).toBeLessThan(0.375);
    expect(Math.abs(share('black') - 12.133)).toBeLessThan(0.3);
    expect(Math.abs(share('seal') - 4.368)).toBeLessThan(1.05);
  });

  it('Bay shades keep their shares inside the family: Golden 30, Standard 40, Mahogany 30', () => {
    expect([...bayShades.keys()].sort()).toEqual(['Golden Bay', 'Mahogany Bay', 'Standard Bay']);
    expect(Math.abs(pct(bayShades, 'Golden Bay', shadeRolls) - 30)).toBeLessThan(0.56);
    expect(Math.abs(pct(bayShades, 'Standard Bay', shadeRolls) - 40)).toBeLessThan(0.56);
    expect(Math.abs(pct(bayShades, 'Mahogany Bay', shadeRolls) - 30)).toBeLessThan(0.56);
  });

  it('Black shades keep their shares inside the family: Fading 50, Nonfading 50', () => {
    expect([...blackShades.keys()].sort()).toEqual(['Fading Black', 'Nonfading Black']);
    expect(Math.abs(pct(blackShades, 'Fading Black', blackRolls) - 50)).toBeLessThan(1.2);
    expect(Math.abs(pct(blackShades, 'Nonfading Black', blackRolls) - 50)).toBeLessThan(1.2);
  });

  it('rolls every Seal Brown shade by its own name at one seventh of the family', () => {
    const shades = [
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Sealskin',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ];
    expect([...sealShades.keys()].sort()).toEqual([...shades].sort());
    for (const shade of shades) {
      expect(Math.abs(pct(sealShades, shade, sealRolls) - 14.2857)).toBeLessThan(1.8);
    }
  });

  it('every Grey genotype shows a Grey coat on every base, and single Cream maps each base to one named coat', () => {
    expect([...greyNames].every(name => name.endsWith('Grey'))).toBe(true);
    expect([...creamClassNames.get('chestnut').keys()]).toEqual(['Classic Palomino']);
    expect([...creamClassNames.get('black').keys()]).toEqual(['Smoky Black']);
    expect([...creamClassNames.get('bay').keys()]).toEqual(['Classic Buckskin']);
    expect([...creamClassNames.get('seal').keys()]).toEqual(['Seal Buckskin']);
  });

  it('single Cream by base family at 0.15 points: Palomino 35, Smoky Black 18.2, Buckskin 40.248, Seal Buckskin 6.552', () => {
    const share = key => (creamSplit[key] / creamSplitRolls) * 100;
    expect(Math.abs(share('chestnut') - 35)).toBeLessThan(0.15);
    expect(Math.abs(share('black') - 18.2)).toBeLessThan(0.15);
    expect(Math.abs(share('bay') - 40.248)).toBeLessThan(0.15);
    expect(Math.abs(share('seal') - 6.552)).toBeLessThan(0.15);
  });

  it('documented cost: Roan, white markings, Sabino 1, Dun and the other genes are unchanged (Q-DESK-752, 683, 684)', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 });
    expect(profile.markingBias.face).toEqual({ none: 0.25, star: 0.28, strip: 0.18, blaze: 0.17, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });
});
