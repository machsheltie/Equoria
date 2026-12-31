/**
 * Equoria-8xxnf.16 (master spec §5.1, owner rulings Q-760, Q-813, q274,
 * q440): a breed's hair priors are evidence-coded. A breed founder moves off
 * the population default only on a sourced, pure-breed `hairPriorScores`
 * cell; the cell never reaches any viewer. Pure, no database: reads the real
 * breed seed files.
 *
 * Equoria-8xxnf.16.1 (the per-breed research this file used to wait for).
 * Old contract: no breed carried a value, so every founder drew around the
 * population default. New contract: exactly the breeds and traits typed below
 * carry a sourced value; everything else keeps the population default.
 *
 * Equoria-8xxnf.16.2 (owner rulings Q-DESK-1134 A and Q-DESK-1142 A: long hair
 * only at the heels and fetlocks counts as feathering, in the amount the
 * breed's society gives; no stated amount means Moderate). Old contract: 22
 * breeds carried a value, 3 of them on feathering. New contract: 35 breeds,
 * 19 of them on feathering. No mane or tail value changes.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { hairPriorMeans, hairTraits, isSourcedHairPriorScore } from '../services/appearanceHairModel.mjs';
import { hairPriorScoreAxes, hairPriorScoreErrors, validateSeedProfile } from '../../../seed/breedProfileValidator.mjs';
import { withoutBreedTendencyMeans } from '../../../utils/publicBreedProfileView.mjs';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedProfiles = {};
for (const file of readdirSync(dataDir)) {
  const body = readFileSync(join(dataDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

// Every breed and trait with a sourced value, typed here and never read from the seeds.
const sourcedValues = {
  Aegidienberger: { maneDensity: 775, tailDensity: 775 },
  'Akhal-Teke': { maneDensity: 365, tailDensity: 365 },
  Andalusian: { maneDensity: 775, tailLength: 700, tailDensity: 775 },
  Asturcón: { maneLength: 700, maneDensity: 775, tailDensity: 775 },
  Auvergne: { tailDensity: 775, feathering: 900 },
  'Baise horse': { maneDensity: 775, tailDensity: 775 },
  'Barb horse': { maneDensity: 775, tailDensity: 775 },
  Bardigiano: { maneLength: 700, maneDensity: 775, tailDensity: 775 },
  'Bhutia Horse': { maneLength: 700, tailLength: 700 },
  Clydesdale: { feathering: 900 },
  'Gypsy horse': { maneLength: 700, maneDensity: 775, tailLength: 700, tailDensity: 775, feathering: 900 },
  Friesian: { maneDensity: 775, tailDensity: 775, feathering: 900 },
  'Dales Pony': { maneLength: 700, tailLength: 700, tailDensity: 775, feathering: 900 },
  'Shetland pony': { maneLength: 700, maneDensity: 775, tailLength: 700, tailDensity: 775, feathering: 775 },
  'Exmoor pony': { maneDensity: 775, tailDensity: 775 },
  'Icelandic horse': { maneLength: 700, maneDensity: 775, tailLength: 700, tailDensity: 775 },
  Haflinger: { maneDensity: 775, tailDensity: 775 },
  Boulonnais: { maneDensity: 775, tailDensity: 775 },
  Percheron: { tailDensity: 775 },
  Lusitano: { tailLength: 700, tailDensity: 775 },
  'Menorquín horse': { maneDensity: 775 },
  Murgese: { maneDensity: 775 },
  'Fell pony': { feathering: 900 },
  Dolehest: { feathering: 900 },
  Poitevin: { feathering: 900 },
  'Newfoundland pony': { feathering: 775 },
  Criollo: { feathering: 775 },
  'Hispano-Bretón': { feathering: 775 },
  'Barraquand horse': { feathering: 775 },
  'Shire horse': { feathering: 775 },
  'Highland pony': { feathering: 775 },
  'Belgian Draft': { feathering: 775 },
  'Jutland horse': { feathering: 775 },
  'Schleswig Coldblood': { feathering: 775 },
  'Coldblood Trotter': { feathering: 775 },
};

const good = { value: 800, status: 'gameplayEstimate', source: 'Author 2020, Journal 1(1) 1-2' };

describe('evidence-coded hair breed priors', () => {
  it('the seed-data check and the model know the same hair traits', () => {
    expect([...hairPriorScoreAxes]).toEqual([...hairTraits]);
  });

  it('every breed in the roster is read and exactly the researched breeds carry exactly their sourced values', () => {
    expect(Object.keys(seedProfiles)).toHaveLength(breedRosterCount);
    const carried = Object.fromEntries(
      Object.entries(seedProfiles)
        .filter(([, profile]) => profile.hairPriorScores !== undefined)
        .map(([name, { hairPriorScores }]) => [
          name,
          Object.fromEntries(Object.entries(hairPriorScores).map(([trait, { value }]) => [trait, value])),
        ]),
    );
    expect(carried).toEqual(sourcedValues);
    expect(Object.keys(sourcedValues)).toHaveLength(35);
    expect(Object.values(carried).filter(values => values.feathering !== undefined)).toHaveLength(19);
    for (const name of Object.keys(sourcedValues)) {
      for (const [trait, cell] of Object.entries(seedProfiles[name].hairPriorScores)) {
        expect([name, trait, isSourcedHairPriorScore(cell)]).toEqual([name, trait, true]);
        expect([name, trait, cell.source]).toEqual([name, trait, expect.stringMatching(/^[^:]+: https:\/\/\S+$/)]);
      }
    }
  });

  it('a founder draws around the breed value on those traits and the population default on every other', () => {
    for (const [name, profile] of Object.entries(seedProfiles)) {
      const { means, sources } = hairPriorMeans({ hairPriorScores: profile.hairPriorScores });
      for (const trait of hairTraits) {
        const value = sourcedValues[name]?.[trait];
        expect([name, trait, sources[trait]]).toEqual([
          name,
          trait,
          value === undefined ? 'populationDefault' : 'breedEvidence',
        ]);
        // Above, on or below the middle value of 500, on the side the source describes.
        expect([name, trait, Math.sign(means[trait])]).toEqual([name, trait, Math.sign((value ?? 500) - 500)]);
      }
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
// Named for one wide run, never to land (Equoria-dklvd.2).
