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
import { validateAppearanceGenome } from '../services/appearanceGenome.mjs';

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

// Equoria-8xxnf.25 (8xxnf.10 blind review 2, Minors 3-5): every gate check fails
// closed. No judgment date, no known build and a catalog that contradicts the
// variant registry each refuse instead of skipping the check.
describe('the assay gate refuses instead of skipping a check it cannot make', () => {
  const sw1Assay = Object.values(assayRegistry).find(entry => entry.targetId === 'MITF_SW1');
  const sw1Call = { variantId: 'MITF_SW1', assembly: 'EquCab3.0', callKind: 'INDEL', assayId: sw1Assay.assayId };
  const genomeWith = call => ({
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
  });

  it('refuses a new disclosure judged with no asOfDate instead of judging it as of the audit cutoff', () => {
    expect(sw1Assay.reportedAssembly).toBeNull();
    for (const options of [undefined, {}, { asOfDate: undefined }, { asOfDate: null }]) {
      expect(evaluateAssayForDisclosure(sw1Assay.assayId, options)).toMatchObject({
        eligible: false,
        reason: 'asOfDateRequired',
        disclosureClass: 'none',
        claimsCausalMutation: false,
      });
    }
    const linkage = validateAssayCallLinkage(sw1Call);
    expect(linkage.valid).toBe(false);
    expect(linkage.errors.map(e => e.code)).toContain('asOfDateRequired');

    const genomeCheck = validateGenomeAssays(genomeWith(sw1Call));
    expect(genomeCheck.valid).toBe(false);
    expect(genomeCheck.errors.map(e => e.code)).toContain('asOfDateRequired');

    // The same call is accepted once a date is given, and an archived result needs no date.
    expect(validateAssayCallLinkage(sw1Call, { asOfDate: '2026-12-07' })).toEqual({ valid: true, errors: [] });
    expect(validateAssayCallLinkage(sw1Call, { allowHistorical: true })).toEqual({ valid: true, errors: [] });
  });

  it('checks the build against the target registry mappings when the assay records no assembly', () => {
    // SW1 is mapped on EquCab3.0 only; the VGL entry records no assembly.
    for (const assembly of ['EquCab2.0', 'UNMAPPED', undefined, null, '']) {
      const call = { ...sw1Call, assembly };
      for (const options of [{ asOfDate: '2026-12-07' }, { allowHistorical: true }]) {
        const linkage = validateAssayCallLinkage(call, options);
        expect([assembly, linkage.valid]).toEqual([assembly, false]);
        expect(linkage.errors.map(e => e.code)).toContain('assayAssemblyMismatch');
      }
    }
    const genomeCheck = validateGenomeAssays(genomeWith({ ...sw1Call, assembly: 'EquCab2.0' }), {
      asOfDate: '2026-12-07',
    });
    expect(genomeCheck.valid).toBe(false);
    expect(genomeCheck.errors.map(e => e.code)).toContain('assayAssemblyMismatch');

    // A target mapped on both builds accepts either when the assay names none.
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixturePatn1NoBuildV1',
        targetId: 'RFWD3_PATN1',
        targetKind: 'linkedMarker',
        availability: 'available',
      }),
    ]);
    for (const assembly of ['EquCab3.0', 'EquCab2.0']) {
      expect(
        validateAssayCallLinkage(
          { variantId: 'RFWD3_PATN1', assembly, callKind: 'SNV', assayId: 'fixturePatn1NoBuildV1' },
          { asOfDate: '2026-12-07', registry },
        ),
      ).toEqual({ valid: true, errors: [] });
    }
  });

  it('refuses with assayAssemblyUnknown when neither the assay nor the target names a real build', () => {
    // nd1 is recorded UNMAPPED, and its catalog entry records no assembly.
    const nd1Assay = Object.values(assayRegistry).find(entry => entry.targetId === 'TBX3_nd1');
    expect(nd1Assay.reportedAssembly).toBeNull();
    for (const assembly of ['EquCab3.0', 'EquCab2.0', 'UNMAPPED']) {
      const linkage = validateAssayCallLinkage(
        { variantId: 'TBX3_nd1', assembly, callKind: 'INSERTION', assayId: nd1Assay.assayId },
        { allowHistorical: true },
      );
      expect([assembly, linkage.valid]).toEqual([assembly, false]);
      expect(linkage.errors.map(e => e.code)).toContain('assayAssemblyUnknown');
    }
  });

  it('refuses an assay whose catalog marker status contradicts the variant registry', () => {
    const registry = assayModule.createAssayRegistry([
      fixtureEntry({
        assayId: 'fixturePatn1AsDirectV1',
        targetId: 'RFWD3_PATN1',
        targetKind: 'directVariant',
        availability: 'available',
      }),
      fixtureEntry({
        assayId: 'fixtureSw1AsMarkerV1',
        targetId: 'MITF_SW1',
        targetKind: 'linkedMarker',
        availability: 'available',
      }),
    ]);
    for (const assayId of ['fixturePatn1AsDirectV1', 'fixtureSw1AsMarkerV1']) {
      expect(evaluateAssayForDisclosure(assayId, { asOfDate: '2026-12-07', registry })).toMatchObject({
        eligible: false,
        reason: 'assayTargetKindMismatch',
        disclosureClass: 'none',
        resultLabelKind: null,
        claimsCausalMutation: false,
      });
    }
    // Archived calls are checked too: a wrong catalog entry never validates a marker as a direct call.
    const archived = validateAssayCallLinkage(
      { variantId: 'RFWD3_PATN1', assembly: 'EquCab3.0', callKind: 'SNV', assayId: 'fixturePatn1AsDirectV1' },
      { allowHistorical: true, registry },
    );
    expect(archived.valid).toBe(false);
    expect(archived.errors.map(e => e.code)).toContain('assayTargetKindMismatch');
    const current = validateAssayCallLinkage(
      { variantId: 'RFWD3_PATN1', assembly: 'EquCab3.0', callKind: 'SNV', assayId: 'fixturePatn1AsDirectV1' },
      { asOfDate: '2026-12-07', registry },
    );
    expect(current.errors.filter(e => e.code === 'assayTargetKindMismatch')).toHaveLength(1);
  });
});

