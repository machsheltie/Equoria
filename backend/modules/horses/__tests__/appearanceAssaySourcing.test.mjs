/**
 * appearanceAssaySourcing.test.mjs
 *
 * Equoria-8xxnf.10 fix round 1 (blind review 1, Important 1, 2 and 4): the
 * dated assay registry (master spec §18.2) may only claim what a Vault source
 * documents, and its disclosure gate fails closed.
 *
 *   - The only provider availability the Vault documents is the UC Davis VGL
 *     splashed-white page for SW1-SW8, observed at the 2026-10-30 audit cutoff
 *     (precision audit, MITF/PAX3 section; master spec §4.5). Every other entry
 *     is unknown or research-only, with no verification date.
 *   - A candidate-tier target never appears as an established commercial
 *     result, and only a tier-A target may be reported as a causal mutation.
 *   - A population-scoped assay with no population given is refused.
 *
 * Fixture registries built with createAssayRegistry exercise gate branches
 * the real catalog has no entry for; they are test data, never seed data.
 * Real code, pure data + pure functions, zero mocks.
 */

import { describe, it, expect } from '@jest/globals';
import * as assayModule from '../services/appearanceAssayRegistry.mjs';
import { getVariant } from '../services/appearanceVariantRegistry.mjs';

const { assayRegistry, evaluateAssayForDisclosure, validateAssayCallLinkage, validateGenomeAssays } = assayModule;

const vaultSplashSource = 'https://vgl.ucdavis.edu/test/splashed-white';
const vaultAuditCutoff = '2026-10-30';
const vaultDocumentedTargets = [
  'MITF_SW1',
  'PAX3_SW2',
  'MITF_SW3',
  'PAX3_SW4',
  'MITF_SW5',
  'MITF_SW6',
  'MITF_SW7',
  'MITF_SW8',
];
const providerClaimStates = new Set(['available', 'limited', 'discontinued']);

function fixtureEntry(fields) {
  return assayModule.buildAssayEntry(fields.assayId, {
    provider: 'fixtureLab',
    assayName: `Fixture ${fields.assayId}`,
    firstVerified: '2026-01-01',
    lastVerified: '2026-01-01',
    effectiveFrom: '2026-01-01',
    source: 'test fixture, not seed data',
    ...fields,
  });
}

describe('no assay record claims availability without a documented Vault source', () => {
  const entries = Object.values(assayRegistry);

  it('only the VGL SW1-SW8 entries claim a provider, each dated at the audit cutoff', () => {
    const claiming = entries.filter(entry => providerClaimStates.has(entry.availability));
    expect(claiming.map(entry => entry.targetId).sort()).toEqual([...vaultDocumentedTargets].sort());
    for (const entry of claiming) {
      expect(entry).toMatchObject({
        provider: 'UC Davis VGL',
        availability: 'available',
        sourceUrlOrDocumentId: vaultSplashSource,
        firstVerified: vaultAuditCutoff,
        lastVerified: vaultAuditCutoff,
        effectiveFrom: vaultAuditCutoff,
        effectiveUntil: null,
      });
    }
  });

  it('every other entry is unknown or research-only, names no provider and carries no verification date', () => {
    const others = entries.filter(entry => !providerClaimStates.has(entry.availability));
    expect(others.length).toBeGreaterThan(0);
    for (const entry of others) {
      expect([entry.assayId, ['unknown', 'researchOnly'].includes(entry.availability)]).toEqual([entry.assayId, true]);
      expect([entry.assayId, entry.provider]).toEqual([entry.assayId, 'noDocumentedProvider']);
      expect([entry.assayId, entry.firstVerified, entry.lastVerified]).toEqual([entry.assayId, null, null]);
      expect([entry.assayId, entry.effectiveFrom, entry.effectiveUntil]).toEqual([entry.assayId, null, null]);
      expect([entry.assayId, entry.supportedPopulations]).toEqual([entry.assayId, []]);
      expect([entry.assayId, entry.claimsCausalMutation]).toEqual([entry.assayId, false]);
    }
  });

  it('keeps no invented provider, no invented discontinued history and no pre-2026 date anywhere', () => {
    const providers = new Set(entries.map(entry => entry.provider));
    expect([...providers].sort()).toEqual(['UC Davis VGL', 'noDocumentedProvider']);
    expect(entries.filter(entry => entry.availability === 'discontinued')).toEqual([]);
    for (const entry of entries) {
      for (const date of [entry.firstVerified, entry.lastVerified, entry.effectiveFrom, entry.effectiveUntil]) {
        expect(date === null || date === vaultAuditCutoff).toBe(true);
      }
    }
    // An id that names a lab belongs only to an entry that lab is documented for.
    const labNamed = entries.filter(entry => /^vgl/.test(entry.assayId));
    expect(labNamed.every(entry => entry.provider === 'UC Davis VGL')).toBe(true);
  });

  it('only the SW1-SW8 entries pass the disclosure gate today', () => {
    const eligible = entries
      .filter(entry => evaluateAssayForDisclosure(entry.assayId, { asOfDate: '2026-12-07' }).eligible)
      .map(entry => entry.targetId)
      .sort();
    expect(eligible).toEqual([...vaultDocumentedTargets].sort());
  });
});

