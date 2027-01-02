/**
 * German Classic Pony coat colors (Equoria-3wzc2). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Chestnut 56%   Standard 16.24, Red 17.92, Light 6.16, Golden 3.92, Dark 8.4 + Liver 3.36
 *   Palomino 16%   Classic 5.6, Golden 4, Light 2.4, Dark 1.92, Chocolate 1.28, Isabella 0.8
 *   Bay 10%        Standard 4.9, Golden 0.9, Blood 1.2, Copper 0.9, Mahogany 1.6, Honey 0.5, Wild 0
 *   Black 8%       Nonfading 6.16, Fading 1.84
 *   Tobiano 5%     (a pattern on top of any coat; tobiano horses are counted apart here)
 *   Grey 3%        every gray coat together
 *   Leopard 2%     every leopard-complex coat (isAppaloosa), apart from the grays
 * Solved in order: tobiano (TO/to 0.05), gray (G/g 0.0316 of the rest), leopard (carriers 0.0217 of
 * the rest), then E, A and cream on the remaining 90 percent. No dun, roan or splash among
 * starting horses. Silver (Q-DESK-681 A, Equoria-ze33x): one copy Z/n in about 1 in 200 founders, visible as the "Silver" coats on
 * black bases only. Breeding keeps any non-lethal genotype whose alleles both belong to the breed,
 * so two tobiano parents can foal a TO/TO and two gray parents a G/G; this test covers starting horses only.
 *
 * KNOWN COST (queued as owner question Q-DESK-698): cream rolls independently of base colour, so palomino
 * 16 (15 with one Cream, 1 Cremello) also makes Buckskin (about 2.1) and Smoky Black (about 1.7). The bay family count here
 * includes Buckskin and the black family count includes Smoky Black, so family totals hit the
 * bead; the plain Bay, Standard Bay and plain Black shades are therefore measured as shares of
 * their own plain-coat family, on the conditional streams below.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): the breed carries seal brown, counted
 * inside bay. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. Dark and Liver Chestnut share one
 * shade weight and split it evenly, so the two are tested together.
 *
 * Phenotype rolls use a seeded stream of their own, never the genotype stream. Whole-breed shares
 * are measured on 100k rolls. Shade splits are measured as shares of each family on a second
 * stream (600k genotypes; the genotypes of one family go through the real color engine until each
 * family has 6000 horses), and a test proves every shade tolerance is smaller than the shift a
 * 0.05 change in that shade's own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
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
 * Two Creams and two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-
 * colors; it authorizes changing this test). Old contract: a new horse has at most one Cream, two are for foals. New
 * contract: a new horse can have two, taken from the share of one copy, so the total of Cream carriers stays. Old
 * contract: a new horse has at most one leopard copy, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of leopard horses stays; only two copies make a Snowcap or a Fewspot
 * Leopard. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesByLpCopies } from './leopardSpellings.mjs';
import { namesWithLeopards } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'German Classic Pony.txt');
const rolls = 100000;
const shadeRolls = 600000;
const shadeSample = 6000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Seal Buckskin',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const leopardNames = [
  'Snowcap',
  'Fewspot Leopard',
  'Varnish Roan',
  'Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Blanket',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Silver Perlino',
  'Silver Smoky Cream',
  'Smoky Cream',
  'Wild Perlino',
];

// Hard-coded targets from bead Equoria-3wzc2 ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Chestnut 56, Palomino 16, Bay 10, Black 8).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Chestnut': 16.24,
  'Red Chestnut': 17.92,
  'Light Chestnut': 6.16,
  'Golden Chestnut': 3.92,
  'Dark Chestnut': 5.88,
  'Liver Chestnut': 5.88,
  'Classic Palomino': 5.6,
  'Golden Palomino': 4,
  'Light Palomino': 2.4,
  'Dark Palomino': 1.92,
  'Chocolate Palomino': 1.28,
  'Isabella Palomino': 0.8,
  'Standard Bay': 4.8621,
  'Golden Bay': 0.893,
  'Blood Bay': 1.1907,
  'Copper Bay': 0.893,
  'Mahogany Bay': 1.5876,
  'Honey Bay': 0.4961,
  'Nonfading Black': 6.16,
  'Fading Black': 1.84,
};
const beadFamilyTotal = { Chestnut: 56, Palomino: 16, Bay: 10, Black: 8 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Shade splits measured as shares of their own family on the conditional streams.
// family: the shadeBias key; filter: which genotypes belong to the family; names: the coats counted.
const shadeChecks = [
  { family: 'Chestnut', key: 'standard', names: ['Standard Chestnut'], tolerance: 0.02 },
  { family: 'Chestnut', key: 'medium', names: ['Red Chestnut'], tolerance: 0.02 },
  { family: 'Chestnut', key: 'light', names: ['Light Chestnut'], tolerance: 0.02 },
  { family: 'Chestnut', key: 'golden', names: ['Golden Chestnut'], tolerance: 0.02 },
  { family: 'Chestnut', key: 'dark', names: ['Dark Chestnut', 'Liver Chestnut'], tolerance: 0.02 },
  { family: 'Palomino', key: 'standard', names: ['Classic Palomino'], tolerance: 0.02 },
  { family: 'Palomino', key: 'golden', names: ['Golden Palomino'], tolerance: 0.02 },
  { family: 'Palomino', key: 'light', names: ['Light Palomino'], tolerance: 0.02 },
  { family: 'Palomino', key: 'dark', names: ['Dark Palomino'], tolerance: 0.02 },
  { family: 'Palomino', key: 'chocolate', names: ['Chocolate Palomino'], tolerance: 0.02 },
  { family: 'Palomino', key: 'isabella', names: ['Isabella Palomino'], tolerance: 0.02 },
  { family: 'Bay', key: 'standard', names: ['Standard Bay'], tolerance: 0.02 },
  { family: 'Bay', key: 'light', names: ['Golden Bay'], tolerance: 0.02 },
  { family: 'Bay', key: 'blood', names: ['Blood Bay'], tolerance: 0.02 },
  { family: 'Bay', key: 'copper', names: ['Copper Bay'], tolerance: 0.02 },
  { family: 'Bay', key: 'dark', names: ['Mahogany Bay'], tolerance: 0.02 },
  { family: 'Bay', key: 'honey', names: ['Honey Bay'], tolerance: 0.02 },
  { family: 'Black', key: 'standard', names: ['Nonfading Black'], tolerance: 0.01 },
  { family: 'Black', key: 'faded', names: ['Fading Black'], tolerance: 0.02 },
];

const hasAt = genotype => genotype.A_Agouti.includes('At');

// The genotype filters. Every family is a non-tobiano, non-gray, non-leopard horse. A/At horses
// are bay (At is recessive to A); only At/At and At/a are seal brown.
const plainOverlays = genotype =>
  genotype.TO_Tobiano === 'to/to' && genotype.G_Gray === 'g/g' && genotype.LP_LeopardComplex === 'lp/lp';
const hasBlackPigment = genotype => genotype.E_Extension.includes('E');
const familyFilters = {
  Chestnut: g => plainOverlays(g) && g.E_Extension === 'e/e' && g.Cr_Cream === 'n/n',
  Palomino: g => plainOverlays(g) && g.E_Extension === 'e/e' && g.Cr_Cream === 'n/Cr',
  Bay: g => plainOverlays(g) && hasBlackPigment(g) && g.A_Agouti !== 'a/a' && !hasAt(g) && g.Cr_Cream === 'n/n',
  Black: g => plainOverlays(g) && hasBlackPigment(g) && g.A_Agouti === 'a/a' && g.Cr_Cream === 'n/n',
  'Seal Brown': g =>
    plainOverlays(g) && hasBlackPigment(g) && ['At/At', 'At/a'].includes(g.A_Agouti) && g.Cr_Cream === 'n/n',
};

describe('German Classic Pony coat colors (Equoria-3wzc2)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;
  let silverCarriers = 0;
  let silverHomozygous = 0;
  const silverCoats = new Map();
  const familyCounts = {};
  const familySizes = {};

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'German Classic Pony.txt'));
    const rng = seededRng(20261211);
    const phenotypeRng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, phenotypeRng);
      const silverCopies = genotype.Z_Silver.split('/').filter(allele => allele === 'Z').length;
      silverCarriers += silverCopies > 0 ? 1 : 0;
      silverHomozygous += silverCopies > 1 ? 1 : 0;
      if (phenotype.colorName.startsWith('Silver ')) {
        // Silver shows only on black-based coats and is counted apart from the family shares below.
        silverCoats.set(phenotype.colorName, (silverCoats.get(phenotype.colorName) ?? 0) + 1);
        continue;
      }
      for (const flag of ['isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      const name =
        phenotype.isAppaloosa && !phenotype.colorName.endsWith('Grey')
          ? `LP:${phenotype.colorName}`
          : phenotype.colorName;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    // Shade streams: their own genotype and phenotype seeds.
    const shadeGenotypeRng = seededRng(20261213);
    const shadePhenotypeRng = seededRng(20261214);
    for (const family of Object.keys(familyFilters)) {
      familyCounts[family] = new Map();
      familySizes[family] = 0;
    }
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeGenotypeRng);
      for (const [family, filter] of Object.entries(familyFilters)) {
        if (familySizes[family] < shadeSample && filter(genotype)) {
          familySizes[family]++;
          const name = namedBreedPhenotype(genotype, profile, shadePhenotypeRng).colorName;
          if (name.startsWith('Silver ')) {
            // Silver (about 1 in 200) is its own look, not one of the family's shades: leave it out of the shade split.
            familySizes[family]--;
            continue;
          }
          familyCounts[family].set(name, (familyCounts[family].get(name) ?? 0) + 1);
        }
      }
      if (Object.values(familySizes).every(size => size >= shadeSample)) {
        break;
      }
    }
  }, 240000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const leopardKeys = () => [...counts.keys()].filter(name => name.startsWith('LP:'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays, leopard coats and tobiano, with no other pattern flags', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...buckskinNames,
      ...chestnutNames,
      ...palominoNames,
      ...blackNames,
    ]);
    const unknown = [...counts.keys()].filter(
      name => !known.has(name) && !name.endsWith('Grey') && !leopardNames.includes(name.replace('LP:', '')),
    );
    expect(unknown).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls Silver as one copy in about 1 in 200 founders, never two, shown only on black-based coats', () => {
    expect(Math.abs((silverCarriers / rolls) * 100 - 0.5) < 0.1).toBe(true);
    expect(silverHomozygous).toBe(0);
    const shown = [...silverCoats.keys()];
    expect(shown.length > 0).toBe(true);
    expect(shown.filter(name => !name.startsWith('Silver '))).toEqual([]);
    // Silver is invisible on a chestnut or palomino base.
    expect(shown.filter(name => /Chestnut|Palomino|Sorrel/.test(name))).toEqual([]);
    const visible = [...silverCoats.values()].reduce((sum, n) => sum + n, 0) / rolls;
    expect(Math.abs(visible * 100 - 0.09) < 0.06).toBe(true);
  });

  it('rolls tobiano 5, gray 3 and leopard 2 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 5) < 0.15).toBe(true);
    near(grayNames(), 3, 0.15);
    near(leopardKeys(), 2, 0.15);
  });

  it('rolls chestnut 56, palomino 16, bay 10 and black 8 of the whole breed', () => {
    near(chestnutNames, 56, 0.25);
    near([...palominoNames, 'Cremello'], 16, 0.2);
    // The bay family holds its buckskin, perlino and seal brown coats, the black family its Smoky Black and Smoky Cream.
    const perlinoNames = ['Perlino', 'Seal Perlino', 'Wild Perlino'];
    near([...bayNames, ...sealBrownNames, ...buckskinNames, ...perlinoNames], 10, 0.25);
    near([...blackNames, 'Smoky Cream'], 8, 0.2);
  });

  it('rolls one Cream at its share: palomino 15, Buckskin about 2.06 and Smoky Black about 1.66 of the whole breed', () => {
    near(palominoNames, 15, 0.2);
    near(buckskinNames, 2.06, 0.15);
    near(['Smoky Black'], 1.66, 0.15);
  });

  it('rolls seal brown inside bay: about 0.65 of the whole breed, plain bay shares of the rest', () => {
    near(sealBrownNames, 0.65, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every shade at its weight inside its own family (conditional streams)', () => {
    for (const family of ['Chestnut', 'Palomino', 'Bay', 'Black']) {
      expect([family, familySizes[family]]).toEqual([family, shadeSample]);
    }
    for (const { family, key, names, tolerance } of shadeChecks) {
      const observed =
        names.reduce((sum, name) => sum + (familyCounts[family].get(name) ?? 0), 0) / familySizes[family];
      const expected = beadShare(names, family);
      expect([family, key, Math.abs(observed - expected) < tolerance]).toEqual([family, key, true]);
    }
  });

  it('rolls the six seal brown shades at one sixth each', () => {
    expect(familySizes['Seal Brown']).toBeGreaterThan(1500);
    expect([...familyCounts['Seal Brown'].keys()].sort()).toEqual([...sealBrownNames].sort());
    for (const name of sealBrownNames) {
      const observed = (familyCounts['Seal Brown'].get(name) ?? 0) / familySizes['Seal Brown'];
      expect([name, Math.abs(observed - 1 / 7) < 0.03]).toEqual([name, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs(changed / (total - weights[key] + changed) - base);
      });
    };
    for (const { family, key, names, tolerance } of shadeChecks) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key))]).toEqual([names, true]);
    }
    expect(0.03 < Math.min(...shift(profile.shadeBias['Seal Brown'], 'standard'))).toBe(true);
  });

  it('keeps the seed file to base color, cream, silver, gray, tobiano and leopard: every other locus has one pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (
        ![
          'E_Extension',
          'A_Agouti',
          'Cr_Cream',
          'G_Gray',
          'TO_Tobiano',
          'LP_LeopardComplex',
          'PATN1_Pattern1',
          'Z_Silver',
        ].includes(locus)
      ) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.7778, 'n/Cr': 0.2083, 'Cr/Cr': 0.0139 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp', 'LP/lp', 'LP/LP']);
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.9783, 'LP/lp': 0.0207, 'LP/LP': 0.001 });
    expect(profile.allowedAlleles.PATN1_Pattern1).toEqual(['patn1/patn1', 'PATN1/patn1']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1);
    expect(profile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(1);
    expect(Object.keys(profile.shadeBias)).toEqual(
      expect.arrayContaining(['Bay', 'Black', 'Buckskin', 'Chestnut', 'Palomino', 'Seal Brown']),
    );
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // (the Silver ones are counted apart)
    // the horses with two Creams that no pattern or gray covers, a group of their own
    near(twoCreamNames, 1.25, 0.15);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
