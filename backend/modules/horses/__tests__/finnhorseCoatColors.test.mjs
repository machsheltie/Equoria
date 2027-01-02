/**
 * Finnhorse founder colors (Equoria-3x5ap, Dot's color audit; Q-DESK-680 A, 681 A, 684, 760). Targets are game
 * estimates, never shown to players.
 *
 * Old contract (seed on master): SB1_Sabino1 n/n 0.90, SB1/n 0.10 (allowed n/n and SB1/n); W_DominantWhite w/w 1.0 (allowed
 * w/w only). Cream, Grey, Roan and Splash White carriers 3% each, Silver carriers 6%, Chestnut e/e 90%.
 * New ruling: Kvist et al. typed 59 deliberately selected high-white or blue-eyed Finnhorses and 10 unmarked ones and found
 * no Sabino 1 in any; the breed association describes a sabino-like pattern with the cause unresolved. A 10% Sabino 1 is a
 * stand-in for an unknown gene (Q-DESK-684: no stand-in pattern), so it goes: n/n 1.0, allowed n/n (the Clydesdale
 * precedent, Equoria-63q08). The broad blazes and socks stay as markingBias (unchanged). One named registered W20 horse
 * (Tintin Vanilja) makes W20 a very rare roll (Q-DESK-681 A): W20/w 0.005 carved from w/w, W20/W20 allowed at weight 0.
 * W20 only adds white to the horse's own color; it never names a coat, so no coat share below moves.
 * Left alone on purpose: Splash White 3%, Silver 6%, Cream, Grey and Roan 3% each and the Chestnut share. The audit
 * supports each as present but gives no breed-wide rate (the 7/59 Splash White and 14/32 Silver counts are deliberately
 * selected samples, which cannot set a rate); true Dun stays out (primitive striping is not Dun).
 *
 * Colors by name (the engine names them; grey hides everything under it): enumerated through the real namer over all
 * 3456 E, A, Cr, D, Z, G, Rn, SW and W genotypes (Grey names depend on the whole genotype, SW and W20 included), with the
 * engine's own shade slots (Chestnut, Bay, Palomino, Buckskin families 3-4-3 slots, Black 5-5, Seal Brown 7 equal,
 * Silver Bay 3-4-3, Silver Black 3-4-3, Smoky Black one shade, Red Roan 5-4-2 of 11, Blue Roan 4-4-2). Every share below is
 * a hard-coded percent of the whole breed, never read from the seed. Every shade check is capped at 0.15 points, every
 * family check at 0.3, each at 4.2 sampling deviations of its own share.
 *
 * Coverage table (families with a shadeBias entry in the seed, listed by script; rolls; "worst other" is the largest
 * deviation in sampling deviations over three other seeds, offsets 11, 22 and 33 added to both seeds, run once as scratch
 * copies and not kept: every check passed on each, so none exceeds 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                      sd multiple  worst other
 *   Chestnut            82.1406%       whole-breed family (1.0M)           4.20         passes (all checks)
 *                                      forced stream, 3 shades (2.0M)      4.20         passes (all checks)
 *                                      lockstep, real horses (30,000)      zero name mismatches
 *   Bay                  5.1887%       whole-breed, 3 names (1.0M)         4.20         passes (all checks)
 *   Seal Brown           0.8167%       whole-breed, 7 names (1.0M)         4.20         passes (all checks)
 *   Black                2.5737%       whole-breed, 2 names (1.0M)         4.20         passes (all checks)
 *   Palomino             2.5404%       whole-breed, 3 names (1.0M)         4.20         passes (all checks)
 *   Buckskin             0.1605%       whole-breed, 3 names (1.0M)         4.20         passes (all checks)
 *   Silver Bay           0.3312%       whole-breed, 3 shades (1.0M)        4.20         passes (all checks)
 *   Silver Black         0.1643%       whole-breed, 3 shades (1.0M)        4.20         passes (all checks)
 *   Smoky Black          0.0796%       whole-breed, 1 shade (1.0M)        4.20         passes (all checks)
 *   Red Roan             2.5404%       whole-breed, 3 shades (1.0M)        4.20         passes (all checks)
 *   Blue Roan            0.0821%       whole-breed, 3 shades (1.0M)        4.20         passes (all checks)
 *   (no shadeBias entry) Grey 3.0000%: six names; Bay Roan, Seal Brown Roan, Palomino Roan, Buckskin Roan, Seal
 *   Buckskin, Silver Seal, Silver Bay Roan, Silver Buckskin, Silver Blue Roan and Silver Smoky Black are named checks.
 *   Genotype shares on the whole stream, each at 4.2 sampling deviations: Chestnut e/e 90%, E/e 8%, E/E 2%, Grey carriers
 *   3%, Roan carriers 3%, Cream carriers 3%, Silver carriers 6%, Splash White carriers 3%, W20 carriers 0.5% (never
 *   W20/W20), Sabino 1 carriers 0.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Brown Roan, Seal Buckskin and Silver Seal roll at their shares, the other 30 never roll (no gene
 * for them).
 * Runtime: about 76 s for this file through the test lock (measured); beforeAll limit 300 s.
 * Red, Light and Dark Chestnut are 32.9, 24.6 and 18.9% of the breed; a 0.15 point cap is under 4 deviations for them at
 * 1.0M rolls, so their split is checked within the Chestnut family on the forced stream (Liver Chestnut, 5.7%, stays on the
 * whole-breed stream).
 * Seeds: whole-breed 20261401, forced Chestnut 20261402 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: the breed's true Sabino-like cause is unresolved and awaits Dot's research (Q-DESK-684); until then the
 * white lives in the markings alone, plus the very rare W20 roll.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * new horses have one Cream, one Splash White or one W20 copy at most; two are for foals. New contract: 0.1 percent of new
 * horses each have two Creams, two Splash White genes or two W20 copies, taken from the horses with one; no more horses carry
 * any of them. One-Cream coats are a thirtieth rarer and the eight two-Cream coats are sold. Shares worked out from the
 * weights, as above. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Finnhorse.txt');
// Raised from 1,000,000 (Equoria-j6cg4): Standard and Red Chestnut are each about a quarter of the breed.
const wholeRolls = 1400000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const wholeSeed = 20261401;
const forcedSeed = 20261402;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Percent of the whole breed, hard-coded (see the header for how they were enumerated).
const shadeTargets = [
  { names: ['Standard Chestnut'], percent: 23.8208 },
  { names: ['Red Chestnut'], percent: 26.285 },
  { names: ['Light Chestnut'], percent: 9.0355 },
  { names: ['Golden Chestnut'], percent: 5.7498 },
  { names: ['Dark Chestnut'], percent: 8.6248 },
  { names: ['Liver Chestnut'], percent: 8.6248 },
  { names: ['Standard Bay'], percent: 2.5206 },
  { names: ['Golden Bay'], percent: 0.463 },
  { names: ['Mahogany Bay'], percent: 0.823 },
  { names: ['Blood Bay'], percent: 0.6173 },
  { names: ['Copper Bay'], percent: 0.463 },
  { names: ['Honey Bay'], percent: 0.2572 },
  { names: ['Wild Bay'], percent: 0.0446 },
  { names: ['Nonfading Black'], percent: 1.2869 },
  { names: ['Fading Black'], percent: 1.2869 },
  ...sealNames.map(name => ({ names: [name], percent: 0.1361 })),
  { names: ['Golden Palomino'], percent: 0.6139 },
  { names: ['Light Palomino'], percent: 0.3684 },
  { names: ['Dark Palomino'], percent: 0.2947 },
  { names: ['Classic Palomino'], percent: 0.8595 },
  { names: ['Chocolate Palomino'], percent: 0.1965 },
  { names: ['Isabella Palomino'], percent: 0.1228 },
  { names: ['Golden Buckskin'], percent: 0.0431 },
  { names: ['Buttermilk Buckskin'], percent: 0.0261 },
  { names: ['Classic Buckskin'], percent: 0.0692 },
  { names: ['Copper Buckskin'], percent: 0.0154 },
  { names: ['Wild Buckskin'], percent: 0.0013 },
  { names: ['Silver Bay'], percent: 0.3312 },
  { names: ['Silver Black'], percent: 0.1643 },
  { names: ['Smoky Black'], percent: 0.0769 },
  { names: ['Red Roan'], percent: 2.5404 },
  { names: ['Blue Roan'], percent: 0.082 },
  { names: ['Bay Roan'], percent: 0.1608 },
  { names: ['Seal Brown Roan'], percent: 0.0261 },
  { names: ['Palomino Roan'], percent: 0.076 },
  { names: ['Buckskin Roan'], percent: 0.0048 },
  { names: ['Seal Buckskin'], percent: 0.026 },
  { names: ['Silver Seal'], percent: 0.0537 },
  { names: ['Silver Bay Roan'], percent: 0.0102 },
  { names: ['Silver Buckskin'], percent: 0.0099 },
  { names: ['Silver Blue Roan'], percent: 0.0052 },
  { names: ['Silver Smoky Black'], percent: 0.0049 },
  { names: ['Dapple Grey'], percent: 0.6666 },
  { names: ['Rose Grey'], percent: 1 },
  { names: ['Light Dapple Grey'], percent: 0.3333 },
  { names: ['White Grey'], percent: 0.3333 },
  { names: ['Fleabitten Grey'], percent: 0.3333 },
  { names: ['Steel Grey'], percent: 0.3333 },
];
// The two-Cream coats: the first four turn up in every stream of this size, the other four are met 5 times or fewer on
// average, so their shares are checked but a stream without one is no fault.
const doubleCreamTargets = [
  { names: ['Cremello'], percent: 0.0873 },
  { names: ['Perlino'], percent: 0.0053 },
  { names: ['Smoky Cream'], percent: 0.00274 },
  { names: ['Seal Perlino'], percent: 0.00092 },
];
const rareDoubleCreamTargets = [
  { names: ['Silver Perlino'], percent: 0.00035 },
  { names: ['Perlino Roan'], percent: 0.00017 },
  { names: ['Silver Smoky Cream'], percent: 0.00017 },
  { names: ['Wild Perlino'], percent: 0.00005 },
];
// The families whose colorName stays and whose shade carries the split (whole-breed percent of each shade).
const shadeOfNameTargets = [
  { name: 'Red Roan', shade: 'light', percent: 1.1547 },
  { name: 'Red Roan', shade: 'standard', percent: 0.9238 },
  { name: 'Red Roan', shade: 'dark', percent: 0.4618 },
  { name: 'Blue Roan', shade: 'light', percent: 0.0328 },
  { name: 'Blue Roan', shade: 'standard', percent: 0.0328 },
  { name: 'Blue Roan', shade: 'dark', percent: 0.0164 },
  { name: 'Silver Bay', shade: 'light', percent: 0.0994 },
  { name: 'Silver Bay', shade: 'standard', percent: 0.1325 },
  { name: 'Silver Bay', shade: 'dark', percent: 0.0994 },
  { name: 'Silver Black', shade: 'light', percent: 0.0493 },
  { name: 'Silver Black', shade: 'standard', percent: 0.0657 },
  { name: 'Silver Black', shade: 'dark', percent: 0.0493 },
  { name: 'Smoky Black', shade: 'standard', percent: 0.0769 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 82.1406,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 5.1887,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 0.8167 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 2.5737 },
  {
    label: 'Palomino',
    names: [
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 2.4557,
  },
  {
    label: 'Buckskin',
    names: ['Golden Buckskin', 'Buttermilk Buckskin', 'Classic Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 0.1551,
  },
  { label: 'Grey (all names)', names: greyNames, percent: 3 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 90 },
  { label: 'Chestnut carrier E/e', percent: 8 },
  { label: 'No Chestnut gene E/E', percent: 2 },
  { label: 'Grey carriers', percent: 3 },
  { label: 'Roan carriers', percent: 3 },
  { label: 'Cream carriers', percent: 3 },
  { label: 'Silver carriers', percent: 6 },
  { label: 'Splash White carriers', percent: 3 },
  { label: 'W20 carriers', percent: 0.5 },
  { label: 'Two Creams', percent: 0.1 },
  { label: 'Two Splash White genes', percent: 0.1 },
  { label: 'Two W20 copies', percent: 0.1 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the four the
// breed's Cream, Silver and Roan genes roll, and all the rest, which it has no gene for. The namer lockstep test keeps this
// complete.
const rollingSealModifierNames = ['Seal Brown Roan', 'Seal Buckskin', 'Seal Perlino', 'Silver Seal'];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
// Red, Light and Dark Chestnut are 32.8562, 24.6422 and 18.8948% of the breed: at 1.0M rolls a 0.15 point cap is under 4
// sampling deviations for them, so their shade split is checked within the Chestnut family on its own forced stream
// (shade shares in percent of the family: Dark and Liver split the 'dark' slot).
const chestnutNames = [
  'Red Chestnut',
  'Light Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const chestnutShadeShares = { standard: 29, medium: 32, light: 11, golden: 7, dark: 21 };
const chestnutNameOfShade = {
  standard: ['Standard Chestnut'],
  golden: ['Golden Chestnut'],
  light: ['Light Chestnut'],
  medium: ['Red Chestnut'],
  dark: ['Dark Chestnut', 'Liver Chestnut'],
};
const chestnutLoci = { E_Extension: 'e/e', G_Gray: 'g/g', Rn_Roan: 'rn/rn', Cr_Cream: 'n/n' };
const knownNames = new Set([
  ...[...shadeTargets, ...doubleCreamTargets].flatMap(target => target.names),
  ...chestnutNames,
]);
const rareNames = new Set(rareDoubleCreamTargets.flatMap(target => target.names));

describe('Finnhorse coat colors (Equoria-3x5ap)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sabinoGenotypes = 0;
  let sabinoPhenotypes = 0;
  let whiteHorses = 0;
  const genotypeCounts = {
    'e/e': 0,
    'E/e': 0,
    'E/E': 0,
    grey: 0,
    roan: 0,
    cream: 0,
    silver: 0,
    splash: 0,
    w20: 0,
    doubleCream: 0,
    doubleSplash: 0,
    doubleW20: 0,
  };
  const shadeCounts = new Map();
  const shadeOfNameCounts = new Map();
  const chestnut = { tallies: new Map(), colorNames: new Set(), mismatches: 0 };

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Finnhorse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        genotypeCounts.cream++;
      }
      if (genotype.Z_Silver.includes('Z')) {
        genotypeCounts.silver++;
      }
      if (genotype.SW_SplashWhite !== 'n/n') {
        genotypeCounts.splash++;
      }
      if (genotype.W_DominantWhite.includes('W20')) {
        genotypeCounts.w20++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        genotypeCounts.doubleCream++;
      }
      if (genotype.SW_SplashWhite === 'SW1/SW1') {
        genotypeCounts.doubleSplash++;
      }
      if (genotype.W_DominantWhite === 'W20/W20') {
        genotypeCounts.doubleW20++;
      }
      if (genotype.SB1_Sabino1 !== 'n/n') {
        sabinoGenotypes++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      const key = `${phenotype.colorName}|${phenotype.shade}`;
      shadeOfNameCounts.set(key, (shadeOfNameCounts.get(key) ?? 0) + 1);
      if (phenotype.hasSabino) {
        sabinoPhenotypes++;
      }
      if (phenotype.isWhite) {
        whiteHorses++;
      }
    }
    // Forced Chestnut stream: the direct shade roll, then a lockstep in which the real generator draws each horse and the
    // real namer names it while a twin generator of the same seed feeds the direct roll. Equal names prove the direct
    // stream is the namer's own stream.
    const rollRng = seededRng(forcedSeed);
    for (let i = 0; i < forcedRolls; i++) {
      const shade = selectShade('Chestnut', profile.shadeBias, 0, rollRng);
      chestnut.tallies.set(shade, (chestnut.tallies.get(shade) ?? 0) + 1);
    }
    const namerRng = seededRng(forcedSeed);
    const twinRng = seededRng(forcedSeed);
    const genotypeRng = seededRng(forcedSeed + 1000);
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...chestnutLoci };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade('Chestnut', profile.shadeBias, 0, twinRng);
      chestnut.colorNames.add(phenotype.colorName);
      // The engine turns a Chestnut shade into its owner name: light is Light Chestnut, medium Red Chestnut, dark Dark or
      // Liver Chestnut (they split one weight).
      if (!chestnutNameOfShade[shade].includes(phenotype.colorName)) {
        chestnut.mismatches++;
      }
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Finnhorse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Finnhorse');
    expect(offList).toBe(0);
  });

  it('drops Sabino 1 to none and admits W20 as a very rare roll, with both lists and weights as the seed states them', () => {
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    const sum = Object.values(profile.alleleWeights.W_DominantWhite).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('never rolls Sabino 1 in a genotype or a phenotype, and no founder is a white horse, two W20 copies or not', () => {
    expect(sabinoGenotypes).toBe(0);
    expect(sabinoPhenotypes).toBe(0);
    expect(genotypeCounts.doubleW20).toBeGreaterThan(0);
    expect(whiteHorses).toBe(0);
  });

  it('leaves true Dun, Silver, Grey, Roan, the Cream and Splash White carriers and the markings as they were', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.9, 'E/e': 0.08, 'E/E': 0.02 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.97, 'n/Cr': 0.029, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.94, 'Z/n': 0.06 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.97, 'Rn/rn': 0.03 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 1 });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.28,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.2,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.55, pangare: 0.1, rabicano: 0.05 });
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Black',
        'Blue Roan',
        'Buckskin',
        'Chestnut',
        'Palomino',
        'Red Roan',
        'Seal Brown',
        'Silver Bay',
        'Silver Black',
        'Smoky Black',
        'Palomino Roan',
        'Cremello',
        'Silver Blue Roan',
        'Silver Smoky Black',
        'Silver Smoky Cream',
        'Bay Roan',
        'Silver Bay Roan',
        'Buckskin Roan',
        'Silver Buckskin',
        'Perlino',
        'Perlino Roan',
        'Silver Perlino',
        'Seal Brown Roan',
        'Silver Seal',
        'Seal Perlino',
        'Wild Buckskin',
        'Wild Perlino',
        'Smoky Cream',
        'Seal Buckskin',
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Grey carriers': genotypeCounts.grey,
      'Roan carriers': genotypeCounts.roan,
      'Cream carriers': genotypeCounts.cream,
      'Silver carriers': genotypeCounts.silver,
      'Splash White carriers': genotypeCounts.splash,
      'W20 carriers': genotypeCounts.w20,
      'Two Creams': genotypeCounts.doubleCream,
      'Two Splash White genes': genotypeCounts.doubleSplash,
      'Two W20 copies': genotypeCounts.doubleW20,
    })[label] / wholeRolls;

  it('rolls every genotype share within 4.2 sampling deviations (Chestnut, Grey, Roan, Cream, Silver, Splash White, W20)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name) && !rareNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of [...shadeTargets, ...doubleCreamTargets, ...rareDoubleCreamTargets]) {
      near(names, percent, shadeCap);
    }
  });

  it("rolls each shaded family's own shades (Red and Blue Roan, Silver Bay, Silver Black, Smoky Black) within tolerance", () => {
    for (const { name, shade, percent } of shadeOfNameTargets) {
      const share = ((shadeOfNameCounts.get(`${name}|${shade}`) ?? 0) / wholeRolls) * 100;
      expect([`${name} ${shade}`, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, shadeCap)]).toEqual([
        `${name} ${shade}`,
        true,
      ]);
    }
  });

  it('names every Chestnut horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points on a forced stream', () => {
    expect([...chestnut.colorNames].sort()).toEqual([...chestnutNames].sort());
    expect(chestnut.mismatches).toBe(0);
    expect([...chestnut.tallies.keys()].sort()).toEqual(Object.keys(chestnutShadeShares).sort());
    for (const [key, percent] of Object.entries(chestnutShadeShares)) {
      const share = ((chestnut.tallies.get(key) ?? 0) / forcedRolls) * 100;
      const limit = shareTolerance(percent, forcedRolls, shadeCap);
      expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Palomino, Buckskin, Grey)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...[...shadeTargets, ...doubleCreamTargets, ...rareDoubleCreamTargets].map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...shadeOfNameTargets.map(({ name, shade, percent }) => [
        `${name} ${shade}`,
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...Object.entries(chestnutShadeShares).map(([key, percent]) => [
        `Chestnut ${key}`,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('rolls the seal brown modifiers it does have by their own names, Seal Brown Roan, Seal Buckskin, Seal Perlino and Silver Seal', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Roan', 'Seal Buckskin', 'Seal Perlino', 'Silver Seal']);
    near(['Seal Brown Roan'], 0.0261, shadeCap);
    near(['Seal Buckskin'], 0.026, shadeCap);
    near(['Seal Perlino'], 0.00092, shadeCap);
    near(['Silver Seal'], 0.0537, shadeCap);
  });
});
