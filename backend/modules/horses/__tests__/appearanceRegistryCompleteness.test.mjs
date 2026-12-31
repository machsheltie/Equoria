/**
 * appearanceRegistryCompleteness.test.mjs
 *
 * Equoria-8xxnf.10: completeness, provenance, phase, and data-only extension
 * tests for the expanded visible-appearance variant registry:
 *   - SLC24A5_TE1 / SLC24A5_TE2 (Paso Fino tiger-eye iris; not a coat dilution)
 *   - CURLY_KRT25 / CURLY_SP6 (ECA11 curly coat; breed-provenance gated)
 *   - KIT_RN1 / KIT_RN2 / KIT_RN3 (associated KIT marker haplotypes, never causal
 *     and never flattened to Rn) plus roanUnknownKit unexplained-roan route
 *   - MITF_Mac (single-case de novo provenance; no ordinary founders)
 *   - W17 1-bp Vault-vs-code discrepancy documented (following OMIA / q393)
 *   - Snowdrop (q322/q408) and Japanese G2 gray (Kawate 2026) provenance
 *   - Data-only registry extension without schema migration (§18.4)
 *
 * Real code, pure data + pure functions, zero mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { getBreedProfile } from '../data/breedProfileLoader.mjs';
import {
  variantRegistry,
  getVariant,
  cisIncompatibilityReason,
  listFoundationGenerationUnits,
  registryVersion,
  createExtendedVariantRegistry,
} from '../services/appearanceVariantRegistry.mjs';
import { variant as buildVariant } from '../services/appearanceVariantBuilders.mjs';
import {
  evaluateBreedProvenance,
  evaluateHomozygousViability,
  evaluateWhitePatternPairViability,
} from '../services/appearanceBreedProvenance.mjs';
import { registryAuthorityReconciliations } from '../services/appearanceResearchWatchRegistry.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';

function preferredMapping(entry) {
  return entry.mappings.find(m => m.assembly === entry.preferredMappingAssembly) ?? null;
}

function phasedCall(variantId, phaseQuality = 'DIRECT') {
  return { variantId, ...registryCallRepresentation(variantId), phaseQuality };
}

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedRoanAlleles = Object.fromEntries(
  readdirSync(breedsDir).map(file => {
    const body = readFileSync(join(breedsDir, file), 'utf8');
    const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
    const profile = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
    return [name, profile.allowedAlleles.Rn_Roan];
  }),
);
const breedHasRoan = alleles => (alleles ?? []).some(pair => /Rn/.test(pair));

describe('visible-appearance registry expansion: SLC24A5 TE1/TE2 and KRT25/SP6', () => {
  it('registers SLC24A5_TE1 and SLC24A5_TE2 on ECA1 with conservative B evidence, build metadata, and Mack 2017 source', () => {
    const te1 = getVariant('SLC24A5_TE1');
    const te2 = getVariant('SLC24A5_TE2');
    expect(te1).not.toBeNull();
    expect(te2).not.toBeNull();

    expect(te1).toMatchObject({
      variantId: 'SLC24A5_TE1',
      gene: 'SLC24A5',
      chromosome: 'ECA1',
      callKind: 'SNV',
      inheritance: 'AUTOSOMAL',
      phenotypeModelId: 'slc24a5TigerEye',
      foundationGeneration: 'ALLOWED',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'observedViable' },
    });
    expect(preferredMapping(te1)).toMatchObject({
      assembly: 'EquCab3.0',
      sourceAccession: 'NC_009144.3',
      startBp: 143145865,
      endBp: 143145865,
      reference: 'A',
      alternate: 'T',
    });
    expect(te1.evidence.tier).toBe('bStrongAssociation');
    expect(te1.evidence.populationScope).toBe('breedLimited');
    expect(te1.evidence.sourceIds.join(' ')).toMatch(/Mack 2017|28655738/);
    // Preserves the tier split between precision audit (B) and master spec summary (A).
    expect(te1.evidence.notes).toMatch(/precision audit.*B/i);

    expect(te2).toMatchObject({
      variantId: 'SLC24A5_TE2',
      gene: 'SLC24A5',
      chromosome: 'ECA1',
      callKind: 'INDEL',
      inheritance: 'AUTOSOMAL',
      phenotypeModelId: 'slc24a5TigerEye',
      foundationGeneration: 'ALLOWED',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'observedViable' },
    });
    expect(preferredMapping(te2)).toMatchObject({
      assembly: 'EquCab3.0',
      sourceAccession: 'NC_009144.3',
      startBp: 143129074,
      endBp: 143129702,
    });
    expect(te2.evidence.tier).toBe('bStrongAssociation');
    expect(te2.evidence.populationScope).toBe('breedLimited');
    expect(te2.evidence.sourceIds.join(' ')).toMatch(/Mack 2017|28655738/);
  });

  it('registers CURLY_KRT25 and CURLY_SP6 on ECA11 with OMIA/EquCab3 accessions and primary citations', () => {
    const krt25 = getVariant('CURLY_KRT25');
    const sp6 = getVariant('CURLY_SP6');
    expect(krt25).not.toBeNull();
    expect(sp6).not.toBeNull();

    expect(krt25).toMatchObject({
      variantId: 'CURLY_KRT25',
      gene: 'KRT25',
      chromosome: 'ECA11',
      callKind: 'SNV',
      inheritance: 'AUTOSOMAL',
      phenotypeModelId: 'curlyKrt25',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'observedViable' },
    });
    expect(preferredMapping(krt25)).toMatchObject({
      assembly: 'EquCab3.0',
      sourceAccession: 'NC_009154.3',
      startBp: 21962991,
      reference: 'G',
      alternate: 'A',
    });
    expect(krt25.evidence.tier).toBe('bStrongAssociation');
    expect(krt25.evidence.populationScope).toBe('breedLimited');
    expect(krt25.evidence.sourceIds.join(' ')).toMatch(/Morgenthaler 2017|29141579/);
    expect(krt25.evidence.sourceIds.join(' ')).toMatch(/Thomer 2018|29686323/);

    expect(sp6).toMatchObject({
      variantId: 'CURLY_SP6',
      gene: 'SP6',
      chromosome: 'ECA11',
      callKind: 'SNV',
      inheritance: 'AUTOSOMAL',
      phenotypeModelId: 'curlySp6',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'observedViable' },
    });
    expect(preferredMapping(sp6)).toMatchObject({
      assembly: 'EquCab3.0',
      sourceAccession: 'NC_009154.3',
      startBp: 24096309,
      reference: 'C',
      alternate: 'T',
    });
    expect(sp6.evidence.tier).toBe('bStrongAssociation');
    expect(sp6.evidence.populationScope).toBe('breedLimited');
    expect(sp6.evidence.sourceIds.join(' ')).toMatch(/Thomer 2018|29686323/);
  });

  it('keeps TE1/TE2 and KRT25/SP6 disabled for breeds lacking provenance and enabled for documented breeds', () => {
    for (const teId of ['SLC24A5_TE1', 'SLC24A5_TE2']) {
      expect(evaluateBreedProvenance(teId, 'Paso Fino')).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
      });
      // 'Puerto Rican Paso Fino' is the Vault study population, not an Equoria breed
      // (fix round 1, minor 10); Equoria's breed is 'Paso Fino'.
      for (const nonProvenance of ['Thoroughbred', 'Arabian', 'American Quarter Horse', 'American Bashkir Curly']) {
        expect(evaluateBreedProvenance(teId, nonProvenance)).toMatchObject({
          eligible: false,
          reason: 'outsideDocumentedProvenance',
        });
      }
    }

    for (const curlyId of ['CURLY_KRT25', 'CURLY_SP6']) {
      expect(evaluateBreedProvenance(curlyId, 'American Bashkir Curly')).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
      });
      // 'Missouri Fox Trotter' is not an Equoria breed and no Vault source names it (fix round 1).
      for (const nonProvenance of ['Thoroughbred', 'Arabian', 'Paso Fino', 'Hanoverian horse', 'Andalusian']) {
        expect(evaluateBreedProvenance(curlyId, nonProvenance)).toMatchObject({
          eligible: false,
          reason: 'outsideDocumentedProvenance',
        });
      }
    }
  });

  it('supports cis and trans phasing for TE1/TE2 on ECA1 and KRT25/SP6 on ECA11 without false conflict', () => {
    expect(cisIncompatibilityReason('SLC24A5_TE1', 'SLC24A5_TE2')).toBeNull();
    expect(cisIncompatibilityReason('CURLY_KRT25', 'CURLY_SP6')).toBeNull();

    const transGenome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    transGenome.chromosomes.ECA1 = {
      copies: [
        { copyId: 'A', phasedVariants: [phasedCall('SLC24A5_TE1')] },
        { copyId: 'B', phasedVariants: [phasedCall('SLC24A5_TE2')] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    transGenome.chromosomes.ECA11 = {
      copies: [
        { copyId: 'A', phasedVariants: [phasedCall('CURLY_KRT25'), phasedCall('CURLY_SP6')] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    expect(validateAppearanceGenome(transGenome)).toEqual({ valid: true, errors: [] });

    const source = { colorGenotype: { E_Extension: 'E/E', A_Agouti: 'A/A' }, sex: 'Mare' };
    const stored = { ...buildAppearanceGenomeRecord(source.colorGenotype, source.sex), genome: transGenome };
    const resolved = resolveAppearanceGenome(stored, source);
    expect(resolved.status).toBe('resolved');
    expect(resolved.interpretation.unclassifiedVariantIds).toEqual([]);
    expect(resolved.interpretation.iris).toMatchObject({
      tigerEye1: { copies: 1 },
      tigerEye2: { copies: 1 },
      compoundPhase: 'trans',
    });
    expect(resolved.interpretation.hairStructure).toMatchObject({
      curlyKrt25: { copies: 1 },
      curlySp6: { copies: 1 },
    });
    // TE1/TE2 are iris-only and must not appear as coat dilutions.
    expect(resolved.interpretation.dilutions).not.toHaveProperty('tigerEye1');
    expect(resolved.interpretation.dilutions).not.toHaveProperty('tigerEye2');
  });
});

describe('classic roan KIT linked marker haplotypes RN1/RN2/RN3 and unexplained route', () => {
  it('registers KIT_RN1, KIT_RN2, and KIT_RN3 as linked KIT haplotypes, never causal and never flattened to Rn', () => {
    const rn1 = getVariant('KIT_RN1');
    const rn2 = getVariant('KIT_RN2');
    const rn3 = getVariant('KIT_RN3');
    expect(rn1).not.toBeNull();
    expect(rn2).not.toBeNull();
    expect(rn3).not.toBeNull();
    expect(getVariant('KIT_Rn')).toBeNull();
    expect(Object.keys(variantRegistry).filter(id => /RN4|PIK3C3/i.test(id))).toEqual([]);

    for (const [entry, expectedHom, expectedMarkerCount, expectedScope, expectedPmid] of [
      [rn1, 'observedViable', 6, 'multiBreed', /40564257/],
      [rn2, 'observedViable', 5, 'breedLimited', /40564257/],
      [rn3, 'UNKNOWN', 2, 'breedLimited', /40867714/],
    ]) {
      expect(entry.gene).toBe('KIT');
      expect(entry.chromosome).toBe('ECA3');
      expect(entry.callKind).toBe('haplotypeMarker');
      expect(entry.isSentinel).toBe(false);
      expect(entry.isCausalAllele).toBe(false);
      expect(entry.associationKind).toBe('linkedHaplotypeMarker');
      expect(entry.evidence.tier).toBe('cCandidate');
      expect(entry.evidence.detectionBasis).toBe('linkedMarkerAssayPossible');
      expect(entry.evidence.populationScope).toBe(expectedScope);
      expect(entry.evidence.sourceIds.join(' ')).toMatch(expectedPmid);
      expect(entry.zygosityEvidence.heterozygous).toBe('observedViable');
      expect(entry.zygosityEvidence.homozygous).toBe(expectedHom);
      expect(entry.markerLoci).toHaveLength(expectedMarkerCount);
      for (const locus of entry.markerLoci) {
        expect(Number.isInteger(locus.startBp)).toBe(true);
        expect(Number.isInteger(locus.endBp)).toBe(true);
        expect(typeof locus.hgvs).toBe('string');
      }
    }

    // RN1 and RN2 homozygotes are observed viable; RN3 homozygote stays unknown (reroll).
    expect(evaluateHomozygousViability('KIT_RN1')).toMatchObject({ outcome: 'viable', rerollRequired: false });
    expect(evaluateHomozygousViability('KIT_RN2')).toMatchObject({ outcome: 'viable', rerollRequired: false });
    expect(evaluateHomozygousViability('KIT_RN3')).toMatchObject({
      homozygousStatus: 'UNKNOWN',
      outcome: 'silentReroll',
      rerollRequired: true,
    });
  });

  it('allows RN1/RN2/RN3 to coexist in cis with KIT_W20, KIT_SB1, and KIT_TO on ECA3', () => {
    for (const rnId of ['KIT_RN1', 'KIT_RN2', 'KIT_RN3']) {
      expect(cisIncompatibilityReason(rnId, 'KIT_W20')).toBeNull();
      expect(cisIncompatibilityReason(rnId, 'KIT_SB1')).toBeNull();
      expect(cisIncompatibilityReason(rnId, 'KIT_TO')).toBeNull();
    }

    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA3 = {
      copies: [
        { copyId: 'A', phasedVariants: [phasedCall('KIT_RN1'), phasedCall('KIT_W20')] },
        { copyId: 'B', phasedVariants: [phasedCall('KIT_RN2'), phasedCall('KIT_TO')] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
  });

  it('retains roanUnknownKit as the evidence-qualified unexplained classic-roan route', () => {
    const unknownRoan = getVariant('roanUnknownKit');
    expect(unknownRoan).toMatchObject({
      variantId: 'roanUnknownKit',
      gene: 'KIT',
      chromosome: 'ECA3',
      isSentinel: true,
      isCausalAllele: false,
      phenotypeModelId: 'kitClassicRoan',
      foundationGeneration: 'legacyOnly',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'observedViable' },
    });
    expect(unknownRoan.evidence.tier).toBe('qQuantitativeOrUnresolved');
    expect(unknownRoan.evidence.detectionBasis).toBe('phenotypeOrBreedingEstimateOnly');
    expect(unknownRoan.evidence.sourceIds.join(' ')).toMatch(/Everts 2025|40564257/);
  });

  it('scopes RN2 and RN3 to documented stock breeds while rejecting unrelated breeds', () => {
    for (const rnId of ['KIT_RN2', 'KIT_RN3']) {
      expect(evaluateBreedProvenance(rnId, 'American Quarter Horse')).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
      });
      expect(evaluateBreedProvenance(rnId, 'American Paint Horse')).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
      });
      expect(evaluateBreedProvenance(rnId, 'Icelandic horse')).toMatchObject({
        eligible: false,
        reason: 'outsideDocumentedProvenance',
      });
    }
  });
});

describe('MITF Macchiato single-case record and registry authority reconciliations', () => {
  it('records MITF_Mac with single-case provenance, no ordinary founders, and unknown homozygote', () => {
    const mac = getVariant('MITF_Mac');
    expect(mac).not.toBeNull();
    expect(mac).toMatchObject({
      variantId: 'MITF_Mac',
      gene: 'MITF',
      chromosome: 'ECA16',
      callKind: 'SNV',
      phenotypeModelId: 'splashWhite',
      foundationGeneration: 'disabled',
      zygosityEvidence: { heterozygous: 'observedViable', homozygous: 'UNKNOWN' },
    });
    // Genomic coordinate only; the Vault's coding string is not pinned as correct (see the
    // source-inconsistency test below).
    expect(preferredMapping(mac)).toMatchObject({
      assembly: 'EquCab3.0',
      startBp: 21564980,
      reference: 'T',
      alternate: 'C',
    });
    expect(mac.evidence.detectionBasis).toBe('researchMethodOnly');
    expect(mac.evidence.sourceIds.join(' ')).toMatch(/Hauswirth 2012|23531944/);

    // Never enters ordinary or research foundation generation.
    const ordinaryIds = listFoundationGenerationUnits().map(u => u.unitId);
    const researchIds = listFoundationGenerationUnits({ includeResearchOnly: true }).map(u => u.unitId);
    expect(ordinaryIds).not.toContain('MITF_Mac');
    expect(researchIds).not.toContain('MITF_Mac');
    expect(evaluateBreedProvenance('MITF_Mac', 'Freiberger')).toMatchObject({
      eligible: false,
      reason: 'singleCaseNoOrdinaryFounders',
    });
    // Lies inside MITF_SW5 deletion on ECA16.
    expect(cisIncompatibilityReason('MITF_SW5', 'MITF_Mac')).toBe('overlappingSite');
  });

  it('documents the W17 1-bp Vault-vs-code discrepancy without silently erasing it, following OMIA / q393', () => {
    const e667d = getVariant('KIT_W17_E667D');
    const l674p = getVariant('KIT_W17_L674P');
    expect(preferredMapping(e667d)).toMatchObject({
      startBp: 79548264,
      reference: 'T',
      alternate: 'A',
      currentHgvs: 'c.2001A>T (p.E667D)',
    });
    expect(preferredMapping(l674p)).toMatchObject({
      startBp: 79548244,
      reference: 'A',
      alternate: 'G',
      currentHgvs: 'c.2021T>C (p.L674P)',
    });
    // Published and current HGVS stay separate: the current (q393) string is not copied into
    // publishedHgvs; the Vault's c.2000A>T row is kept in notes and the reconciliation log.
    expect(preferredMapping(e667d).publishedHgvs).not.toBe(preferredMapping(e667d).currentHgvs);
    expect(preferredMapping(e667d).publishedHgvs).toBeNull();
    // Explicitly documents both the followed source (OMIA / q393) and the Vault table's 79548265 / c.2000A>T row.
    expect(e667d.evidence.notes).toMatch(/79548265/);
    expect(e667d.evidence.notes).toMatch(/c\.2000A>T/);
    expect(e667d.evidence.notes).toMatch(/q393/);
    expect(e667d.evidence.notes).toMatch(/OMIA/);
  });

  it('records Snowdrop q322/q408 founder-line scope, Japanese G2 Kawate 2026 provenance, and EDXW unverified-coordinate notes', () => {
    const sno = getVariant('SLC45A2_Sno');
    expect(sno.foundationGeneration).toBe('lineageBound');
    expect(sno.evidence.tier).toBe('cCandidate');
    expect(sno.evidence.notes).toMatch(/q322/);

    const g2 = getVariant('STX17_G2');
    expect(g2.evidence.sourceIds.join(' ')).toMatch(/Kawate 2026|42435135/);
    expect(g2.evidence.notes).toMatch(/G1\/G3.*G2\/G2|confirmatory/i);

    for (const id of ['HPS5_EDXW1', 'HPS5_EDXW2', 'HPS5_EDXW3']) {
      const entry = getVariant(id);
      expect(preferredMapping(entry).mappingVerificationStatus).toBe('notIndependentlyVerified');
      expect(entry.evidence.notes).toMatch(/OMIA|assay-level confirmation/i);
    }
  });
});

describe('fix round 1: causal flags, roan breed scope, marker compounds and source inconsistencies', () => {
  it('derives isCausalAllele from the evidence tier: only tier A, never a marker, candidate or association', () => {
    for (const entry of Object.values(variantRegistry)) {
      const expected = entry.evidence.tier === 'aValidatedCausal' && entry.callKind !== 'haplotypeMarker';
      expect([entry.variantId, entry.isCausalAllele]).toEqual([entry.variantId, expected]);
    }
    for (const id of ['KIT_W37', 'KIT_W38', 'KIT_W39', 'SLC45A2_Sno', 'KIT_W32', 'SLC45A2_Sun']) {
      expect([id, getVariant(id).evidence.tier, getVariant(id).isCausalAllele]).toEqual([id, 'cCandidate', false]);
    }
    for (const id of ['HPS5_EDXW1', 'HPS5_EDXW2', 'HPS5_EDXW3', 'SLC24A5_TE1', 'SLC24A5_TE2', 'RFWD3_PATN1']) {
      expect([id, getVariant(id).isCausalAllele]).toEqual([id, false]);
    }
  });

  it('refuses to build a record that asserts causality above its evidence tier', () => {
    const build = evidence =>
      buildVariant('TEST_Claimed1', 'TEST', 'ECA5', {
        start: 1000000,
        ref: 'A',
        alt: 'G',
        evidence,
        citation: 'causal-flag guard fixture',
        hom: 'UNKNOWN',
        model: 'testDataOnlyExtension',
        isCausalAllele: true,
      });
    for (const evidence of ['C', 'B/C', 'B/D', 'B', 'A/B', 'D', 'Q/B']) {
      expect(() => build(evidence)).toThrow(/isCausalAllele/);
    }
    expect(build('A').isCausalAllele).toBe(true);
  });

  it('never lets a roan marker found in a breed whose seed file allows only rn/rn', () => {
    const rnOnly = Object.keys(seedRoanAlleles).filter(name => !breedHasRoan(seedRoanAlleles[name]));
    expect(rnOnly).toEqual(expect.arrayContaining(['Arabian', 'Friesian', 'Thoroughbred']));
    for (const rnId of ['KIT_RN1', 'KIT_RN2', 'KIT_RN3']) {
      for (const breed of rnOnly) {
        expect([rnId, breed, evaluateBreedProvenance(rnId, breed).eligible]).toEqual([rnId, breed, false]);
      }
      for (const breed of Object.keys(seedRoanAlleles)) {
        if (evaluateBreedProvenance(rnId, breed).eligible) {
          expect([rnId, breed, breedHasRoan(seedRoanAlleles[breed])]).toEqual([rnId, breed, true]);
        }
      }
    }
  });

  it('scopes RN1 to the breed the Vault names for it and leaves other roans to the unexplained route', () => {
    expect(evaluateBreedProvenance('KIT_RN1', 'American Quarter Horse')).toMatchObject({
      eligible: true,
      evidenceBasis: 'documented',
    });
    for (const breed of ['Arabian', 'Friesian', 'Thoroughbred', 'Paso Fino', 'Icelandic horse', 'Belgian Draft']) {
      expect(evaluateBreedProvenance('KIT_RN1', breed)).toMatchObject({ eligible: false });
    }
    // Every population label on a roan marker is a Vault-named study population.
    for (const rnId of ['KIT_RN1', 'KIT_RN2', 'KIT_RN3']) {
      for (const family of getVariant(rnId).breedsOrFamilies) {
        expect(['American Quarter Horse', 'American Paint Horse']).toContain(family);
      }
    }
  });

  it('serves the same Rn_Roan alleles from the DB breed rows as the seed files hold', () => {
    for (const [name, alleles] of Object.entries(seedRoanAlleles)) {
      expect([name, getBreedProfile(name).allowedAlleles.Rn_Roan]).toEqual([name, alleles]);
    }
  });

  it('names only real Equoria breeds in the breed-provenance rules this bead added', () => {
    const seedBreeds = new Set(Object.keys(seedRoanAlleles));
    expect(evaluateBreedProvenance('SLC24A5_TE1', 'Puerto Rican Paso Fino').eligible).toBe(false);
    for (const curlyId of ['CURLY_KRT25', 'CURLY_SP6']) {
      for (const notEquoria of ['North American Curly Horse', 'Missouri Fox Trotter']) {
        expect(evaluateBreedProvenance(curlyId, notEquoria).eligible).toBe(false);
      }
    }
    for (const breed of ['Paso Fino', 'American Bashkir Curly', 'American Quarter Horse', 'American Paint Horse']) {
      expect(seedBreeds.has(breed)).toBe(true);
    }
  });

  it('keeps linked roan markers out of same-gene compound re-rolls, but keeps the unknown homozygote re-roll', () => {
    for (const other of ['KIT_TO', 'KIT_W20', 'KIT_SB1', 'KIT_RN1', 'KIT_RN2']) {
      expect(evaluateWhitePatternPairViability('KIT_RN3', other)).toMatchObject({
        viable: true,
        rerollRequired: false,
      });
    }
    expect(evaluateWhitePatternPairViability('KIT_RN3', 'KIT_RN3')).toMatchObject({
      rerollRequired: true,
      reason: 'homozygousUnknown',
    });
    // A coding same-gene compound with an unproven homozygote still re-rolls (q394).
    expect(evaluateWhitePatternPairViability('KIT_W5', 'KIT_W10')).toMatchObject({
      rerollRequired: true,
      reason: 'unprovenSameGeneCompound',
    });
  });

  it('records the Vault TE1 and Macchiato coding strings as published but internally inconsistent', () => {
    const te1 = registryAuthorityReconciliations.slc24a5Te1CodingHgvs;
    const mac = registryAuthorityReconciliations.mitfMacchiatoCodingHgvs;
    expect(te1).toMatchObject({
      variantIds: ['SLC24A5_TE1'],
      vaultValue: 'c.272A>T (p.F91Y)',
      status: 'asPublishedInconsistent',
    });
    expect(mac).toMatchObject({
      variantIds: ['MITF_Mac'],
      vaultValue: 'c.629A>G (p.N310S)',
      status: 'asPublishedInconsistent',
    });
    for (const id of ['SLC24A5_TE1', 'MITF_Mac']) {
      const m = preferredMapping(getVariant(id));
      // The inconsistent coding string is never presented as the current transcript description.
      expect([id, m.currentHgvs]).toEqual([id, null]);
      expect(getVariant(id).evidence.notes).toMatch(/inconsistent/i);
    }
  });
});

describe('§18.4 data-only registry extension invariant', () => {
  it('validates unchanged saved schemaVersion 2 genomes alongside a new registry entry without migration or rewrite', () => {
    expect(typeof registryVersion).toBe('number');

    const savedGenome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    savedGenome.chromosomes.ECA3 = {
      copies: [
        { copyId: 'A', phasedVariants: [phasedCall('MC1R_e'), phasedCall('KIT_W20')] },
        { copyId: 'B', phasedVariants: [phasedCall('MC1R_e')] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    const beforeJson = JSON.stringify(savedGenome);

    const extraEntry = buildVariant('TEST_Example1', 'TEST', 'ECA5', {
      start: 1000000,
      ref: 'A',
      alt: 'G',
      evidence: 'C',
      citation: 'Data-only registry extension verification fixture',
      hom: 'UNKNOWN',
      model: 'testDataOnlyExtension',
    });
    const extendedRegistry = createExtendedVariantRegistry([extraEntry]);
    expect(extendedRegistry.TEST_Example1).toBeDefined();
    expect(variantRegistry.TEST_Example1).toBeUndefined();

    // Unchanged saved genome validates identically against the extended registry.
    expect(validateAppearanceGenome(savedGenome, { registry: extendedRegistry })).toEqual({ valid: true, errors: [] });
    expect(JSON.stringify(savedGenome)).toBe(beforeJson);

    // A genome carrying the newly added data-only entry validates on the same schemaVersion 2.
    const newCallGenome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    newCallGenome.chromosomes.ECA5 = {
      copies: [
        {
          copyId: 'A',
          phasedVariants: [
            { variantId: 'TEST_Example1', assembly: 'EquCab3.0', callKind: 'SNV', phaseQuality: 'DIRECT' },
          ],
        },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    expect(validateAppearanceGenome(newCallGenome, { registry: extendedRegistry })).toEqual({
      valid: true,
      errors: [],
    });
    // And the default registry rejects it without mutating the canonical table.
    expect(validateAppearanceGenome(newCallGenome).valid).toBe(false);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
