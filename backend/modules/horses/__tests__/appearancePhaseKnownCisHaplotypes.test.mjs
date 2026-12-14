/**
 * appearancePhaseKnownCisHaplotypes.test.mjs
 *
 * Equoria-o01f3: a founder that carries both variants of a documented cis
 * haplotype (appearanceVariantRegistry.mjs knownCisHaplotypes) has them on one
 * chromosome copy. W17 was already forced together through requiresCisWith; the
 * other documented haplotypes (W20/W22, W32/W35, W35/W37) were only spared the
 * undocumented-cis penalty, so the sampler split them into trans about half the
 * time. Real sampler, real registry, real founder generator, seeded RNG, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { arrangementKey, samplePhaseArrangement } from '../services/appearancePhaseAssignment.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { isViableChromosome } from '../services/appearanceFoalViability.mjs';
import { knownCisHaplotypes } from '../services/appearanceVariantRegistry.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const seeds = Array.from({ length: 200 }, (_, i) => 500 + i);

const copiesOf = (arrangement, variantId) => arrangement.map(ids => ids.includes(variantId));

function onOneCopy(arrangement, ...variantIds) {
  return arrangement.some(ids => variantIds.every(id => ids.includes(id)));
}

const hetCalls = (...variantIds) => variantIds.map(variantId => ({ variantId, dosage: 1 }));

// The documented haplotypes other than W17, which requiresCisWith already joins.
const documentedPairs = Object.entries(knownCisHaplotypes)
  .filter(([, hap]) => hap.variantIds.length === 2)
  .map(([unitId, hap]) => ({ unitId, variantIds: hap.variantIds }));

describe('documented cis haplotypes stay on one chromosome copy in a new founder', () => {
  it('covers every documented haplotype in the registry', () => {
    expect(documentedPairs.map(p => p.unitId).sort()).toEqual(['KIT_W17', 'KIT_W20_W22', 'KIT_W32_W35', 'KIT_W35_W37']);
  });

  it.each(documentedPairs)('$unitId: both heterozygous variants share a copy for every seed', ({ variantIds }) => {
    const [a, b] = variantIds;
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls(a, b), seededRng(seed), { copyCount: 2 });
      expect(arrangement).not.toBeNull();
      expect(onOneCopy(arrangement, a, b)).toBe(true);
    }
  });

  it.each(documentedPairs)(
    '$unitId: still places the pair on either copy, and an unrelated variant elsewhere',
    ({ variantIds }) => {
      const [a, b] = variantIds;
      const sides = new Set();
      for (const seed of seeds) {
        const arrangement = samplePhaseArrangement(hetCalls(a, b, 'MC1R_e'), seededRng(seed), {
          copyCount: 2,
        });
        expect(onOneCopy(arrangement, a, b)).toBe(true);
        sides.add(copiesOf(arrangement, a).indexOf(true));
      }
      expect([...sides].sort()).toEqual([0, 1]);
    },
  );

  it('keeps a chain of documented haplotypes (W32/W35 and W35/W37) on one copy, with no penalty for the chain', () => {
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_W32', 'KIT_W35', 'KIT_W37', 'KIT_TO'), seededRng(seed), {
        copyCount: 2,
      });
      expect(onOneCopy(arrangement, 'KIT_W32', 'KIT_W35', 'KIT_W37')).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_TO')).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_TO', 'KIT_W35')).toBe(false);
    }
  });

  // Equoria-2p90a: a homozygous variant is on both copies, so it cannot make two
  // heterozygous variants share a haplotype. With W35 homozygous, W32 and W37
  // each sit with a W35 copy whichever copy they are on; putting them on one copy
  // would create a W32/W37 pair the registry does not document. Per Q-DESK-686,
  // viable same-chromosome combinations are kept when forced, while still
  // preferring to avoid undocumented cis pairs when a viable split exists
  // (W32/W35/W37 is a synthetic transitive-merge model case, distinct from the
  // published BEAGLE statistical triple W20+W32+W35).
  it('with W35 homozygous, keeps heterozygous W32 and W37 on separate copies (no undocumented W32/W37 pair)', () => {
    const sides = new Set();
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(
        [
          { variantId: 'KIT_W35', dosage: 2 },
          { variantId: 'KIT_W32', dosage: 1 },
          { variantId: 'KIT_W37', dosage: 1 },
        ],
        seededRng(seed),
        { copyCount: 2 },
      );
      expect(arrangement).not.toBeNull();
      expect(onOneCopy(arrangement, 'KIT_W32', 'KIT_W37')).toBe(false);
      expect(onOneCopy(arrangement, 'KIT_W32', 'KIT_W35')).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_W37', 'KIT_W35')).toBe(true);
      sides.add(copiesOf(arrangement, 'KIT_W32').indexOf(true));
    }
    // Both orientations are still sampled.
    expect([...sides].sort()).toEqual([0, 1]);
  });

  it('with W35 heterozygous too, still keeps the whole W32/W35/W37 chain on one copy', () => {
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_W32', 'KIT_W35', 'KIT_W37'), seededRng(seed), {
        copyCount: 2,
      });
      expect(onOneCopy(arrangement, 'KIT_W32', 'KIT_W35', 'KIT_W37')).toBe(true);
    }
  });

  // A variant id the registry does not know has no documented partners. (Two calls
  // that share a copy still throw "Unknown variantId" from cisIncompatibilityReason,
  // as before; that is deliberate and unchanged.)
  it('samples one heterozygous variant the registry does not know, without throwing', () => {
    for (const seed of seeds.slice(0, 20)) {
      const arrangement = samplePhaseArrangement(hetCalls('unknownVariantX'), seededRng(seed), { copyCount: 2 });
      expect(arrangement).not.toBeNull();
      expect(arrangement.flat()).toEqual(['unknownVariantX']);
    }
  });

  it('keeps the pair together and the other same-gene variants together on the other copy', () => {
    // Four heterozygous KIT variants on two copies: W20/W22 joined by the registry,
    // tobiano and sabino-1 not. The fewest undocumented pairs (one, TO with SB1)
    // is the one arrangement that puts the documented pair on a copy of its own.
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_W20', 'KIT_W22', 'KIT_TO', 'KIT_SB1'), seededRng(seed), {
        copyCount: 2,
      });
      expect(onOneCopy(arrangement, 'KIT_W20', 'KIT_W22')).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_TO', 'KIT_SB1')).toBe(true);
      expect(arrangementKey(arrangement)).toBe('KIT_SB1+KIT_TO|KIT_W20+KIT_W22');
    }
  });

  it('is a preference: when the accept rule refuses every arrangement that keeps them together, the pair is split rather than dropped', () => {
    const arrangement = samplePhaseArrangement(hetCalls('KIT_W20', 'KIT_W22'), seededRng(1), {
      copyCount: 2,
      accept: candidate => !onOneCopy(candidate, 'KIT_W20', 'KIT_W22'),
    });
    expect(arrangement).not.toBeNull();
    expect(onOneCopy(arrangement, 'KIT_W20', 'KIT_W22')).toBe(false);
  });

  it('leaves variants that are not documented partners free to share or split (no new rule)', () => {
    const together = new Set();
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_W20', 'MC1R_e'), seededRng(seed), {
        copyCount: 2,
      });
      together.add(onOneCopy(arrangement, 'KIT_W20', 'MC1R_e'));
    }
    expect([...together].sort()).toEqual([false, true]);
  });
});

describe('real founders carrying a documented cis haplotype', () => {
  // The real Thoroughbred seed profile with the dominant-white locus forced to
  // W20/W22, a documented Thoroughbred haplotype (appearanceBreedProvenance.mjs).
  const body = readFileSync(
    join(resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds'), 'Thoroughbred.txt'),
    'utf8',
  );
  const profile = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
  profile.alleleWeights.W_DominantWhite = { 'W20/W22': 1 };
  profile.allowedAlleles.W_DominantWhite = ['W20/W22'];

  it('are phased with W20 and W22 on one copy', () => {
    let generated = 0;
    for (const seed of seeds.slice(0, 100)) {
      const result = generateFounderAppearanceGenome({
        breedName: 'Thoroughbred',
        breedGeneticProfile: profile,
        sex: 'Mare',
        rng: seededRng(seed),
      });
      if (result.status !== 'generated') {
        continue;
      }
      generated++;
      const copies = result.genome.chromosomes.ECA3.copies.map(c => c.phasedVariants.map(v => v.variantId));
      expect(copies.some(ids => ids.includes('KIT_W20') && ids.includes('KIT_W22'))).toBe(true);
    }
    expect(generated).toBeGreaterThan(0);
  });
});

describe('Q-DESK-686: viable same-chromosome KIT combinations and specific viability safeguards', () => {
  it('keeps the published W20+W32+W35 triple on one copy when W20 is homozygous (no blanket reroll)', () => {
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(
        [
          { variantId: 'KIT_W20', dosage: 2 },
          { variantId: 'KIT_W32', dosage: 1 },
          { variantId: 'KIT_W35', dosage: 1 },
        ],
        seededRng(seed),
        { copyCount: 2, accept: isViableChromosome },
      );
      expect(arrangement).not.toBeNull();
      expect(isViableChromosome(arrangement)).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_W20', 'KIT_W32', 'KIT_W35')).toBe(true);
      expect(arrangementKey(arrangement)).toBe('KIT_W20|KIT_W20+KIT_W32+KIT_W35');
    }
  });

  it('keeps an unavoidable unreported KIT cis combination when trans is blocked by viability safeguards (W20+W32+W35+W3)', () => {
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_W20', 'KIT_W32', 'KIT_W35', 'KIT_W3'), seededRng(seed), {
        copyCount: 2,
        accept: isViableChromosome,
      });
      expect(arrangement).not.toBeNull();
      expect(isViableChromosome(arrangement)).toBe(true);
      expect(onOneCopy(arrangement, 'KIT_W20', 'KIT_W32', 'KIT_W35', 'KIT_W3')).toBe(true);
      expect(arrangementKey(arrangement)).toBe('|KIT_W20+KIT_W3+KIT_W32+KIT_W35');
    }
  });

  it('keeps a viable same-chromosome KIT pair when three observedViable KIT variants are heterozygous (TO+SB1+W20)', () => {
    for (const seed of seeds) {
      const arrangement = samplePhaseArrangement(hetCalls('KIT_TO', 'KIT_SB1', 'KIT_W20'), seededRng(seed), {
        copyCount: 2,
        accept: isViableChromosome,
      });
      expect(arrangement).not.toBeNull();
      expect(isViableChromosome(arrangement)).toBe(true);
      expect(arrangement.map(c => c.length).sort()).toEqual([1, 2]);
    }
  });

  it('preserves specific viability safeguards (W30+W17, W4 homozygote, and W32 homozygous with W37)', () => {
    expect(
      samplePhaseArrangement(hetCalls('KIT_W30', 'KIT_W17_E667D', 'KIT_W17_L674P'), seededRng(1), {
        copyCount: 2,
        accept: isViableChromosome,
      }),
    ).toBeNull();
    expect(
      samplePhaseArrangement([{ variantId: 'KIT_W4', dosage: 2 }], seededRng(1), {
        copyCount: 2,
        accept: isViableChromosome,
      }),
    ).toBeNull();
    expect(
      samplePhaseArrangement(
        [
          { variantId: 'KIT_W32', dosage: 2 },
          { variantId: 'KIT_W35', dosage: 1 },
          { variantId: 'KIT_W37', dosage: 1 },
        ],
        seededRng(1),
        { copyCount: 2, accept: isViableChromosome },
      ),
    ).toBeNull();
  });
});
