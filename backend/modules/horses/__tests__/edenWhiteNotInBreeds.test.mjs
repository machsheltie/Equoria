/**
 * No breed can produce an Eden White horse (Equoria-8xxnf.41, owner ruling q420).
 *
 * q420 asks for stored Eden White horses that are chestnut underneath to be renamed. The read-only count on the live
 * game on 2026-12-24 found no Eden White horse and no breed that could roll one, so there is no correction script.
 * This file keeps that true: a breed that starts to allow or weigh the gene brings the correction back into question.
 *
 * Real seed files and the real genotype roll, no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';

const noEdenWhite = 'n/n';

// The two ends of the roll pick the first and the last weighted pair; the rest fall in between.
const rolls = [0, 0.25, 0.5, 0.75, 1 - Number.EPSILON];

const rolledPairs = profile => [...new Set(rolls.map(roll => generateGenotype(profile, () => roll).EDXW))];

/** Every way the profile could give a new horse Eden White. Empty when it cannot. */
function edenWhiteProblems(profile) {
  const problems = [];
  const allowed = profile.allowedAlleles?.EDXW;
  if (JSON.stringify(allowed) !== JSON.stringify([noEdenWhite])) {
    problems.push(`allowed pairs: ${JSON.stringify(allowed)}`);
  }
  const weighed = Object.keys(profile.alleleWeights?.EDXW ?? {});
  if (JSON.stringify(weighed) !== JSON.stringify([noEdenWhite])) {
    problems.push(`weighed pairs: ${JSON.stringify(weighed)}`);
  }
  const rolled = rolledPairs(profile);
  if (rolled.some(pair => pair !== noEdenWhite)) {
    problems.push(`rolled pairs: ${JSON.stringify(rolled)}`);
  }
  return problems;
}

describe('Eden White is in no breed (Equoria-8xxnf.41)', () => {
  let profiles;

  beforeAll(async () => {
    profiles = await loadBreedSourceProfiles();
  });

  it('no breed seed allows, weighs or rolls it', () => {
    expect(profiles.size).toBeGreaterThan(400);
    const failing = [...profiles]
      .map(([name, profile]) => [name, edenWhiteProblems(profile)])
      .filter(([, problems]) => problems.length > 0);
    expect(failing).toEqual([]);
  });

  it('a horse rolled without a breed profile never has it', () => {
    expect(rolledPairs(null)).toEqual([noEdenWhite]);
  });

  it('reports a breed that was given the gene', () => {
    const [, real] = [...profiles][0];
    const planted = {
      ...real,
      allowedAlleles: { ...real.allowedAlleles, EDXW: [noEdenWhite, 'EDXW1/n'] },
      alleleWeights: { ...real.alleleWeights, EDXW: { [noEdenWhite]: 0.5, 'EDXW1/n': 0.5 } },
    };

    expect(edenWhiteProblems(planted)).toEqual([
      'allowed pairs: ["n/n","EDXW1/n"]',
      'weighed pairs: ["n/n","EDXW1/n"]',
      'rolled pairs: ["n/n","EDXW1/n"]',
    ]);
  });
});
