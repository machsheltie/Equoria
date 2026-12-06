/**
 * appearanceWhitePatternResolver.test.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): dark white-pattern presence resolver over
 * stored `current` Horse.appearanceGenome records (q409 presence-only, q410
 * zero health genetics, q408 evidence/provenance metadata, q404/q440 dark).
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
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  resolveWhitePatternPresence,
  whitePatternFamilies,
  whitePatternFamilyForVariant,
  whitePatternResolverVersion,
} from '../services/appearanceWhitePatternResolver.mjs';

function buildPhasedGenome({ copyA = [], copyB = [], unphased = [], sexChromosomes = 'XX' }) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes });
  const ensureChr = chr => {
    genome.chromosomes[chr] ??= {
      copies:
        chr === 'ECAX' && sexChromosomes === 'XY'
          ? [{ copyId: 'X', phasedVariants: [] }]
          : [
              { copyId: 'A', phasedVariants: [] },
              { copyId: 'B', phasedVariants: [] },
            ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    return genome.chromosomes[chr];
  };

  for (const variantId of copyA) {
    const chr = variantRegistry[variantId].chromosome;
    ensureChr(chr).copies[0].phasedVariants.push({
      variantId,
      phaseQuality: 'DIRECT',
      ...registryCallRepresentation(variantId),
    });
  }
  for (const variantId of copyB) {
    const chr = variantRegistry[variantId].chromosome;
    ensureChr(chr).copies[1].phasedVariants.push({
      variantId,
      phaseQuality: 'DIRECT',
      ...registryCallRepresentation(variantId),
    });
  }
  for (const [variantId, dosage] of unphased) {
    const chr = variantRegistry[variantId].chromosome;
    if (chr === null) {
      genome.unplacedCalls.push({
        variantId,
        dosage,
        ...registryCallRepresentation(variantId),
      });
      continue;
    }
    const c = ensureChr(chr);
    c.phaseResolution = 'UNRESOLVED';
    c.unphasedCalls.push({
      variantId,
      dosage,
      ...registryCallRepresentation(variantId),
    });
  }
  return genome;
}

function wrapCurrent(genome, sex = 'Mare') {
  expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
  const colorGenotype = { synthetic: JSON.stringify(genome) };
  return {
    stored: {
      recordVersion: appearanceGenomeRecordVersion,
      status: 'converted',
      sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
      sexChromosomes: sexChromosomesFor(sex),
      genome,
      unresolved: [],
      reconciliations: [],
      problems: [],
    },
    source: { colorGenotype, sex },
  };
}

describe('appearanceWhitePatternResolver (q409 presence-only, q410 no health)', () => {
  it('classifies every white-pattern variant (W1–W39, SW1–SW10, TO, SB1, O, EDXW1–3, LP, PATN1, BR1, sentinels)', () => {
    const whiteModels = new Set([
      'kitWhiteSpotting',
      'kitTobiano',
      'kitSabino1',
      'kitClassicRoan',
      'splashWhite',
      'ednrbFrame',
      'hps5EdenWhite',
      'leopardComplex',
      'brindle1Mbtps2',
    ]);
    for (const entry of Object.values(variantRegistry)) {
      const family = whitePatternFamilyForVariant(entry.variantId);
      if (whiteModels.has(entry.phenotypeModelId)) {
        expect(whitePatternFamilies).toContain(family);
      } else {
        expect(family).toBeNull();
      }
    }
  });

  it('resolves an empty genome with zero present white patterns and zero invented masks', () => {
    const { stored, source } = wrapCurrent(buildPhasedGenome({}));
    const res = resolveWhitePatternPresence(stored, source);
    expect(res.status).toBe('resolved');
    expect(res.maskPresence.resolverVersion).toBe(whitePatternResolverVersion);
    expect(res.maskPresence.hasAnyWhitePattern).toBe(false);
    expect(res.maskPresence.presentFamilies).toEqual([]);
    expect(res.maskPresence.dominantWhiteEnhancerOnly).toBe(false);
    expect(res.maskPresence.crypticPatterns).toEqual([]);
    expect(res.maskPresence.breedProvenanceAudit).toBeNull();
  });

  it('detects phased cis haplotypes (W17, W20+W22, W32+W35, W35+W37) and audits breed provenance', () => {
    const genome = buildPhasedGenome({
      copyA: ['KIT_W35', 'KIT_W37'],
      copyB: ['KIT_TO'],
    });
    const { stored, source } = wrapCurrent(genome);
    const res = resolveWhitePatternPresence(stored, source, { breedName: 'Zangersheide' });
    expect(res.status).toBe('resolved');
    expect(res.maskPresence.hasAnyWhitePattern).toBe(true);
    expect(res.maskPresence.presentFamilies).toEqual(['dominantWhite', 'tobiano']);
    expect(res.maskPresence.detectedHaplotypes).toEqual([
      {
        haplotypeId: 'KIT_W35_W37',
        chromosome: 'ECA3',
        variantIds: ['KIT_W35', 'KIT_W37'],
        copies: 1,
      },
    ]);
    expect(res.maskPresence.families.dominantWhite.haplotypes).toHaveLength(1);
    expect(res.maskPresence.breedProvenanceAudit).toContainEqual(
      expect.objectContaining({
        unitId: 'KIT_W35_W37',
        eligible: true,
        evidenceBasis: 'documented',
      }),
    );
  });

  it('flags dominantWhiteEnhancerOnly when KIT_W20 is the sole dominant-white call', () => {
    const { stored, source } = wrapCurrent(buildPhasedGenome({ copyA: ['KIT_W20'] }));
    const res = resolveWhitePatternPresence(stored, source);
    expect(res.status).toBe('resolved');
    expect(res.maskPresence.presentFamilies).toEqual(['dominantWhite']);
    expect(res.maskPresence.dominantWhiteEnhancerOnly).toBe(true);
  });

  it('resolves newly added W1–W39 variants (e.g. W1, W11, W24, W33, W38, W39) and marks W39 stock provenance', () => {
    const { stored, source } = wrapCurrent(buildPhasedGenome({ copyA: ['KIT_W1'], copyB: ['KIT_W39'] }));
    const res = resolveWhitePatternPresence(stored, source, { breedName: 'Freiberger' });
    expect(res.status).toBe('resolved');
    expect(res.maskPresence.families.dominantWhite.totalCopies).toBe(2);
    expect(res.maskPresence.families.dominantWhite.variants.map(v => v.variantId)).toEqual(['KIT_W1', 'KIT_W39']);
    expect(res.maskPresence.breedProvenanceAudit).toEqual([
      expect.objectContaining({ unitId: 'KIT_W1', eligible: true, evidenceBasis: 'documented' }),
      expect.objectContaining({
        unitId: 'KIT_W39',
        eligible: false,
        reason: 'outsideDocumentedProvenance',
      }),
    ]);
  });

  it('tracks cryptic PATN1 without LP and records legacy sentinels cleanly', () => {
    const colorGenotype = {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      SW_SplashWhite: 'SW/n',
      PATN1_Pattern1: 'PATN1/n',
      LP_LeopardComplex: 'lp/lp',
    };
    const stored = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
    const res = resolveWhitePatternPresence(stored, { colorGenotype, sex: 'Mare' });
    expect(res.status).toBe('resolved');
    expect(res.maskPresence.presentFamilies).toEqual(['splash', 'patternOne']);
    expect(res.maskPresence.families.splash.hasLegacySentinel).toBe(true);
    expect(res.maskPresence.crypticPatterns).toEqual(['patternOneWithoutLeopardComplex']);
  });

  it('rejects stale or missing appearance genome records cleanly without throwing', () => {
    const missing = resolveWhitePatternPresence(null, { colorGenotype: { E_Extension: 'E/E' }, sex: 'Mare' });
    expect(missing.status).toBe('rejected');

    const original = { E_Extension: 'E/e', TO_Tobiano: 'TO/n' };
    const stored = buildAppearanceGenomeRecord(original, 'Mare');
    const stale = resolveWhitePatternPresence(stored, {
      colorGenotype: { E_Extension: 'e/e', TO_Tobiano: 'TO/n' },
      sex: 'Mare',
    });
    expect(stale.status).toBe('rejected');
    expect(stale.reason).toBe('stale');
  });

  it('never emits health/deafness/MCOA/melanoma keys or pixel mask extents (q409, q410)', () => {
    const { stored, source } = wrapCurrent(
      buildPhasedGenome({ copyA: ['MITF_SW1', 'EDNRB_O', 'TRPM1_LP', 'HPS5_EDXW1'] }),
    );
    const res = resolveWhitePatternPresence(stored, source);
    expect(res.status).toBe('resolved');
    const serialized = JSON.stringify(res.maskPresence);
    expect(serialized).not.toMatch(/health|deaf|mcoa|melanoma|nightBlindness|percentExtent|pixelMask/i);
  });

  it('audits unphased W17 and W35+W37 co-occurrences as unresolvedCoOccurrence without inventing cis phase or duplicating members', () => {
    const unphasedW17 = buildPhasedGenome({
      unphased: [
        ['KIT_W17_E667D', 1],
        ['KIT_W17_L674P', 1],
        ['MC1R_e', 1],
      ],
    });
    const w17Wrapped = wrapCurrent(unphasedW17);
    const w17Res = resolveWhitePatternPresence(w17Wrapped.stored, w17Wrapped.source, {
      breedName: 'Japanese Draft',
    });
    expect(w17Res.status).toBe('resolved');
    expect(w17Res.maskPresence.detectedHaplotypes).toEqual([]);
    expect(w17Res.maskPresence.breedProvenanceAudit).toEqual([
      expect.objectContaining({
        unitId: 'KIT_W17',
        phaseState: 'unresolvedCoOccurrence',
        eligible: true,
        evidenceBasis: 'documented',
      }),
    ]);

    const unphasedW35W37 = buildPhasedGenome({
      unphased: [
        ['KIT_W35', 1],
        ['KIT_W37', 1],
      ],
    });
    const w35Wrapped = wrapCurrent(unphasedW35W37);
    const w35Res = resolveWhitePatternPresence(w35Wrapped.stored, w35Wrapped.source, {
      breedName: 'Zangersheide',
    });
    expect(w35Res.status).toBe('resolved');
    expect(w35Res.maskPresence.detectedHaplotypes).toEqual([]);
    expect(w35Res.maskPresence.breedProvenanceAudit).toEqual([
      expect.objectContaining({
        unitId: 'KIT_W35_W37',
        phaseState: 'unresolvedCoOccurrence',
        eligible: true,
        evidenceBasis: 'documented',
      }),
    ]);
  });

  it('never throws when options is null and omits duplicate haplotype members on phased KIT_W35_W37', () => {
    const { stored, source } = wrapCurrent(buildPhasedGenome({ copyA: ['KIT_W35', 'KIT_W37', 'MC1R_e'] }));
    const nullOptRes = resolveWhitePatternPresence(stored, source, null);
    expect(nullOptRes.status).toBe('resolved');
    expect(nullOptRes.maskPresence.breedProvenanceAudit).toBeNull();

    const audited = resolveWhitePatternPresence(stored, source, { breedName: 'Zangersheide' });
    expect(audited.status).toBe('resolved');
    expect(audited.maskPresence.breedProvenanceAudit.map(e => e.unitId)).toEqual(['KIT_W35_W37']);
  });
});
