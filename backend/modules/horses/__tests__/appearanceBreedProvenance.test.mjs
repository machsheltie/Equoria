/**
 * appearanceBreedProvenance.test.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): breed-provenance rules (q322–q327, q408)
 * and viable vs silent-reroll homozygote/compound rules (q394, q416, q422,
 * q428, q430). Pure data + pure functions, real code, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { getVariant, variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  allProvenanceRuleIds,
  breedProvenanceVersion,
  evaluateBreedProvenance,
  evaluateHomozygousViability,
  evaluateWhitePatternPairViability,
  getBreedProvenanceRule,
} from '../services/appearanceBreedProvenance.mjs';
import { drawFounderVariantCopies } from '../services/appearanceFounderCarrierRates.mjs';
import { fromLegacyColorGenotype } from '../services/legacyColorGenotypeConversion.mjs';

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedProfiles = Object.fromEntries(
  readdirSync(breedsDir).map(file => {
    const body = readFileSync(join(breedsDir, file), 'utf8');
    const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
    return [name, JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1])];
  }),
);

/** The variants one breed-file pair stands for, each as the unit provenance judges it by. */
function provenanceUnitsOfPair(locus, pair) {
  const { genome, unresolved } = fromLegacyColorGenotype({ [locus]: pair }, { sexChromosomes: 'XX' });
  expect([locus, pair, unresolved]).toEqual([locus, pair, []]);
  const calls = [...Object.values(genome.chromosomes).flatMap(c => c.unphasedCalls), ...genome.unplacedCalls];
  return calls.map(({ variantId }) => getVariant(variantId).generationHaplotypeId ?? variantId);
}

/** Every "breed: gene" a breed file can roll for a starting horse and provenance would take away. */
function genesTakenFromFounders(evaluate = evaluateBreedProvenance) {
  const taken = new Set();
  let checked = 0;
  for (const [breed, profile] of Object.entries(seedProfiles)) {
    for (const [locus, weights] of Object.entries(profile.alleleWeights)) {
      for (const [pair, weight] of Object.entries(weights)) {
        for (const unitId of weight > 0 ? provenanceUnitsOfPair(locus, pair) : []) {
          checked++;
          if (!evaluate(unitId, breed).eligible) {
            taken.add(`${breed}: ${unitId}`);
          }
        }
      }
    }
  }
  return { taken: [...taken].sort(), checked };
}

describe('complete W1–W39 registry (q327)', () => {
  const expectedWNumbers = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33,
    34, 35, 37, 38, 39,
  ];

  it('registers every legitimate W designation from W1 through W39 plus W17 cis haplotype', () => {
    for (const num of expectedWNumbers) {
      const id = `KIT_W${num}`;
      expect(getVariant(id)).not.toBeNull();
      expect(getBreedProvenanceRule(id)).not.toBeNull();
    }
    expect(getVariant('KIT_W17_E667D')).not.toBeNull();
    expect(getVariant('KIT_W17_L674P')).not.toBeNull();
    expect(getBreedProvenanceRule('KIT_W17')).not.toBeNull();
  });

  it('strictly omits skipped designations W29 and W36', () => {
    expect(getVariant('KIT_W29')).toBeNull();
    expect(getVariant('KIT_W36')).toBeNull();
    expect(getBreedProvenanceRule('KIT_W29')).toBeNull();
    expect(getBreedProvenanceRule('KIT_W36')).toBeNull();
    expect(evaluateBreedProvenance('KIT_W29', 'Thoroughbred')).toMatchObject({
      eligible: false,
      reason: 'unknownUnit',
    });
  });

  it('keeps zero health fields across all provenance rules (q410)', () => {
    expect(breedProvenanceVersion).toBe(1);
    for (const unitId of allProvenanceRuleIds) {
      const rule = getBreedProvenanceRule(unitId);
      expect(Object.keys(rule).filter(k => /health|lethal|deaf|melanoma/i.test(k))).toEqual([]);
    }
  });
});

describe('q322 Snowdrop provenance (SLC45A2_Sno)', () => {
  // 'Gypsy horse' is the seed's own name for the same breed (Equoria-hu3w2, Q-DESK-1089 B).
  it('allows Gypsy Vanner, Gypsy Cob and the seed breed Gypsy horse only as rare founders', () => {
    for (const breed of ['Gypsy Vanner', 'Gypsy Cob', 'gypsy vanner', 'Gypsy horse']) {
      expect(evaluateBreedProvenance('SLC45A2_Sno', breed)).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
        rareFounder: true,
        rulingRef: 'q322',
      });
    }
  });

  it('rejects all other breeds and marks Sno/Sun compound unestablished', () => {
    for (const breed of ['Thoroughbred', 'Arabian', 'American Quarter Horse', 'Shire horse', 'Falabella']) {
      expect(evaluateBreedProvenance('SLC45A2_Sno', breed)).toMatchObject({
        eligible: false,
        reason: 'outsideDocumentedProvenance',
      });
    }
    expect(getBreedProvenanceRule('SLC45A2_Sno').snoSunCompoundEstablished).toBe(false);
  });
});