// Equoria-8xxnf.10 Codex round (REVISE at d222b62bb): stored genomes are JSON
// that may be malformed. Whole-genome assay validation reports a wrong-typed
// list as validation errors, exactly as the genome validator does, and never
// throws while walking it.
describe('whole-genome assay validation reports malformed stored lists instead of throwing', () => {
  const sw1Assay = Object.values(assayRegistry).find(entry => entry.targetId === 'MITF_SW1');
  const sw1Call = { variantId: 'MITF_SW1', assembly: 'EquCab3.0', callKind: 'INDEL', assayId: sw1Assay.assayId };
  const validShell = () => ({
    schemaVersion: 2,
    sexChromosomes: 'XX',
    chromosomes: {
      ECA16: {
        copies: [
          { copyId: 'A', phasedVariants: [{ ...sw1Call, phaseQuality: 'DIRECT' }] },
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
  });
  const options = { asOfDate: '2026-12-07' };

  const cases = [
    ['unplacedCalls is an object', g => (g.unplacedCalls = { 0: sw1Call }), 'unplacedCalls'],
    ['unplacedCalls is a string', g => (g.unplacedCalls = 'lost'), 'unplacedCalls'],
    ['unplacedCalls is a number', g => (g.unplacedCalls = 7), 'unplacedCalls'],
    ['known chromosome copies is an object', g => (g.chromosomes.ECA16.copies = { A: {} }), 'chromosomes.ECA16.copies'],
    ['known chromosome copies is a string', g => (g.chromosomes.ECA16.copies = 'AB'), 'chromosomes.ECA16.copies'],
    [
      'a copy phasedVariants is an object',
      g => (g.chromosomes.ECA16.copies[1].phasedVariants = { 0: sw1Call }),
      'chromosomes.ECA16.copies[1].phasedVariants',
    ],
    [
      'a copy phasedVariants is a string',
      g => (g.chromosomes.ECA16.copies[1].phasedVariants = 'x'),
      'chromosomes.ECA16.copies[1].phasedVariants',
    ],
    [
      'unphasedCalls is an object',
      g => (g.chromosomes.ECA16.unphasedCalls = { 0: sw1Call }),
      'chromosomes.ECA16.unphasedCalls',
    ],
    ['unphasedCalls is a string', g => (g.chromosomes.ECA16.unphasedCalls = 'x'), 'chromosomes.ECA16.unphasedCalls'],
    ['chromosomes is an array', g => (g.chromosomes = [{ copies: {}, unphasedCalls: 'x' }]), 'chromosomes'],
  ];

  it.each(cases)('returns validation errors when %s', (_label, corrupt, path) => {
    const genome = validShell();
    corrupt(genome);
    let result;
    expect(() => {
      result = validateGenomeAssays(genome, options);
    }).not.toThrow();
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining(validateAppearanceGenome(genome).errors));
    expect(result.errors).toContainEqual(expect.objectContaining({ code: 'invalidField', path }));
  });

  it('returns validation errors when an unknown chromosome stores copies as an object', () => {
    const genome = validShell();
    genome.chromosomes.ECA99 = { copies: { A: {} }, unphasedCalls: 'x' };
    let result;
    expect(() => {
      result = validateGenomeAssays(genome, options);
    }).not.toThrow();
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual({ code: 'unknownChromosome', chromosome: 'ECA99' });
  });

  it('still checks the assay linkage of well-formed calls beside a malformed list', () => {
    const genome = validShell();
    genome.chromosomes.ECA16.copies[0].phasedVariants[0].assembly = 'EquCab2.0';
    genome.unplacedCalls = { 0: sw1Call };
    genome.chromosomes.ECA16.unphasedCalls = 'x';
    let result;
    expect(() => {
      result = validateGenomeAssays(genome, options);
    }).not.toThrow();
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ code: 'invalidField', path: 'unplacedCalls' }));
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: 'invalidField', path: 'chromosomes.ECA16.unphasedCalls' }),
    );
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: 'assayAssemblyMismatch',
        path: 'chromosomes.ECA16.copies[0].phasedVariants[0]',
      }),
    );
  });

  it('leaves a well-formed genome valid', () => {
    expect(validateGenomeAssays(validShell(), options)).toEqual({ valid: true, errors: [] });
  });
});