describe('only tier-A targets are reported as causal mutations', () => {
  it('reports SW1-SW3 (tier A) as causal and SW4-SW8 (tier A/B, recorded as B) as direct calls without a causal claim', () => {
    for (const entry of Object.values(assayRegistry).filter(e => e.availability === 'available')) {
      const result = evaluateAssayForDisclosure(entry.assayId, { asOfDate: '2026-12-07' });
      const tierA = getVariant(entry.targetId).evidence.tier === 'aValidatedCausal';
      expect([entry.targetId, result.resultLabelKind, result.claimsCausalMutation]).toEqual([
        entry.targetId,
        'directMolecularCall',
        tierA,
      ]);
    }
  });

  it('refuses a candidate-tier direct-variant assay even when a lab lists it', () => {
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixtureKitW37V1',
        targetId: 'KIT_W37',
        targetKind: 'directVariant',
        availability: 'available',
      }),
      fixtureEntry({
        assayId: 'fixtureKitW32V1',
        targetId: 'KIT_W32',
        targetKind: 'directVariant',
        availability: 'available',
      }),
    ]);
    for (const assayId of ['fixtureKitW37V1', 'fixtureKitW32V1']) {
      expect(evaluateAssayForDisclosure(assayId, { asOfDate: '2026-12-07', registry })).toMatchObject({
        eligible: false,
        reason: 'candidateTargetNotEstablished',
        claimsCausalMutation: false,
      });
    }
  });

  it('reports a listed B-tier direct variant (Tiger Eye 1) without claiming a causal mutation', () => {
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixtureTe1V1',
        targetId: 'SLC24A5_TE1',
        targetKind: 'directVariant',
        availability: 'available',
      }),
    ]);
    expect(evaluateAssayForDisclosure('fixtureTe1V1', { asOfDate: '2026-12-07', registry })).toMatchObject({
      eligible: true,
      resultLabelKind: 'directMolecularCall',
      claimsCausalMutation: false,
    });
  });

  it('reports a listed linked roan marker as an associated haplotype, never a causal mutation', () => {
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixtureRn1V1',
        targetId: 'KIT_RN1',
        targetKind: 'linkedMarker',
        availability: 'available',
      }),
    ]);
    expect(evaluateAssayForDisclosure('fixtureRn1V1', { asOfDate: '2026-12-07', registry })).toMatchObject({
      eligible: true,
      disclosureClass: 'linkedMarker',
      resultLabelKind: 'associatedMarkerHaplotype',
      claimsCausalMutation: false,
    });
  });

  it('refuses a provider claim that carries no verification date', () => {
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixtureUndatedV1',
        targetId: 'MITF_SW1',
        targetKind: 'directVariant',
        availability: 'available',
        firstVerified: null,
        lastVerified: null,
        effectiveFrom: null,
      }),
    ]);
    expect(evaluateAssayForDisclosure('fixtureUndatedV1', { asOfDate: '2026-12-07', registry })).toMatchObject({
      eligible: false,
      reason: 'providerClaimUndated',
    });
  });
});

describe('a population-scoped assay fails closed when no breed is given', () => {
  const registry = assayModule.createAssayRegistry([
    fixtureEntry({
      assayId: 'fixtureScopedSw1V1',
      targetId: 'MITF_SW1',
      targetKind: 'directVariant',
      availability: 'available',
      supportedPopulations: ['American Paint Horse'],
      reportedAssembly: 'EquCab3.0',
    }),
  ]);
  const call = { variantId: 'MITF_SW1', assembly: 'EquCab3.0', callKind: 'INDEL', assayId: 'fixtureScopedSw1V1' };

  it('refuses the disclosure when the population is missing, blank or not a string', () => {
    for (const population of [undefined, null, '', '   ', 42]) {
      expect(
        evaluateAssayForDisclosure('fixtureScopedSw1V1', { asOfDate: '2026-12-07', population, registry }),
      ).toMatchObject({ eligible: false, reason: 'populationRequired' });
    }
  });

  it('accepts the documented population and refuses any other', () => {
    expect(
      evaluateAssayForDisclosure('fixtureScopedSw1V1', {
        asOfDate: '2026-12-07',
        population: 'American Paint Horse',
        registry,
      }),
    ).toMatchObject({ eligible: true });
    expect(
      evaluateAssayForDisclosure('fixtureScopedSw1V1', {
        asOfDate: '2026-12-07',
        population: 'Thoroughbred',
        registry,
      }),
    ).toMatchObject({ eligible: false, reason: 'unsupportedPopulation' });
  });

  it('propagates the refusal through call linkage and whole-genome assay validation', () => {
    const linkage = validateAssayCallLinkage(call, { asOfDate: '2026-12-07', registry });
    expect(linkage.valid).toBe(false);
    expect(linkage.errors.map(e => e.code)).toContain('populationRequired');

    const genome = {
      schemaVersion: 2,
      sexChromosomes: 'XX',
      chromosomes: {
        ECA16: {
          copies: [
            { copyId: 'A', phasedVariants: [{ ...call, phaseQuality: 'DIRECT' }] },
            { copyId: 'B', phasedVariants: [] },
          ],
          unphasedCalls: [],
          phaseResolution: 'RESOLVED',
        },
      },
      unplacedCalls: [],
      legacyObservations: [],
      legacyRawValues: [],
      migrationProvenance: null,
    };
    const check = validateGenomeAssays(genome, { asOfDate: '2026-12-07', registry });
    expect(check.valid).toBe(false);
    expect(check.errors.map(e => e.code)).toContain('populationRequired');
    expect(
      validateGenomeAssays(genome, { asOfDate: '2026-12-07', population: 'American Paint Horse', registry }),
    ).toEqual({ valid: true, errors: [] });
  });
});
