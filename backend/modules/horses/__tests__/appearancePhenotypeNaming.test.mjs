/**
 * appearancePhenotypeNaming.test.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): dark molecular phenotype naming and
 * quantitative modifier naming (Wild Bay via bayBlackDistribution
 * RESTRICTED_POINTS, Saddlebred seal brown via EXTENDED_SHADING/NEAR_BODY_WIDE,
 * Honey Bay / Isabella Palomino / Copper Buckskin continuous axes, quantitative
 * sooty/flaxen/pangare fixed for life, EDXW chestnut correction q420, zero
 * health genetics q410, and full equivalence audit against coatColorNaming).
 * Pure; no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  appearanceGenomeRecordVersion,
  buildAppearanceGenomeRecord,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { appearanceTendencyRecordVersion, quarantinedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import {
  buildBayAppearanceProfile,
  classifyBayBlackDistribution,
  classifyBayBodyTone,
  classifyBlackPigmentQuality,
  evaluateQuantitativeModifiers,
  resolveContinuousFamilyShade,
  resolveMolecularPhenotypeName,
} from '../services/appearancePhenotypeNaming.mjs';
import { auditMolecularPhenotypeNaming } from '../services/appearancePhenotypeNamingAudit.mjs';

function tendencyRecord(values) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values: {
      bayBlackDistribution: 500,
      sooty: 200,
      pangare: 200,
      flaxen: 200,
      ...values,
    },
    provenance: { kind: 'breedSeed' },
    problems: [],
  };
}

function molecularRecordFor(colorGenotype, sex = 'Mare') {
  return {
    storedGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
    source: { colorGenotype, sex },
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

describe('Multidimensional BayAppearanceProfile (Master Spec §6.2.1, q325/q326, 2026-11-18)', () => {
  it('maps bayBlackDistribution strictly onto restrictedPoints, standardPoints, extendedShading, nearBodyWide', () => {
    expect(classifyBayBlackDistribution(0)).toBe('restrictedPoints');
    expect(classifyBayBlackDistribution(349)).toBe('restrictedPoints');
    expect(classifyBayBlackDistribution(350)).toBe('standardPoints');
    expect(classifyBayBlackDistribution(650)).toBe('standardPoints');
    expect(classifyBayBlackDistribution(651)).toBe('extendedShading');
    expect(classifyBayBlackDistribution(850)).toBe('extendedShading');
    expect(classifyBayBlackDistribution(851)).toBe('nearBodyWide');
    expect(classifyBayBlackDistribution(1000)).toBe('nearBodyWide');
  });

  it('keeps bodyTone, blackDistribution, blackQuality, and modifiers strictly orthogonal', () => {
    // Pale honey body on standardPoints is Honey Bay, NEVER Wild Bay.
    const paleStandard = buildBayAppearanceProfile({
      bayBlackDistribution: 500,
      bodyToneScore: 100,
      eumelaninDepth: 800,
    });
    expect(paleStandard).toMatchObject({
      bodyTone: 'honeyGold',
      blackDistribution: 'standardPoints',
      blackQuality: 'dense',
      compositeName: 'Honey Bay',
    });

    // Dark mahogany body on restrictedPoints remains Wild Bay.
    const darkRestricted = buildBayAppearanceProfile({
      bayBlackDistribution: 200,
      bodyToneScore: 920,
      eumelaninDepth: 800,
    });
    expect(darkRestricted).toMatchObject({
      bodyTone: 'mahogany',
      blackDistribution: 'restrictedPoints',
      compositeName: 'Wild Bay',
    });

    // Dark mahogany body + sooty on standardPoints is Mahogany Bay, NEVER Seal Brown.
    const darkSootyStandard = buildBayAppearanceProfile({
      bayBlackDistribution: 600,
      bodyToneScore: 900,
      sootyActive: true,
    });
    expect(darkSootyStandard.blackDistribution).toBe('standardPoints');
    expect(darkSootyStandard.compositeName).toBe('Mahogany Bay');
    expect(darkSootyStandard.modifiers).toContain('sooty');

    // extendedShading and nearBodyWide -> Seal Brown. Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and
    // Q-DESK-1084; they authorise changing this test). Old contract: nearBodyWide was Sealskin. New contract: it takes
    // the six Seal Brown names, by the same axes as extendedShading.
    expect(buildBayAppearanceProfile({ bayBlackDistribution: 750, bodyToneScore: 500 }).compositeName).toBe(
      'Standard Seal Brown',
    );
    expect(buildBayAppearanceProfile({ bayBlackDistribution: 900, bodyToneScore: 500 }).compositeName).toBe(
      'Standard Seal Brown',
    );
  });

  it('produces Wild Bay and American Saddlebred seal brown from pure molecular bay DNA + bayBlackDistribution', () => {
    // Pure molecular bay genotype (E/e A/a — zero A+ or At alleles!)
    const { storedGenome, source } = molecularRecordFor({ ...wildType });

    const wildBay = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({ bayBlackDistribution: 220 }), {
      breed: 'American Saddlebred',
      includeModifiersInDisplayName: false,
    });
    expect(wildBay.status).toBe('resolved');
    expect(wildBay.phenotype.baseColorName).toBe('Wild Bay');
    expect(wildBay.phenotype.bayAppearanceProfile.blackDistribution).toBe('restrictedPoints');

    const saddlebredSeal = resolveMolecularPhenotypeName(
      storedGenome,
      source,
      tendencyRecord({ bayBlackDistribution: 780 }),
      {
        breed: 'American Saddlebred',
        shadeAxes: { pheomelaninDepth: 500, saturation: 500, eumelaninDepth: 800 },
      },
    );
    expect(saddlebredSeal.status).toBe('resolved');
    expect(saddlebredSeal.phenotype.baseColorName).toBe('Standard Seal Brown');
    expect(saddlebredSeal.phenotype.bayAppearanceProfile.blackDistribution).toBe('extendedShading');

    const nearBodyWideSeal = resolveMolecularPhenotypeName(
      storedGenome,
      source,
      tendencyRecord({ bayBlackDistribution: 910 }),
      { breed: 'American Saddlebred' },
    );
    expect(nearBodyWideSeal.status).toBe('resolved');
    expect(nearBodyWideSeal.phenotype.baseColorName).toBe('Standard Seal Brown');
    expect(nearBodyWideSeal.phenotype.bayAppearanceProfile.blackDistribution).toBe('nearBodyWide');

    // Saddlebred Seal Buckskin & Sable Cream Champagne from molecular bay DNA + EXTENDED_SHADING!
    const sealBuckskinRec = molecularRecordFor({ ...wildType, Cr_Cream: 'Cr/n' });
    const sealBuckskin = resolveMolecularPhenotypeName(
      sealBuckskinRec.storedGenome,
      sealBuckskinRec.source,
      tendencyRecord({ bayBlackDistribution: 800 }),
      { breed: 'American Saddlebred' },
    );
    expect(sealBuckskin.status).toBe('resolved');
    expect(sealBuckskin.phenotype.baseColorName).toBe('Seal Buckskin');

    const sableCreamChRec = molecularRecordFor({
      ...wildType,
      Cr_Cream: 'Cr/n',
      Ch_Champagne: 'Ch/n',
    });
    const sableCreamCh = resolveMolecularPhenotypeName(
      sableCreamChRec.storedGenome,
      sableCreamChRec.source,
      tendencyRecord({ bayBlackDistribution: 800 }),
      { breed: 'American Saddlebred' },
    );
    expect(sableCreamCh.status).toBe('resolved');
    expect(sableCreamCh.phenotype.baseColorName).toBe('Sable Cream Champagne');
  });
});

describe('Continuous shade axes (q329: Honey Bay, Isabella Palomino, Copper Buckskin)', () => {
  it('classifies Honey Bay, Isabella Palomino, and Copper Buckskin cleanly from continuous axes', () => {
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 120 }).colorName).toBe('Honey Bay');
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 300 }).colorName).toBe('Golden Bay');
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 500, saturation: 500 }).colorName).toBe(
      'Standard Bay',
    );
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 500, saturation: 800 }).colorName).toBe('Blood Bay');
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 700 }).colorName).toBe('Copper Bay');
    expect(resolveContinuousFamilyShade('Bay', { pheomelaninDepth: 900 }).colorName).toBe('Mahogany Bay');

    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 100 }).colorName).toBe('Isabella Palomino');
    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 300 }).colorName).toBe('Light Palomino');
    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 500 }).colorName).toBe('Classic Palomino');
    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 650 }).colorName).toBe('Golden Palomino');
    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 820 }).colorName).toBe('Dark Palomino');
    expect(resolveContinuousFamilyShade('Palomino', { pheomelaninDepth: 950 }).colorName).toBe('Chocolate Palomino');

    expect(resolveContinuousFamilyShade('Buckskin', { pheomelaninDepth: 120 }).colorName).toBe('Buttermilk Buckskin');
    expect(resolveContinuousFamilyShade('Buckskin', { pheomelaninDepth: 350 }).colorName).toBe('Classic Buckskin');
    expect(resolveContinuousFamilyShade('Buckskin', { pheomelaninDepth: 620 }).colorName).toBe('Golden Buckskin');
    expect(resolveContinuousFamilyShade('Buckskin', { pheomelaninDepth: 850 }).colorName).toBe('Copper Buckskin');

    expect(resolveContinuousFamilyShade('Chestnut', { pheomelaninDepth: 100 }).colorName).toBe('Light Chestnut');
    expect(resolveContinuousFamilyShade('Chestnut', { pheomelaninDepth: 940 }).colorName).toBe('Liver Chestnut');

    expect(resolveContinuousFamilyShade('Black', { eumelaninDepth: 150 }).colorName).toBe('Fading Black');
    expect(resolveContinuousFamilyShade('Black', { eumelaninDepth: 800 }).colorName).toBe('Nonfading Black');
  });

  it('resolves Honey Bay, Isabella Palomino, and Copper Buckskin end-to-end via resolveMolecularPhenotypeName', () => {
    const bay = molecularRecordFor({ ...wildType });
    const honeyBay = resolveMolecularPhenotypeName(
      bay.storedGenome,
      bay.source,
      tendencyRecord({ bayBlackDistribution: 500 }),
      { shadeAxes: { pheomelaninDepth: 110, saturation: 450, eumelaninDepth: 800 } },
    );
    expect(honeyBay.phenotype.baseColorName).toBe('Honey Bay');

    const pal = molecularRecordFor({ ...wildType, E_Extension: 'e/e', Cr_Cream: 'Cr/n' });
    const isabella = resolveMolecularPhenotypeName(pal.storedGenome, pal.source, tendencyRecord({}), {
      shadeAxes: { pheomelaninDepth: 120, saturation: 400, eumelaninDepth: 500 },
    });
    expect(isabella.phenotype.baseColorName).toBe('Isabella Palomino');

    const buck = molecularRecordFor({ ...wildType, Cr_Cream: 'Cr/n' });
    const copperBuckskin = resolveMolecularPhenotypeName(
      buck.storedGenome,
      buck.source,
      tendencyRecord({ bayBlackDistribution: 500 }),
      { shadeAxes: { pheomelaninDepth: 840, saturation: 600, eumelaninDepth: 800 } },
    );
    expect(copperBuckskin.phenotype.baseColorName).toBe('Copper Buckskin');
  });
});

describe('Quantitative modifier naming (q328, q418: sooty fixed for life, flaxen red-only, pangare)', () => {
  it.each([
    ['D/nd2', 'Red Dun', 'Red Dun', false],
    ['D/D', 'Red Dun', 'Red Dun', false],
    ['nd1/nd2', 'Standard Chestnut', 'Flaxen Standard Chestnut', true],
    ['nd2/nd2', 'Standard Chestnut', 'Flaxen Standard Chestnut', true],
  ])(
    'resolves a red-base horse with high flaxen tendency and dun genotype %s',
    (dun, baseName, displayName, isFlaxen) => {
      const { storedGenome, source } = molecularRecordFor({ ...wildType, E_Extension: 'e/e', D_Dun: dun });
      const result = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({ flaxen: 880 }), {
        explicitShade: 'standard',
      });

      expect(result.status).toBe('resolved');
      expect(result.phenotype.baseColorName).toBe(baseName);
      expect(result.phenotype.displayColorName).toBe(displayName);
      expect(result.phenotype.modifiers.isFlaxen).toBe(isFlaxen);
    },
  );

  it('composes Sooty, Flaxen, and Pangaré into displayColorName while keeping baseColorName portrait-safe', () => {
    const buckskin = molecularRecordFor({ ...wildType, Cr_Cream: 'Cr/n' });
    const sootyBuck = resolveMolecularPhenotypeName(
      buckskin.storedGenome,
      buckskin.source,
      tendencyRecord({ bayBlackDistribution: 500, sooty: 820, flaxen: 900, pangare: 100 }),
      { shadeAxes: { pheomelaninDepth: 620, saturation: 500, eumelaninDepth: 750 } },
    );
    expect(sootyBuck.phenotype.baseColorName).toBe('Golden Buckskin');
    // Flaxen must NOT show on bay-based Buckskin even with high flaxen tendency.
    expect(sootyBuck.phenotype.modifiers.isFlaxen).toBe(false);
    expect(sootyBuck.phenotype.modifiers.isSooty).toBe(true);
    expect(sootyBuck.phenotype.modifiers.sootyFixedForLife).toBe(true);
    expect(sootyBuck.phenotype.displayColorName).toBe('Sooty Golden Buckskin');

    // Chestnut expresses Flaxen + Sooty + Pangaré cleanly.
    const chestnut = molecularRecordFor({ ...wildType, E_Extension: 'e/e' });
    const flaxenLiver = resolveMolecularPhenotypeName(
      chestnut.storedGenome,
      chestnut.source,
      tendencyRecord({ sooty: 200, flaxen: 880, pangare: 200 }),
      { shadeAxes: { pheomelaninDepth: 930, saturation: 600, eumelaninDepth: 500 } },
    );
    expect(flaxenLiver.phenotype.baseColorName).toBe('Liver Chestnut');
    expect(flaxenLiver.phenotype.displayColorName).toBe('Flaxen Liver Chestnut');
    expect(flaxenLiver.phenotype.modifiers.intensities.flaxen).toBe('strong');

    // Wild Bay with Pangaré preserves RESTRICTED_POINTS and adds Pangaré prefix.
    const bay = molecularRecordFor({ ...wildType });
    const pangareWild = resolveMolecularPhenotypeName(
      bay.storedGenome,
      bay.source,
      tendencyRecord({ bayBlackDistribution: 180, sooty: 150, pangare: 700, flaxen: 900 }),
    );
    expect(pangareWild.phenotype.baseColorName).toBe('Wild Bay');
    expect(pangareWild.phenotype.displayColorName).toBe('Pangaré Wild Bay');
    expect(pangareWild.phenotype.bayAppearanceProfile.blackDistribution).toBe('restrictedPoints');

    // Black and double-cream suppress sooty, flaxen, and pangare visibility.
    const blackMods = evaluateQuantitativeModifiers({
      tendencies: { sooty: 950, flaxen: 950, pangare: 950 },
      baseFamily: 'black',
    });
    expect(blackMods.labels).toEqual([]);
    const cremelloMods = evaluateQuantitativeModifiers({
      tendencies: { sooty: 950, flaxen: 950, pangare: 950 },
      baseFamily: 'red',
      creamCopies: 2,
    });
    expect(cremelloMods.labels).toEqual([]);
  });
});

describe('Molecular dominant white, W17 cis collapse, EDXW chestnut correction (q420), and q410 hygiene', () => {
  function genomeWithEca3(copyA, copyB = [], extraChromosomes = {}) {
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA3 = {
      copies: [
        {
          copyId: 'A',
          phasedVariants: copyA.map(variantId => ({
            variantId,
            phaseQuality: 'DIRECT',
            ...registryCallRepresentation(variantId),
          })),
        },
        {
          copyId: 'B',
          phasedVariants: copyB.map(variantId => ({
            variantId,
            phaseQuality: 'DIRECT',
            ...registryCallRepresentation(variantId),
          })),
        },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    Object.assign(genome.chromosomes, extraChromosomes);
    expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
    const colorGenotype = { synthetic: JSON.stringify(genome) };
    return {
      storedGenome: {
        recordVersion: appearanceGenomeRecordVersion,
        status: 'converted',
        sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
        sexChromosomes: sexChromosomesFor('Mare'),
        genome,
        unresolved: [],
        reconciliations: [],
        problems: [],
      },
      source: { colorGenotype, sex: 'Mare' },
    };
  }

  it('collapses cis-only KIT_W17 haplotype into 1 Dominant White allele and names W5/W20 compound accurately', () => {
    const w17 = genomeWithEca3(['KIT_W17_E667D', 'KIT_W17_L674P']);
    const w17Res = resolveMolecularPhenotypeName(w17.storedGenome, w17.source);
    expect(w17Res.status).toBe('resolved');
    expect(w17Res.phenotype.baseColorName).toBe('Dominant White');

    const w5 = genomeWithEca3(['KIT_W5']);
    expect(resolveMolecularPhenotypeName(w5.storedGenome, w5.source).phenotype.baseColorName).toBe(
      'Dominant White Sabino',
    );

    // Owner 2026-12-07 (Equoria-a5x2w): W20 adds white and never names the
    // color, as in the live engine. W20/W20 keeps its own color; W20 with W22
    // is named by W22 alone (was Compound Dominant White for both).
    const w20Hom = genomeWithEca3(['KIT_W20'], ['KIT_W20']);
    const w20HomName = resolveMolecularPhenotypeName(w20Hom.storedGenome, w20Hom.source).phenotype;
    expect(w20HomName.patterns.isWhite).toBe(false);
    expect(w20HomName.patterns.hasWhiteEnhancer).toBe(true);
    expect(w20HomName.baseColorName).toBe(w20HomName.underlyingColorName);

    const w20w22 = genomeWithEca3(['KIT_W20', 'KIT_W22']);
    expect(resolveMolecularPhenotypeName(w20w22.storedGenome, w20w22.source).phenotype.baseColorName).toBe(
      'Dominant White Sabino',
    );
  });

  it('treats EDXW as white-pattern-only on chestnut (q420) and omits all health/fictional-locus fields (q410)', () => {
    const edxwChestnut = { ...wildType, E_Extension: 'e/e', A_Agouti: 'A/a', EDXW: 'EDXW1/n' };
    const { storedGenome, source } = molecularRecordFor(edxwChestnut);
    const res = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({}), {
      explicitShade: 'standard',
    });
    expect(res.status).toBe('resolved');
    expect(res.phenotype.basePigmentFamily).toBe('red');
    expect(res.phenotype.baseColorName).toBe('Standard Chestnut');
    expect(res.phenotype.patterns.hasEdenWhite).toBe(true);

    const audit = auditMolecularPhenotypeNaming({
      storedGenome,
      colorGenotype: edxwChestnut,
      explicitShade: 'standard',
    });
    expect(audit.outcome).toBe('expectedMolecularGap');
    expect(audit.reason).toBe('edxwWhitePatternOnly');

    const serialized = JSON.stringify(res.phenotype);
    expect(serialized).not.toMatch(/melanoma|tumor|cancer|mcoa|deafness|health|disease|risk/i);
    expect(serialized).not.toMatch(/\bI1\b|\bI4\b|\bSTY\b|\bNF\/fb\b/);
  });

  // Q-DESK-1089 B and q315/q316: a horse looks Mushroom only when both parents passed it on.
  it.each([
    ['Mushroom Chestnut', { E_Extension: 'e/e' }],
    ['Mushroom Palomino', { E_Extension: 'e/e', Cr_Cream: 'n/Cr' }],
    ['Mushroom Red Dun', { E_Extension: 'e/e', D_Dun: 'D/nd2' }],
    ['Mushroom Red Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }],
    ['Mushroom Black', { A_Agouti: 'a/a' }],
    ['Mushroom Smoky Black', { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }],
    ['Mushroom Bay', {}],
    ['Mushroom Buckskin', { Cr_Cream: 'n/Cr' }],
    ['Mushroom Bay Dun', { D_Dun: 'D/nd2' }],
    ['Mushroom Bay Roan', { Rn_Roan: 'Rn/rn' }],
    ['Mushroom Seal Brown', { A_Agouti: 'At/a' }, 780],
  ])('names a horse %s only when both parents passed Mushroom on', (name, genes, bayBlackDistribution = 500) => {
    const nameWith = pair => {
      const { storedGenome, source } = molecularRecordFor({ ...wildType, ...genes, MFSD12_Mushroom: pair });
      const res = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({ bayBlackDistribution }), {
        breed: 'Shetland pony',
        explicitShade: 'standard',
      });
      expect(res.status).toBe('resolved');
      return res.phenotype.baseColorName;
    };
    expect(nameWith('M/M')).toBe(name);
    expect(nameWith('M/N')).not.toContain('Mushroom');
  });

  it('respects phased SLC45A2 trans vs cis compounds (Cr+Prl and Sno+Sun)', () => {
    function eca21Phased(copyA, copyB) {
      const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
      genome.chromosomes.ECA21 = {
        copies: [
          {
            copyId: 'A',
            phasedVariants: copyA.map(variantId => ({
              variantId,
              phaseQuality: 'DIRECT',
              ...registryCallRepresentation(variantId),
            })),
          },
          {
            copyId: 'B',
            phasedVariants: copyB.map(variantId => ({
              variantId,
              phaseQuality: 'DIRECT',
              ...registryCallRepresentation(variantId),
            })),
          },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      };
      expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
      const colorGenotype = { synthetic: JSON.stringify(genome) };
      return {
        storedGenome: {
          recordVersion: appearanceGenomeRecordVersion,
          status: 'converted',
          sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
          sexChromosomes: sexChromosomesFor('Mare'),
          genome,
          unresolved: [],
          reconciliations: [],
          problems: [],
        },
        source: { colorGenotype, sex: 'Mare' },
      };
    }

    const transCrPrl = eca21Phased(['SLC45A2_Cr'], ['SLC45A2_Prl']);
    expect(
      resolveMolecularPhenotypeName(transCrPrl.storedGenome, transCrPrl.source, tendencyRecord({}), {
        explicitShade: 'standard',
      }).phenotype.baseColorName,
    ).toBe('Buckskin Pearl');

    const cisCrPrl = eca21Phased(['SLC45A2_Cr', 'SLC45A2_Prl'], []);
    expect(
      resolveMolecularPhenotypeName(cisCrPrl.storedGenome, cisCrPrl.source, tendencyRecord({}), {
        explicitShade: 'standard',
      }).phenotype.baseColorName,
    ).toBe('Classic Buckskin');

    const transSnoSun = eca21Phased(['SLC45A2_Sno'], ['SLC45A2_Sun']);
    expect(
      resolveMolecularPhenotypeName(transSnoSun.storedGenome, transSnoSun.source, tendencyRecord({}), {
        explicitShade: 'standard',
      }).phenotype.baseColorName,
    ).toBe('Snowdrop Sunshine Bay');

    const cisSnoSun = eca21Phased(['SLC45A2_Sno', 'SLC45A2_Sun'], []);
    expect(
      resolveMolecularPhenotypeName(cisSnoSun.storedGenome, cisSnoSun.source, tendencyRecord({}), {
        explicitShade: 'standard',
      }).phenotype.baseColorName,
    ).toBe('Standard Bay');
  });

  it('rejects missing/stale/unresolved records and handles quarantined tendencies and bad inputs cleanly', () => {
    expect(resolveMolecularPhenotypeName(null, {}, null).status).toBe('rejected');
    expect(evaluateQuantitativeModifiers(null).labels).toEqual([]);
    expect(auditMolecularPhenotypeNaming(null).outcome).toBe('unexpectedMismatch');
    expect(classifyBayBodyTone(Number.NaN)).toBe('red');
    expect(classifyBlackPigmentQuality(Number.POSITIVE_INFINITY)).toBe('soft');

    const nullProtoSeed = Object.create(null);
    const bayRecSeed = molecularRecordFor({ ...wildType });
    expect(
      resolveMolecularPhenotypeName(bayRecSeed.storedGenome, bayRecSeed.source, tendencyRecord({}), {
        individualSeed: nullProtoSeed,
      }).status,
    ).toBe('resolved');

    const badExt = { ...wildType, E_Extension: 'INVALID' };
    const badExtRec = molecularRecordFor(badExt);
    const badExtRes = resolveMolecularPhenotypeName(badExtRec.storedGenome, badExtRec.source);
    expect(badExtRes.status).toBe('rejected');
    expect(badExtRes.reason).toBe('unresolvedBasePigment');

    const bayRec = molecularRecordFor({ ...wildType });
    const quarantined = quarantinedTendencyRecord('breedSeed', [{ code: 'noBreedMeans' }]);
    const res = resolveMolecularPhenotypeName(bayRec.storedGenome, bayRec.source, quarantined, {
      explicitShade: 'standard',
    });
    expect(res.status).toBe('resolved');
    expect(res.phenotype.tendencyStatus).toBe('quarantined');
    expect(res.phenotype.baseColorName).toBe('Standard Bay');
  });
});
