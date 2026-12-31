/**
 * Equoria-8xxnf.23: sourced per-breed founder priors for the pigment axes
 * (owner ruling q438: researched prevalence sets breed starting averages, only
 * where sourced). Evidence note: Pigment_Axis_Breed_Priors_Evidence_2026-12-09
 * plus its independent review corrections. Exactly six cells differ from the
 * neutral prior; every other breed and axis keeps the population default.
 *
 * Pure: reads the seed files and the model; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  pigmentPriorMeans,
  pigmentScore,
  pigmentTraits,
  seededPigmentRandom,
} from '../services/appearancePigmentModel.mjs';
import { buildFoundationPigmentBlock } from '../services/appearancePigmentRecord.mjs';
import {
  pigmentPriorScoreAxes,
  pigmentPriorScoreErrors,
  validateSeedProfile,
} from '../../../seed/breedProfileValidator.mjs';
import { withoutBreedTendencyMeans } from '../../../utils/publicBreedProfileView.mjs';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedProfiles = {};
for (const file of readdirSync(dataDir)) {
  const body = readFileSync(join(dataDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

// The six sourced cells, after the independent review (it overrides the
// research table: Nonius 750 -> 700, Kladruber 700 -> 600).
const expectedCells = {
  'Noriker horse': { pheomelaninDepth: 700, eumelaninDepth: 700 },
  'Shagya Arabian': { pheomelaninDepth: 300 },
  Nonius: { pheomelaninDepth: 700, eumelaninDepth: 700 },
  Kladruber: { sunFadeLiability: 600 },
};

const scoresOf = profile =>
  Object.fromEntries(Object.entries(profile.pigmentPriorScores ?? {}).map(([axis, entry]) => [axis, entry.value]));

/** Every breed's founder means as the model builds them from the profile. */
const meansFor = (profile, withScores) =>
  pigmentPriorMeans({
    rabicanoPrevalence: profile.booleanModifiersPrevalence?.rabicano,
    ...(withScores ? { pigmentPriorScores: profile.pigmentPriorScores } : {}),
  });