describe('q323 Sunshine provenance (SLC45A2_Sun)', () => {
  it('rejects every breed under standard generation (research flag only)', () => {
    for (const breed of ['Gypsy Vanner', 'Thoroughbred', 'American Quarter Horse', 'Arabian']) {
      expect(evaluateBreedProvenance('SLC45A2_Sun', breed)).toMatchObject({
        eligible: false,
        evidenceBasis: 'none',
        reason: 'researchOnly',
        rulingRef: 'q323',
      });
    }
    expect(getBreedProvenanceRule('SLC45A2_Sun').compoundBiologyEstablished).toBe(false);
  });

  it('allows Sunshine only when includeResearchOnly is explicitly true', () => {
    expect(evaluateBreedProvenance('SLC45A2_Sun', 'Thoroughbred', { includeResearchOnly: true })).toMatchObject({
      eligible: true,
      evidenceBasis: 'researchOnly',
      reason: 'researchFlagEnabled',
    });
  });
});

describe('q324 Mushroom provenance (MFSD12_Mu)', () => {
  it('allows documented Shetland and Miniature-derived breeds', () => {
    for (const breed of ['Shetland Pony', 'American Miniature Horse', 'Miniature Horse']) {
      expect(evaluateBreedProvenance('MFSD12_Mu', breed)).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
        rareFounder: true,
        rulingRef: 'q324',
      });
    }
  });

  it('allows Falabella strictly as a labeled xGameplayOnly rare founder', () => {
    expect(evaluateBreedProvenance('MFSD12_Mu', 'Falabella')).toMatchObject({
      eligible: true,
      evidenceBasis: 'xGameplayOnly',
      rareFounder: true,
      reason: 'gameplayOnlyRareFounder',
      rulingRef: 'q324',
    });
  });

  it('explicitly excludes Caspian horse and Pony Of The Americas', () => {
    for (const breed of ['Caspian horse', 'Pony Of The Americas']) {
      expect(evaluateBreedProvenance('MFSD12_Mu', breed)).toMatchObject({
        eligible: false,
        reason: 'explicitlyExcludedByRuling',
        rulingRef: 'q324',
      });
    }
  });

  it('rejects unrelated breeds outside documented provenance', () => {
    expect(evaluateBreedProvenance('MFSD12_Mu', 'Thoroughbred')).toMatchObject({
      eligible: false,
      reason: 'outsideDocumentedProvenance',
    });
  });
});

describe('q327 W1–W39 & cis haplotype provenance', () => {
  it.each([
    ['KIT_W1', 'Freiberger', 'Thoroughbred'],
    ['KIT_W4', 'Camarillo White Horse', 'Thoroughbred'],
    ['KIT_W4', 'Camarillo White', 'Arabian'],
    ['KIT_W5', 'Thoroughbred', 'Arabian'],
    ['KIT_W8', 'Icelandic horse', 'Thoroughbred'],
    ['KIT_W13', 'American Quarter Horse', 'Arabian'],
    ['KIT_W19', 'Arabian', 'Thoroughbred'],
    ['KIT_W24', 'Italian Trotter', 'Standardbred'],
    ['KIT_W30', 'Barb horse', 'Arabian'],
    ['KIT_W31', 'American Quarter Horse', 'Thoroughbred'],
    ['KIT_W32', 'American Paint Horse', 'Arabian'],
    ['KIT_W32_W35', 'American Quarter Horse', 'Thoroughbred'],
    ['KIT_W33', 'Standardbred', 'Thoroughbred'],
    ['KIT_W35_W37', 'Zangersheide', 'Thoroughbred'],
    ['KIT_W35_W37', 'Anglo-Arabian', 'Arabian'],
    ['KIT_W17', 'Japanese Draft', 'Thoroughbred'],
    ['KIT_W20_W22', 'Thoroughbred', 'Arabian'],
  ])('%s is documented in %s and rejected in %s', (unitId, allowedBreed, disallowedBreed) => {
    expect(evaluateBreedProvenance(unitId, allowedBreed)).toMatchObject({
      eligible: true,
      evidenceBasis: 'documented',
    });
    expect(evaluateBreedProvenance(unitId, disallowedBreed)).toMatchObject({
      eligible: false,
      reason: 'outsideDocumentedProvenance',
    });
  });

  it('allows KIT_W20 broadly across breeds', () => {
    for (const breed of ['Thoroughbred', 'Arabian', 'American Quarter Horse', 'Exmoor pony']) {
      expect(evaluateBreedProvenance('KIT_W20', breed)).toMatchObject({
        eligible: true,
        evidenceBasis: 'broad',
      });
    }
  });

  it('never generates W17 components or W37 standalone outside their haplotypes', () => {
    expect(evaluateBreedProvenance('KIT_W17_E667D', 'Japanese Draft')).toMatchObject({
      eligible: false,
      reason: 'requiresHaplotypeGeneration',
      requiredHaplotypeId: 'KIT_W17',
    });
    expect(evaluateBreedProvenance('KIT_W37', 'Zangersheide')).toMatchObject({
      eligible: false,
      reason: 'requiresHaplotypeGeneration',
      requiredHaplotypeId: 'KIT_W35_W37',
    });
  });

  it('keeps KIT_W4 restricted to Camarillo White Horse and Camarillo White', () => {
    for (const breed of ['Camarillo White Horse', 'Camarillo White']) {
      expect(evaluateBreedProvenance('KIT_W4', breed)).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
        rareFounder: true,
        rulingRef: 'q327',
      });
    }
    for (const unrelated of [
      'Thoroughbred',
      'Arabian',
      'American Quarter Horse',
      'Newfoundland pony',
      'Sandalwood Pony',
    ]) {
      expect(evaluateBreedProvenance('KIT_W4', unrelated)).toMatchObject({
        eligible: false,
        reason: 'outsideDocumentedProvenance',
        rulingRef: 'q327',
      });
    }
  });
});