// Equoria-8xxnf.10 Codex round (REVISE at 3ade76079): a stored call is JSON
// that may hold any value in any field. Assay linkage diagnostics describe a
// stored value without coercing it, so a value that cannot become a string
// (toString null, a throwing toString or Symbol.toPrimitive, a Symbol, a
// null-prototype object, an array holding one) comes back as a validation
// error, never a TypeError.
describe('assay linkage reports malformed stored call fields instead of throwing', () => {
  const sw1Assay = Object.values(assayRegistry).find(entry => entry.targetId === 'MITF_SW1');
  const sw1Call = { variantId: 'MITF_SW1', assembly: 'EquCab3.0', callKind: 'INDEL', assayId: sw1Assay.assayId };
  const options = { asOfDate: '2026-12-07' };
  const throwingToString = {
    toString() {
      throw new Error('toStringCalled');
    },
  };
  const throwingToPrimitive = {
    [Symbol.toPrimitive]() {
      throw new Error('toPrimitiveCalled');
    },
  };
  const cyclic = {};
  cyclic.self = cyclic;
  const malformedValues = [
    ['an object with toString null', () => ({ toString: null })],
    ['a JSON-parsed object with toString null', () => JSON.parse('{"toString":null,"valueOf":null}')],
    ['an object whose toString throws', () => throwingToString],
    ['an object whose Symbol.toPrimitive throws', () => throwingToPrimitive],
    ['a Symbol', () => Symbol('storedSymbol')],
    ['a BigInt', () => 10n],
    ['a nested array holding a toString-null object', () => [[{ toString: null }], [1, [2]]]],
    ['a nested array holding a BigInt', () => [[10n]]],
    ['a null-prototype object', () => Object.create(null)],
    ['a cyclic object', () => cyclic],
  ];
  const expectedCodeByField = {
    variantId: 'assayTargetMismatch',
    assembly: 'assayAssemblyMismatch',
    callKind: 'assayCallKindMismatch',
    assayId: 'missingAssayId',
  };
  const cases = Object.entries(expectedCodeByField).flatMap(([field, code]) =>
    malformedValues.map(([label, make]) => [field, label, make, code]),
  );

  it.each(cases)('validateAssayCallLinkage returns errors when %s is %s', (field, _label, make, code) => {
    for (const linkageOptions of [options, { allowHistorical: true }]) {
      const call = { ...sw1Call, [field]: make() };
      let result;
      expect(() => {
        result = validateAssayCallLinkage(call, linkageOptions);
      }).not.toThrow();
      expect(result.valid).toBe(false);
      expect(result.errors.map(error => error.code)).toContain(code);
      for (const error of result.errors) {
        expect(typeof error.detail).toBe('string');
      }
    }
  });

  const placements = [
    [
      'a phased call',
      (genome, call) => (genome.chromosomes.ECA16.copies[0].phasedVariants[0] = { ...call, phaseQuality: 'DIRECT' }),
    ],
    [
      'an unphased call',
      (genome, call) => {
        genome.chromosomes.ECA16.copies[0].phasedVariants = [];
        genome.chromosomes.ECA16.phaseResolution = 'UNRESOLVED';
        genome.chromosomes.ECA16.unphasedCalls = [{ ...call, dosage: 1 }];
      },
    ],
    ['an unplaced call', (genome, call) => (genome.unplacedCalls = [{ ...call, dosage: 1 }])],
  ];
  const validShell = () => ({
    schemaVersion: 2,
    sexChromosomes: 'XX',
    chromosomes: {
      ECA16: {
        copies: [
          { copyId: 'A', phasedVariants: [{ ...sw1Call, phaseQuality: 'DIRECT' }] },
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
  });
  const genomeCases = placements.flatMap(([where, place]) =>
    cases.map(([field, label, make]) => [where, field, label, place, make]),
  );

  it.each(genomeCases)(
    'validateGenomeAssays returns errors when %s stores %s as %s',
    (_where, field, _label, place, make) => {
      const genome = validShell();
      place(genome, { ...sw1Call, [field]: make() });
      let result;
      expect(() => {
        result = validateGenomeAssays(genome, options);
      }).not.toThrow();
      expect(result.valid).toBe(false);
    },
  );

  it('leaves well-formed phased and unphased calls valid and adds no linkage error to a well-formed unplaced call', () => {
    for (const [where, place] of placements.slice(0, 2)) {
      const genome = validShell();
      place(genome, sw1Call);
      expect([where, validateGenomeAssays(genome, options)]).toEqual([where, { valid: true, errors: [] }]);
    }
    // SW1 has a chromosome, so the genome validator alone refuses it as unplaced.
    const genome = validShell();
    placements[2][1](genome, sw1Call);
    expect(validateGenomeAssays(genome, options).errors).toEqual([
      { code: 'placedVariantUnplaced', variantId: 'MITF_SW1' },
    ]);
  });
});
