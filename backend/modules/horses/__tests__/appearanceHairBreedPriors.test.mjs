/**
 * Equoria-8xxnf.16 (master spec §5.1, owner rulings Q-760, Q-813, q274,
 * q440): a breed's hair priors are evidence-coded. A breed founder moves off
 * the population default only on a sourced, pure-breed `hairPriorScores`
 * cell; the cell never reaches any viewer. No breed carries one yet: the
 * per-breed research is a follow-up, so every founder today draws around the
 * population default. Pure, no database: reads the real breed seed files.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { hairPriorMeans, hairTraits } from '../services/appearanceHairModel.mjs';
import { hairPriorScoreAxes, hairPriorScoreErrors, validateSeedProfile } from '../../../seed/breedProfileValidator.mjs';
import { withoutBreedTendencyMeans } from '../../../utils/publicBreedProfileView.mjs';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedProfiles = {};
for (const file of readdirSync(dataDir)) {
  const body = readFileSync(join(dataDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

const good = { value: 800, status: 'gameplayEstimate', source: 'Author 2020, Journal 1(1) 1-2' };

describe('evidence-coded hair breed priors', () => {
  it('the seed-data check and the model know the same hair traits', () => {
    expect([...hairPriorScoreAxes]).toEqual([...hairTraits]);
  });

  it('every breed in the roster is read and none carries a hair prior yet', () => {
    expect(Object.keys(seedProfiles)).toHaveLength(breedRosterCount);
    const carriers = Object.entries(seedProfiles)
      .filter(([, profile]) => profile.hairPriorScores !== undefined)
      .map(([name]) => name);
    expect(carriers).toEqual([]);
  });

  it('so every breed founder draws around the population default on every hair trait', () => {
    for (const profile of Object.values(seedProfiles)) {
      const { sources } = hairPriorMeans({ hairPriorScores: profile.hairPriorScores });
      expect(new Set(Object.values(sources))).toEqual(new Set(['populationDefault']));
    }
  });

  it('the seed-data check accepts a sourced cell and rejects unknown traits, bad values, unlabelled and unsourced cells', () => {
    expect(hairPriorScoreErrors(undefined)).toEqual([]);
    expect(hairPriorScoreErrors({ feathering: good })).toEqual([]);
    for (const bad of [
      null,
      [],
      { winterCoatResponse: good },
      { feathering: { ...good, value: 1001 } },
      { feathering: { ...good, status: 'guess' } },
      { feathering: { ...good, source: ' ' } },
      { feathering: 'heavy' },
    ]) {
      expect(hairPriorScoreErrors(bad).length).toBeGreaterThan(0);
    }
  });

  it('a whole breed profile with a bad hair cell fails the seed-data check', () => {
    const profile = { ...seedProfiles.Kladruber, hairPriorScores: { mustacheLiability: good } };
    expect(validateSeedProfile('Kladruber', profile)).toContain(
      'hairPriorScores.mustacheLiability is not a hair trait',
    );
  });

  it('the hair prior never reaches any viewer: withoutBreedTendencyMeans strips it', () => {
    const body = {
      breed: { breedGeneticProfile: { ...seedProfiles.Kladruber, hairPriorScores: { feathering: good } } },
    };
    const out = withoutBreedTendencyMeans(body);
    expect(Object.hasOwn(out.breed.breedGeneticProfile, 'hairPriorScores')).toBe(false);
    expect(Object.hasOwn(out.breed.breedGeneticProfile, 'markingBias')).toBe(true);
    expect(Object.hasOwn(body.breed.breedGeneticProfile, 'hairPriorScores')).toBe(true);
  });
});