describe('q408 SW2 provenance', () => {
  it.each(['American Quarter Horse', 'American Paint Horse', 'Lipizzan', 'Noriker horse'])(
    'recognizes documented SW2 in %s without a separate carrier draw',
    breed => {
      expect(evaluateBreedProvenance('PAX3_SW2', breed)).toMatchObject({
        eligible: true,
        evidenceBasis: 'documented',
        rareFounder: false,
        rulingRef: 'q408',
      });
      const draw = drawFounderVariantCopies('PAX3_SW2', breed, () => {
        throw new Error('SW2 has no approved founder carrier rate');
      });
      expect(draw).toMatchObject({ copies: 0, reason: 'noApprovedFounderRate' });
    },
  );

  it.each(['Lipizzan', 'Noriker horse'])('keeps other splash restrictions in %s', breed => {
    for (const variant of ['MITF_SW3', 'PAX3_SW4']) {
      expect(evaluateBreedProvenance(variant, breed)).toMatchObject({
        eligible: false,
        reason: 'outsideDocumentedProvenance',
      });
    }
  });
});

describe('every gene a breed file rolls is allowed for that breed (Equoria-8xxnf.39)', () => {
  it('takes no gene away from any breed file', () => {
    const { taken, checked } = genesTakenFromFounders();
    expect(taken).toEqual([]);
    expect(Object.keys(seedProfiles).length).toBeGreaterThanOrEqual(459);
    expect(checked).toBeGreaterThan(3000);
  });

  it('names the breed and the gene when one allowed row is missing', () => {
    const withoutOneRow = (unitId, breed) =>
      unitId === 'KIT_W22' && breed === 'American Paint Horse'
        ? { eligible: false }
        : evaluateBreedProvenance(unitId, breed);
    expect(genesTakenFromFounders(withoutOneRow).taken).toContain('American Paint Horse: KIT_W22');
  });

  it('labels a breed allowed a gene by its society, registry or parent breeds as gameplay only, a studied one as documented', () => {
    const documented = [
      ...['KIT_W10', 'KIT_W22'].map(id => [id, 'American Paint Horse']),
      ...['KIT_W22', 'MITF_SW6'].map(id => [id, 'American Quarter Horse']),
      // Equoria-0nmvf (Q-DESK-681 A, 2026-12-28; authorises this line). Old contract: not on this list.
      ['KIT_W22', 'Oldenburger'],
    ];
    const gameplayOnly = [
      ...['KIT_W3', 'KIT_W10', 'KIT_W22', 'PAX3_SW2', 'MITF_SW3', 'MITF_SW6'].map(id => [id, 'Quarab']),
      // Equoria-fyw3w with Equoria-6d9vi (Q-DESK-813; authorises this line). Old contract: no W3 for the Welara.
      ['KIT_W3', 'Welara'],
      ['KIT_W22', 'American Warmblood'],
      ['PAX3_SW2', 'American Warmblood'],
      ['PAX3_SW2', 'American Indian Horse'],
    ];
    const basisOf = ([unitId, breed]) => [unitId, breed, evaluateBreedProvenance(unitId, breed).evidenceBasis];
    expect(documented.map(basisOf)).toEqual(documented.map(row => [...row, 'documented']));
    expect(gameplayOnly.map(basisOf)).toEqual(gameplayOnly.map(row => [...row, 'xGameplayOnly']));
  });

  it('never lists an approved crossbreed among the studied breeds (Q-DESK-813, Q-DESK-946)', () => {
    const listed = allProvenanceRuleIds.flatMap(id =>
      getBreedProvenanceRule(id)
        .documentedBreeds.filter(breed => ['Quarab', 'Welara'].includes(breed))
        .map(breed => `${id}: ${breed}`),
    );
    expect(listed).toEqual([]);
  });
});