describe('sourced pigment breed priors (Equoria-8xxnf.23)', () => {
  it('every breed in the roster is read', () => {
    expect(Object.keys(seedProfiles)).toHaveLength(breedRosterCount);
  });

  it('only the four breeds with a source carry priors, and exactly the six reviewed cells', () => {
    const found = {};
    for (const [name, profile] of Object.entries(seedProfiles)) {
      if (profile.pigmentPriorScores !== undefined) {
        found[name] = scoresOf(profile);
      }
    }
    expect(found).toEqual(expectedCells);
  });

  it('every cell is labelled, cites author, year and journal, and passes the seed-data check', () => {
    for (const [name, profile] of Object.entries(seedProfiles)) {
      expect(validateSeedProfile(name, profile)).toEqual([]);
      for (const entry of Object.values(profile.pigmentPriorScores ?? {})) {
        expect(entry.status).toBe('gameplayEstimate');
        expect(entry.source).toMatch(/\b(19|20)\d{2}\b/);
        expect(entry.source).toMatch(/et al\./);
      }
    }
  });

  it('snapshot: against the neutral model only the six cells differ, in every breed and axis', () => {
    const differing = [];
    for (const [name, profile] of Object.entries(seedProfiles)) {
      const before = meansFor(profile, false);
      const after = meansFor(profile, true);
      for (const axis of pigmentTraits) {
        if (before.means[axis] !== after.means[axis]) {
          differing.push(`${name}.${axis}`);
          expect(after.sources[axis]).toBe('breedEvidence');
        } else {
          expect(after.sources[axis]).toBe(before.sources[axis]);
        }
      }
    }
    expect(differing.sort()).toEqual(
      [
        'Noriker horse.pheomelaninDepth',
        'Noriker horse.eumelaninDepth',
        'Shagya Arabian.pheomelaninDepth',
        'Nonius.pheomelaninDepth',
        'Nonius.eumelaninDepth',
        'Kladruber.sunFadeLiability',
      ].sort(),
    );
  });

  it('each prior lands on its target score on the 0-1000 naming scale (unit check)', () => {
    for (const [name, cells] of Object.entries(expectedCells)) {
      const { means } = meansFor(seedProfiles[name], true);
      for (const [axis, target] of Object.entries(cells)) {
        expect(pigmentScore(means[axis], axis)).toBe(target);
      }
    }
  });

  it('Nonius does not exceed Noriker (review: one pooled second-hand mean)', () => {
    const noriker = scoresOf(seedProfiles['Noriker horse']);
    const nonius = scoresOf(seedProfiles.Nonius);
    expect(nonius.pheomelaninDepth).toBeLessThanOrEqual(noriker.pheomelaninDepth);
    expect(nonius.eumelaninDepth).toBeLessThanOrEqual(noriker.eumelaninDepth);
  });

  it('ignores a malformed prior and keeps the population default for that axis', () => {
    for (const bad of [
      null,
      'x',
      [],
      { pheomelaninDepth: null },
      { pheomelaninDepth: { value: 'dark' } },
      { pheomelaninDepth: { value: 1200 } },
      { pheomelaninDepth: { value: -1 } },
      { pheomelaninDepth: { value: Number.NaN } },
      { notAnAxis: { value: 700 } },
    ]) {
      const { means, sources } = pigmentPriorMeans({ pigmentPriorScores: bad });
      expect(means.pheomelaninDepth).toBe(0);
      expect(sources.pheomelaninDepth).toBe('populationDefault');
    }
  });

  it('a founder block records the prior as breedEvidence and leaves other axes alone', () => {
    const profile = seedProfiles['Noriker horse'];
    const block = buildFoundationPigmentBlock({
      rabicanoPrevalence: profile.booleanModifiersPrevalence.rabicano,
      pigmentPriorScores: profile.pigmentPriorScores,
      rng: seededPigmentRandom(11, 'test'),
    });
    expect(block.status).toBe('current');
    expect(block.provenance.axes.pheomelaninDepth).toBe('breedEvidence');
    expect(block.provenance.axes.eumelaninDepth).toBe('breedEvidence');
    expect(block.provenance.axes.sunFadeLiability).toBe('populationDefault');
  });

  it('the seed-data check rejects unknown axes, bad values, unlabelled and unsourced cells', () => {
    const base = seedProfiles['Noriker horse'];
    const withScores = scores => ({ ...base, pigmentPriorScores: scores });
    const good = { value: 700, status: 'gameplayEstimate', source: 'Doe et al. 2020, Journal' };
    expect(pigmentPriorScoreErrors({ pheomelaninDepth: good })).toEqual([]);
    for (const bad of [
      { rabicanoLiability: good },
      { notAnAxis: good },
      { pheomelaninDepth: { ...good, value: 1001 } },
      { pheomelaninDepth: { ...good, value: 'x' } },
      { pheomelaninDepth: { ...good, status: 'derived' } },
      { pheomelaninDepth: { ...good, source: '' } },
      { pheomelaninDepth: { value: 700 } },
    ]) {
      expect(pigmentPriorScoreErrors(bad).length).toBeGreaterThan(0);
      expect(validateSeedProfile('Noriker horse', withScores(bad)).length).toBeGreaterThan(0);
    }
    expect(pigmentPriorScoreAxes).not.toContain('rabicanoLiability');
  });

  it('the breed prior never reaches any viewer: withoutBreedTendencyMeans strips it', () => {
    const body = { breed: { breedGeneticProfile: seedProfiles['Noriker horse'] } };
    const out = withoutBreedTendencyMeans(body);
    expect(Object.hasOwn(out.breed.breedGeneticProfile, 'pigmentPriorScores')).toBe(false);
    expect(Object.hasOwn(out.breed.breedGeneticProfile, 'appearanceTendencyMeans')).toBe(false);
    expect(Object.hasOwn(out.breed.breedGeneticProfile, 'markingBias')).toBe(true);
    expect(Object.hasOwn(body.breed.breedGeneticProfile, 'pigmentPriorScores')).toBe(true);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
