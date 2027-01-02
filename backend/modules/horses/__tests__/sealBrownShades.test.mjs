/**
 * Seal Brown's six shades (owner ruling 2026-12-08, Equoria-yi7o2).
 *
 * Owner, in chat: "Since we have 6 shades of bay (plus wild bay) and six shades
 * of chestnut, I am adding 3 additional shades of seal brown. We need to update
 * it game-wide: black seal brown, mahogany seal brown and chocolate seal brown."
 * The existing shades (Standard, Dark, Light) stay; Black, Mahogany and
 * Chocolate Seal Brown join them.
 *
 * Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084:
 * "sealskin goes away. All are seal buckskin"; they authorise changing this
 * test). Old contract: Sealskin was a seventh name, and the dark pipeline gave it
 * to near-body-wide black. New contract: six names, and near-body-wide black
 * takes one of the six, by the same axes as extended shading.
 *
 *   1. The live naming table names all six, and the three old names are unchanged.
 *   2. Each breed that can be seal brown (American Saddlebred, Morgan) rolls
 *      every one of its shades from its real seed file: the Saddlebred all six
 *      plain shades equally (q270/q296), the Morgan all six too.
 *   3. The dark appearance pipeline (Q-GEN-CUTOVER: still dark) names all six
 *      consistently with the live table: continuous axes reach each name, a
 *      legacy name seeds pigment the dark classifier reads back as that name, and
 *      the equivalence audit matches live for every explicit shade.
 *   4. Every new shade is in the player-facing color list under its authored
 *      name, and a Saddlebred of a new shade gets an existing seal brown portrait
 *      until its own art exists.
 *
 * Real engine, real seed files, seeded RNG; no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { familyShadeName, familyShadeNames } from '../services/coatColorNaming.mjs';
import { canonicalCoatColorName, coatColorNames } from '../services/coatColorNames.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import {
  buildBayAppearanceProfile,
  resolveContinuousFamilyShade,
  resolveMolecularPhenotypeName,
} from '../services/appearancePhenotypeNaming.mjs';
import { auditMolecularPhenotypeNaming } from '../services/appearancePhenotypeNamingAudit.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { appearanceTendencyRecordVersion } from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import {
  buildLegacySeedPigmentBlock,
  legacyPigmentEvidence,
  realizedPigmentScoresOf,
} from '../services/appearancePigmentRecord.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');

const oldShades = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
};
const newShades = {
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const newNames = Object.values(newShades);
const plainSealNames = [...Object.values(oldShades), ...newNames];

const sealGenotype = { E_Extension: 'E/e', A_Agouti: 'At/a' };

function seedProfile(breedName) {
  const file = join(breedsDir, `${breedName}.txt`);
  return parseBreedSourceFile(readFileSync(file, 'utf8'), `${breedName}.txt`).profile;
}

describe('the live naming table names six Seal Brown shades (Equoria-yi7o2)', () => {
  it('keeps the three old shades and adds Black, Mahogany and Chocolate Seal Brown', () => {
    expect(familyShadeNames['Seal Brown']).toEqual({ ...oldShades, ...newShades });
  });

  it.each(Object.entries(newShades))('a seal brown horse whose shade is %s is named %s', (shade, name) => {
    expect(familyShadeName('Seal Brown', shade, 0)).toEqual({ colorName: name, shade: 'standard' });
    const phenotype = calculatePhenotype(sealGenotype, { 'Seal Brown': { [shade]: 1 } });
    expect(phenotype.colorName).toBe(name);
    // The shade word is folded into the name; no code word is left for a player to see.
    expect(phenotype.shade).toBe('standard');
  });

  it('names the three old shades exactly as before', () => {
    for (const [shade, name] of Object.entries(oldShades)) {
      expect(calculatePhenotype(sealGenotype, { 'Seal Brown': { [shade]: 1 } }).colorName).toBe(name);
    }
  });
});

describe('breeds that can be seal brown roll every shade from their seed file', () => {
  function rollSealBrowns(breedName, seed, rolls) {
    const profile = seedProfile(breedName);
    const rng = seededRng(seed);
    const counts = new Map();
    for (let i = 0; i < rolls; i++) {
      // A seal-based genotype each time: the breed's own generator decides the rest.
      const genotype = { ...generateGenotype(profile, rng), ...sealGenotype, Cr_Cream: 'n/n' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, rng);
      counts.set(colorName, (counts.get(colorName) ?? 0) + 1);
    }
    return { profile, counts };
  }

  // Owner ruling 2026-12-10 (chat, Equoria-ra3gs): "Saddlebreds should roll
  // every shade of seal brown." The breed had six shades without Standard, which
  // was added; it rolls every plain shade, each equally likely (q270/q296).
  describe('American Saddlebred (all six plain shades, each equally likely, q270/q296, Equoria-ra3gs)', () => {
    let result;
    beforeAll(() => {
      result = rollSealBrowns('American Saddlebred', 20261208, 70000);
    });

    it('lists all six plain shades, each 1/6', () => {
      expect(result.profile.shadeBias['Seal Brown']).toEqual({
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      });
    });

    it('rolls each of the six about equally often, Standard Seal Brown included', () => {
      const sealBrowns = plainSealNames.reduce((sum, name) => sum + (result.counts.get(name) ?? 0), 0);
      for (const name of plainSealNames) {
        const share = (result.counts.get(name) ?? 0) / sealBrowns;
        // The same 0.014 either side, around 1/6 instead of 1/7.
        expect([name, share > 0.153 && share < 0.181]).toEqual([name, true]);
      }
    });
  });

  describe('Morgan', () => {
    let result;
    beforeAll(() => {
      result = rollSealBrowns('Morgan', 20261209, 60000);
    });

    it('lists all six plain shades, each new one half an old one', () => {
      expect(result.profile.shadeBias['Seal Brown']).toEqual({
        standard: 0.2222,
        dark: 0.2222,
        light: 0.2222,
        black: 0.1111,
        mahogany: 0.1111,
        chocolate: 0.1111,
      });
    });

    it('rolls all six, each new shade about 1 in 9 Morgan seal browns', () => {
      const sealBrowns = plainSealNames.reduce((sum, name) => sum + (result.counts.get(name) ?? 0), 0);
      for (const name of plainSealNames) {
        expect([name, (result.counts.get(name) ?? 0) > 0]).toEqual([name, true]);
      }
      for (const name of newNames) {
        const share = result.counts.get(name) / sealBrowns;
        expect([name, share > 0.1011 && share < 0.1211]).toEqual([name, true]);
      }
    });
  });

  // Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): "Any breed that carries bay should carry
  // seal." Old contract (2026-12-10, Equoria-5okvg): only the Abaga, the Saddlebred and the Morgan
  // could be seal brown. Now every breed that carries bay carries At and lists Seal Brown shades.
  // A breed with no bay (Agouti a/a only, so every horse is black-based) has nothing to carry seal
  // on; those breeds are named here one by one, and each must really be black-only.
  // Equoria-25cri (Q-DESK-792 A, 2026-12-15): Camargue horse left this list. Old contract: it was black-only
  // (A_Agouti a/a). New ruling: it is treated like the Camarillo White exception, so hidden bay and seal brown
  // sit under its grey and it carries At and the seven Seal Brown shades like every bay breed.
  // Equoria-dklvd.4 (Q-DESK-1319, 2026-12-30; it authorises this change): the Nivernais joined this list. Old contract: it carried
  // rare bay and seal brown. New contract: every new Nivernais is black, sold or born. Horses that exist keep their coats, so it
  // alone of these breeds still lists Seal Brown shades.
  const blackOnlyBreeds = [
    'Arabo-Friesian.txt',
    'Carrossier noir du Cotentin.txt',
    'Esperia Pony.txt',
    'Mallorquín horse.txt',
    'Nivernais.txt',
    'Trait du Maine.txt',
  ];
  it('every breed but the named black-only breeds can be seal brown and lists Seal Brown shades', () => {
    const lacksAt = [];
    const lacksSealBrown = [];
    for (const file of readdirSync(breedsDir)) {
      const profile = seedProfile(file.replace(/\.txt$/, ''));
      if (!(profile.allowedAlleles.A_Agouti ?? []).some(pair => pair.split('/').includes('At'))) {
        lacksAt.push(file);
      }
      if (!profile.shadeBias || !Object.hasOwn(profile.shadeBias, 'Seal Brown')) {
        lacksSealBrown.push(file);
      }
    }
    expect(lacksAt.sort()).toEqual(blackOnlyBreeds);
    expect(lacksSealBrown.sort()).toEqual(blackOnlyBreeds.filter(file => file !== 'Nivernais.txt'));
    for (const file of blackOnlyBreeds) {
      expect([file, seedProfile(file.replace(/\.txt$/, '')).allowedAlleles.A_Agouti]).toEqual([file, ['a/a']]);
    }
  });
});

describe('the dark appearance pipeline names all six consistently (Q-GEN-CUTOVER: still dark)', () => {
  function tendencyRecord(values) {
    return {
      recordVersion: appearanceTendencyRecordVersion,
      modelVersion: appearanceTendencyModelVersion,
      status: 'current',
      values: { bayBlackDistribution: 500, sooty: 200, pangare: 200, flaxen: 200, ...values },
      provenance: { kind: 'breedSeed' },
      problems: [],
    };
  }

  const wildType = {
    E_Extension: 'E/e',
    A_Agouti: 'A/a',
    Cr_Cream: 'n/n',
    D_Dun: 'nd2/nd2',
    Z_Silver: 'n/n',
    Ch_Champagne: 'n/n',
    G_Gray: 'g/g',
    Rn_Roan: 'rn/rn',
    W_DominantWhite: 'w/w',
    LP_LeopardComplex: 'lp/lp',
    PATN1_Pattern1: 'patn1/patn1',
    EDXW: 'n/n',
    MFSD12_Mushroom: 'N/N',
    Prl_Pearl: 'n/n',
    BR1_Brindle1: 'n/n',
  };

  it('continuous axes on extended shading and near-body-wide black alike reach every one of the six names', () => {
    const cases = [
      [{ pheomelaninDepth: 300, saturation: 500, eumelaninDepth: 500 }, 'Light Seal Brown'],
      [{ pheomelaninDepth: 600, saturation: 500, eumelaninDepth: 500 }, 'Standard Seal Brown'],
      [{ pheomelaninDepth: 600, saturation: 150, eumelaninDepth: 500 }, 'Chocolate Seal Brown'],
      [{ pheomelaninDepth: 900, saturation: 500, eumelaninDepth: 500 }, 'Dark Seal Brown'],
      [{ pheomelaninDepth: 900, saturation: 850, eumelaninDepth: 500 }, 'Mahogany Seal Brown'],
      [{ pheomelaninDepth: 900, saturation: 500, eumelaninDepth: 850 }, 'Black Seal Brown'],
    ];
    const reached = new Set();
    for (const [axes, name] of cases) {
      const cont = resolveContinuousFamilyShade('Seal Brown', axes);
      expect([axes, cont.colorName]).toEqual([axes, name]);
      // The live table names that shade key the same way.
      expect(familyShadeName('Seal Brown', cont.shadeKey, 0).colorName).toBe(name);
      for (const bayBlackDistribution of [780, 920]) {
        const profile = buildBayAppearanceProfile({
          bayBlackDistribution,
          bodyToneScore: axes.pheomelaninDepth,
          saturation: axes.saturation,
          eumelaninDepth: axes.eumelaninDepth,
        });
        expect([bayBlackDistribution, profile.compositeName]).toEqual([bayBlackDistribution, name]);
      }
      reached.add(name);
    }
    expect([...reached].sort()).toEqual([...plainSealNames].sort());
  });

  it('a dark mahogany body on standard points is still Mahogany Bay, never a seal brown', () => {
    for (const eumelaninDepth of [500, 900]) {
      for (const saturation of [150, 850]) {
        const profile = buildBayAppearanceProfile({
          bayBlackDistribution: 600,
          bodyToneScore: 900,
          saturation,
          eumelaninDepth,
        });
        expect(profile.compositeName).toBe('Mahogany Bay');
      }
    }
  });

  it('sun fade never changes a seal brown name (black quality only)', () => {
    for (const sunFaded of [true, false]) {
      const profile = buildBayAppearanceProfile({
        bayBlackDistribution: 780,
        bodyToneScore: 900,
        eumelaninDepth: 850,
        sunFaded,
      });
      expect(profile.compositeName).toBe('Black Seal Brown');
    }
  });

  it.each(newNames)('a horse named %s seeds pigment the dark classifier reads back as that name', name => {
    const evidence = legacyPigmentEvidence({ phenotype: { colorName: name, shade: 'standard' } });
    expect(evidence.labelSource).toBe('colorName');
    for (let horseId = 1; horseId <= 40; horseId++) {
      const block = buildLegacySeedPigmentBlock({
        horseId,
        phenotype: { colorName: name, shade: 'standard' },
        rabicanoPrevalence: 0.05,
      });
      expect(block.status).toBe('current');
      const scores = realizedPigmentScoresOf(block);
      const named = resolveContinuousFamilyShade('Seal Brown', {
        pheomelaninDepth: scores.pheomelaninDepth,
        saturation: scores.pigmentSaturation,
        eumelaninDepth: scores.eumelaninDepth,
        sunFaded: scores.sunFadeLiability >= 500,
      });
      expect(named.colorName).toBe(name);
    }
  });

  it.each(Object.keys(newShades))('the equivalence audit matches live for explicit shade %s', shade => {
    const colorGenotype = { ...wildType, A_Agouti: 'At/a' };
    const result = auditMolecularPhenotypeNaming({
      storedGenome: buildAppearanceGenomeRecord(colorGenotype, 'Mare'),
      colorGenotype,
      family: 'Seal Brown',
      explicitShade: shade,
    });
    expect(result).toMatchObject({ outcome: 'match', liveName: newShades[shade], molecularName: newShades[shade] });
  });

  it('molecular bay DNA on extended shading resolves each new name from stored-style axes', () => {
    const storedGenome = buildAppearanceGenomeRecord(wildType, 'Mare');
    const source = { colorGenotype: wildType, sex: 'Mare' };
    const cases = [
      [{ pheomelaninDepth: 600, saturation: 150, eumelaninDepth: 500 }, 'Chocolate Seal Brown'],
      [{ pheomelaninDepth: 900, saturation: 850, eumelaninDepth: 500 }, 'Mahogany Seal Brown'],
      [{ pheomelaninDepth: 900, saturation: 500, eumelaninDepth: 850 }, 'Black Seal Brown'],
    ];
    for (const [shadeAxes, name] of cases) {
      const res = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({ bayBlackDistribution: 780 }), {
        shadeAxes,
        includeModifiersInDisplayName: false,
      });
      expect(res.status).toBe('resolved');
      expect(res.phenotype.baseColorName).toBe(name);
      expect(res.phenotype.bayAppearanceProfile.compositeName).toBe(name);
    }
  });
});

describe('players see the new shades by name, with a portrait', () => {
  it.each(newNames)('%s is in the coat color list and its filter spelling', name => {
    expect(coatColorNames).toContain(name);
    expect(canonicalCoatColorName(name.toLowerCase())).toBe(name);
  });

  it('lists no shade code word as a color', () => {
    for (const word of ['Black', 'Mahogany', 'Chocolate']) {
      expect(coatColorNames).not.toContain(word);
    }
  });

  // Owner ruling 2026-12-23 (Equoria-6877c; authorises these changes). Old: a list of numbered pictures
  // (blacksealbrown1.webp). New: one picture per color (blacksealbrown.webp).
  it('gives each new shade its own portrait (Equoria-fowzj)', () => {
    const breed = 'American Saddlebred';
    const folder = '/images/breeds/american_saddlebred';
    const portraits = {
      'Black Seal Brown': `${folder}/blacksealbrown.webp`,
      'Mahogany Seal Brown': `${folder}/mahoganysealbrown.webp`,
      'Chocolate Seal Brown': `${folder}/chocolatesealbrown.webp`,
    };
    for (const [colorName, url] of Object.entries(portraits)) {
      expect(coatImageUrl(breed, { colorName, shade: 'standard' })).toBe(url);
    }
  });

  it('gives a Standard Seal Brown Saddlebred its own portrait (Equoria-ra3gs, Equoria-fowzj)', () => {
    const folder = '/images/breeds/american_saddlebred';
    const phenotype = { colorName: 'Standard Seal Brown', shade: 'standard' };
    expect(coatImageUrl('American Saddlebred', phenotype)).toBe(`${folder}/standardsealbrown.webp`);
  });
});