describe('q394 / q416 / q422 / q428 / q430 viable vs silent re-roll rules', () => {
  it.each([
    'KIT_W15',
    'KIT_W19',
    'KIT_W20',
    'KIT_W32',
    'KIT_W34',
    'KIT_W35',
    'KIT_TO',
    'KIT_SB1',
    'MITF_SW1',
    'PAX3_SW2',
    'HPS5_EDXW1',
    'HPS5_EDXW3',
    'TRPM1_LP',
    'SLC45A2_Sno',
    'MFSD12_Mu',
  ])('keeps confirmed viable homozygote %s eligible without re-roll', variantId => {
    expect(evaluateHomozygousViability(variantId)).toMatchObject({
      rerollRequired: false,
      outcome: 'viable',
    });
  });

  it.each([
    'EDNRB_O',
    'KIT_W3',
    'KIT_W5',
    'KIT_W10',
    'KIT_W13',
    'KIT_W22',
    'KIT_W37',
    'MITF_SW3',
    'PAX3_SW4',
    'MITF_SW5',
    'HPS5_EDXW2',
  ])('marks lethal or unproven homozygote %s for silent re-roll (zero foal death)', variantId => {
    expect(evaluateHomozygousViability(variantId)).toMatchObject({
      rerollRequired: true,
      outcome: 'silentReroll',
    });
  });

  it('allows confirmed viable compound pairs (SW1/SW2, SW1/SW6, SW1/SW7, W4/W20, W17 cis, W20/W22, W32/W35, W35/W37)', () => {
    for (const [a, b] of [
      ['MITF_SW1', 'PAX3_SW2'],
      ['MITF_SW1', 'MITF_SW6'],
      ['MITF_SW1', 'MITF_SW7'],
      ['KIT_W4', 'KIT_W20'],
      ['KIT_W17_E667D', 'KIT_W17_L674P'],
      ['KIT_W20', 'KIT_W22'],
      ['KIT_W32', 'KIT_W35'],
      ['KIT_W35', 'KIT_W37'],
    ]) {
      expect(evaluateWhitePatternPairViability(a, b)).toMatchObject({
        viable: true,
        rerollRequired: false,
      });
    }
  });

  it('classifies identical unknown, null, undefined, and prototype keys as unknownVariant (never throws)', () => {
    for (const bad of ['KIT_W29', null, undefined, '__proto__', 'constructor']) {
      expect(evaluateWhitePatternPairViability(bad, bad)).toEqual({
        viable: false,
        rerollRequired: true,
        reason: 'unknownVariant',
      });
    }
    expect(evaluateBreedProvenance('KIT_W1', 'Freiberger', null)).toMatchObject({
      eligible: true,
      evidenceBasis: 'documented',
    });
    expect(evaluateBreedProvenance('__proto__', 'Freiberger')).toMatchObject({
      eligible: false,
      reason: 'unknownUnit',
    });
  });

  it('has no duplicate breeds in W35 documented provenance and uses camelCase reroll reasons', () => {
    const w35Breeds = getBreedProvenanceRule('KIT_W35').documentedBreeds;
    expect(w35Breeds.length).toBe(new Set(w35Breeds).size);
    expect(evaluateWhitePatternPairViability('KIT_W5', 'KIT_W5')).toEqual({
      viable: false,
      rerollRequired: true,
      reason: 'homozygousUnobserved',
    });
    expect(evaluateWhitePatternPairViability('EDNRB_O', 'EDNRB_O')).toEqual({
      viable: false,
      rerollRequired: true,
      reason: 'homozygousLethalConfirmed',
    });
  });

  it('re-rolls unproven same-gene white compounds and keeps independent loci viable', () => {
    expect(evaluateWhitePatternPairViability('KIT_W5', 'KIT_W10')).toMatchObject({
      viable: false,
      rerollRequired: true,
    });
    expect(evaluateWhitePatternPairViability('KIT_TO', 'EDNRB_O')).toMatchObject({
      viable: true,
      rerollRequired: false,
      reason: 'independentLoci',
    });
  });

  it('keeps every variant in variantRegistry valid under evaluateHomozygousViability', () => {
    for (const variantId of Object.keys(variantRegistry)) {
      const res = evaluateHomozygousViability(variantId);
      expect(['viable', 'silentReroll']).toContain(res.outcome);
    }
  });
});
