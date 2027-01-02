/**
 * Breed profile data — the seed files (backend/data/breeds/*.txt) against the
 * DB breed cache.
 *
 * Owner ruling 2026-10-21 (Stacey): there were never "12 canonical breeds".
 * Old contract: breedGeneticProfiles.test.mjs pinned the values of an invented
 * 12-breed table (breedGeneticProfiles.mjs), and breedProfileSync.test.mjs
 * forced breedProfiles.json to equal it for those 12. Both are deleted with the
 * table.
 *
 * Equoria-fbnw8: breedProfiles.json is deleted too; Equoria has exactly one
 * breed data set, the seed .txt files and the DB rows they load. Old contract:
 * this suite held every breed's JSON copy equal to its .txt file. New contract:
 * it holds every breed's DB profile (what the loader serves, read through the
 * preloaded cache) equal to its .txt file, with the same fields compared, and
 * keeps the runtime validator's bad-input checks using real breeds from the
 * seed files.
 */

import { describe, it, test, expect } from '@jest/globals';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  appearanceTendencyMeanStatuses,
  appearanceTendencyMeansModelVersion,
  expectedAppearanceTendencyTraits,
  validateProfile,
  validateSeedProfile,
} from '../../../seed/breedProfileValidator.mjs';
import {
  appearanceTendencyModelVersion,
  appearanceTendencyTraits,
  breedTendencyMeanStatuses,
} from '../services/appearanceTendencyModel.mjs';
import { getBreedProfile } from '../data/breedProfileLoader.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, '../../../data');

const seedProfiles = {};
for (const file of readdirSync(join(dataDir, 'breeds'))) {
  const body = readFileSync(join(dataDir, 'breeds', file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

const clone = value => JSON.parse(JSON.stringify(value));
const nonGaited = 'Thoroughbred';
const GAITED = 'American Saddlebred';

describe('the DB breed profiles agree with the seed files (owner ruling 2026-10-21)', () => {
  // Old contract: 312 breeds. Owner ruling q337 (2026-11-03): keep 'Tennessee
  // Walking Horse' and remove the duplicate 'Tennessee Walking' -> 311.
  // Owner ruling q441 (2026-12-02): merge 'Paint Horse' into 'American Paint Horse' -> 310.
  // Owner ruling q443 (2026-12-03): add 'Exmoor pony' -> 311.
  // Equoria-n67nc (2026-12-11): add 'Guizhou Pony' -> 312; the count lives in breedRosterCount.mjs.
  it('has every roster breed as a seed breed', () => {
    expect(Object.keys(seedProfiles)).toHaveLength(breedRosterCount);
  });

  it.each(Object.keys(seedProfiles))('%s: same conformation, gaits, gaited status and temperament odds', name => {
    const db = getBreedProfile(name);
    const seed = seedProfiles[name];
    expect(db.ratingProfiles.conformation).toEqual(seed.ratingProfiles.conformation);
    expect(db.ratingProfiles.gaits).toEqual(seed.ratingProfiles.gaits);
    expect(db.ratingProfiles.isGaitedBreed).toBe(seed.ratingProfiles.isGaitedBreed);
    expect(db.ratingProfiles.gaitedGaitRegistry).toEqual(seed.ratingProfiles.gaitedGaitRegistry);
    expect(db.temperamentWeights).toEqual(seed.temperamentWeights);
  });

  it('lists no "Sparse Mane/Tail" shade: it is a mane trait, not a coat color (Equoria-fmnq5)', () => {
    const carriers = Object.entries(seedProfiles)
      .filter(([, profile]) => Object.hasOwn(profile.shadeBias ?? {}, 'Sparse Mane/Tail'))
      .map(([name]) => name);
    expect(carriers).toEqual([]);
  });

  // Owner ruling q399 (2026-11-20): W20/W20 horses live (q394), so no breed
  // forbids them. Old contract: these five breeds listed W20/W20 as disallowed.
  // Their other dominant-white entries (W4, W10, W22) stay.
  it.each([
    ['American Indian Horse', ['W4/W4']],
    ['American Paint Horse', ['W4/W4', 'W10/W10']],
    ['American Quarter Horse', ['W4/W4']],
    ['American Saddlebred', ['W22/W22']],
    ['American Warmblood', ['W4/W4', 'W22/W22']],
  ])('%s: disallows %j and not W20/W20, in the seed file and the DB (owner q399)', (name, whites) => {
    expect(seedProfiles[name].disallowedCombinations.W_DominantWhite).toEqual(whites);
    expect(getBreedProfile(name).disallowedCombinations.W_DominantWhite).toEqual(whites);
  });

  // Codex review of q399 (2026-11-25): the allowedAlleles whitelist listed only
  // W20/w, so inheritance replaced a W20/W20 foal with w/w. Old contract: these
  // five breeds' whitelists held W20/w and no W20/W20.
  it.each([
    'American Indian Horse',
    'American Paint Horse',
    'American Quarter Horse',
    'American Saddlebred',
    'American Warmblood',
  ])('%s: two W20/w parents can have a W20/W20 foal, by the seed and the DB profile (owner q394, q399)', name => {
    const parent = { W_DominantWhite: 'W20/w' };
    const firstAllele = () => 0.1;
    for (const profile of [seedProfiles[name], getBreedProfile(name)]) {
      const foal = inheritColorGenotype(parent, parent, profile, firstAllele);
      expect(foal.W_DominantWhite).toBe('W20/W20');
    }
  });

  // Owner ruling q422 (2026-11-30): only a combination that would be fatal
  // re-rolls. Two-copy SW1 and SW2 horses live, so a breed that admits SW1/n or
  // SW2/n keeps a two-copy foal. Old contract: these whitelists held SW1/n and
  // SW2/n only, so inheritance replaced SW1/SW1 and SW2/SW2 foals.
  const splashCarriers = allele =>
    Object.keys(seedProfiles).filter(name =>
      (seedProfiles[name].allowedAlleles?.SW_SplashWhite ?? []).includes(`${allele}/n`),
    );

  // Lipizzan (Equoria-l3r4r, Q-DESK-665 A, 2026-12-14): registered purebred Lipizzans carry SW2, so the SW2 list
  // grows 3 -> 4 and the test below is updated by owner ruling.
  // Old contract: 19 breeds admit SW1/n. Owner ruling q441 (2026-12-02): 'Paint Horse'
  // (an SW1 breed) is merged into 'American Paint Horse' -> 18. Owner ruling Q-DESK-665 A
  // (2026-12-14, Equoria-ftq41): breeds that really carry splash white get it, and this count is
  // updated; the Chincoteague pony (ICPA standard names Splash White 1) joins -> 19.
  // Trakehner (Equoria-t2dff, Q-DESK-665 A / Q-DESK-681 A, 2026-12-16): SW1 is recorded in typed Trakehners
  // (Hauswirth 2012 Table 2, OMIA 000214), so the SW1 list grows 19 -> 20 by owner ruling.
  // Quarab (Equoria-zztft, Q-DESK-946 C / Q-DESK-665 A, 2026-12-18): an approved crossbreed that carries everything the
  // American Quarter Horse and the Arabian carry, and the Quarter Horse carries SW1, so the SW1 list grows 20 -> 21 by owner ruling.
  // Tori horse (Equoria-3i8kk, Q-DESK-665 A / Q-DESK-681 A, 2026-12-21): OMIA 000214-9796 lists SW1 in the Tori, so the SW1
  // list grows 21 -> 22 by owner ruling.
  // American Quarter Horse and Quarab (Equoria-0r2eu, Q-DESK-969 A / Q-DESK-946 C, 2026-12-22): SW2 was found in 208 of
  // 5,516 tested Quarter Horses (Avila 2022) and the Quarab carries what the Quarter Horse carries, so the SW2 list grows 4 -> 6.
  // Breed color batch 1 (2026-12-22): the Shetland pony gains SW1 (Equoria-rpdov, Q-DESK-969 A: a lab study typed it in the
  // breed); Racking (Equoria-swxqo) and the Tennessee Walking Horse (Equoria-a44iv) lose it (Q-DESK-760: no pure-breed
  // evidence), so the SW1 list goes 22 -> 21 by owner ruling.
  // White patterns, part three (Equoria-bbxnj, Q-DESK-969 A / Q-DESK-665 A, 2026-12-29): a lab study typed SW1 in four more
  // breeds whose registries do not bar it, so the SW1 list goes 21 -> 25 by owner ruling.
  // Three more breeds (Equoria-4819t, Q-DESK-969 A / Q-DESK-665 A, 2027-01-01): a lab study typed SW1 in them and no rule of
  // their grading bars it, so the SW1 list goes 25 -> 28 by owner ruling.
  it('28 breeds admit SW1/n and 6 admit SW2/n', () => {
    expect(splashCarriers('SW1')).toHaveLength(28);
    expect(splashCarriers('SW1')).toEqual(expect.arrayContaining(['Adaev', 'Kazakh Horse', 'Kustanai']));
    expect(splashCarriers('SW1')).toEqual(
      expect.arrayContaining(['American Miniature Horse', 'Dutch Warmblood', 'Gypsy horse', 'Oldenburger']),
    );
    expect(splashCarriers('SW1')).toContain('Shetland pony');
    expect(splashCarriers('SW1')).not.toContain('Racking');
    expect(splashCarriers('SW1')).not.toContain('Tennessee Walking Horse');
    expect(splashCarriers('SW1')).toContain('Tori horse');
    expect(splashCarriers('SW1')).toContain('Quarab');
    expect(splashCarriers('SW1')).toContain('Trakehner');
    expect(splashCarriers('SW1')).toContain('Chincoteague pony');
    expect(splashCarriers('SW2')).toEqual([
      'American Indian Horse',
      'American Paint Horse',
      'American Quarter Horse',
      'American Warmblood',
      'Lipizzan',
      'Quarab',
    ]);
  });

  it.each([...splashCarriers('SW1').map(name => [name, 'SW1']), ...splashCarriers('SW2').map(name => [name, 'SW2'])])(
    '%s: two %s/n parents can have a two-copy foal, by the seed and the DB profile (owner q422)',
    (name, allele) => {
      const parent = { SW_SplashWhite: `${allele}/n` };
      const firstAllele = () => 0.1;
      for (const profile of [seedProfiles[name], getBreedProfile(name)]) {
        const foal = inheritColorGenotype(parent, parent, profile, firstAllele);
        expect(foal.SW_SplashWhite).toBe(`${allele}/${allele}`);
      }
    },
  );

  // Owner ruling q428 (2026-11-30): a breed's allowed list no longer swaps a
  // pair that isn't deadly when the breed already has both genes. Old contract:
  // any pair missing from the list (such as SW1/SW2 or W4/W20) was replaced.
  // Genes the breed doesn't have, deadly pairs and the breed's own forbidden
  // pairs are still swapped.
  describe('breed lists keep non-deadly pairs of genes the breed has (owner q428)', () => {
    const firstAllele = () => 0.1;
    const foalOf = (name, sire, dam) =>
      [seedProfiles[name], getBreedProfile(name)].map(profile => inheritColorGenotype(sire, dam, profile, firstAllele));

    it.each(['American Indian Horse', 'American Paint Horse', 'American Warmblood'])(
      '%s: SW1/n x SW2/n can have an SW1/SW2 foal, by the seed and the DB profile',
      name => {
        for (const foal of foalOf(name, { SW_SplashWhite: 'SW1/n' }, { SW_SplashWhite: 'SW2/n' })) {
          expect(foal.SW_SplashWhite).toBe('SW1/SW2');
        }
      },
    );

    // Equoria-0r2eu: the breed lost W4 (a Camarillo White family gene it never carried). Old contract: W4/w x W20/w gave
    // W4/W20. New contract: the same rule with a gene the breed has, W10/w x W20/w gives W10/W20.
    it('American Quarter Horse: W10/w x W20/w can have a W10/W20 foal, by the seed and the DB profile', () => {
      for (const foal of foalOf('American Quarter Horse', { W_DominantWhite: 'W10/w' }, { W_DominantWhite: 'W20/w' })) {
        expect(foal.W_DominantWhite).toBe('W10/W20');
      }
    });

    it('American Quarter Horse still swaps W4/W4, which the breed forbids', () => {
      for (const foal of foalOf('American Quarter Horse', { W_DominantWhite: 'W4/w' }, { W_DominantWhite: 'W4/w' })) {
        expect(foal.W_DominantWhite).not.toBe('W4/W4');
      }
    });

    // Owner ruling q430 (2026-12-01): double W3 re-rolls; it is never born.
    it.each(['Arabian', 'Morgan', 'Thoroughbred'])('%s: W3/w x W3/w never gives a W3/W3 foal', name => {
      for (const foal of foalOf(name, { W_DominantWhite: 'W3/w' }, { W_DominantWhite: 'W3/w' })) {
        expect(foal.W_DominantWhite).not.toBe('W3/W3');
      }
    });

    it('Thoroughbred still keeps out splash white, a gene the breed does not have', () => {
      for (const foal of foalOf('Thoroughbred', { SW_SplashWhite: 'SW1/n' }, { SW_SplashWhite: 'SW1/n' })) {
        expect(foal.SW_SplashWhite).toBe('n/n');
      }
    });
  });

  it('no breed disallows W20/W20 (owner q399)', () => {
    const carriers = Object.entries(seedProfiles)
      .filter(([, p]) => (p.disallowedCombinations?.W_DominantWhite ?? []).includes('W20/W20'))
      .map(([name]) => name);
    expect(carriers).toEqual([]);
  });

  it('carries no starterStats copy (backend/data/breedStarterStats.json is the one copy)', () => {
    expect(Object.values(seedProfiles).filter(p => 'starterStats' in p)).toEqual([]);
  });
});

// Genetics slice 4 (owner ruling q438): every breed carries four hidden
// appearance-tendency means, written once into the seed files by
// backend/scripts/generate-appearance-tendency-means.mjs and onto the DB rows by
// the 20261201130000 migration. An unknown mean holds the median prior.
describe('appearance-tendency means (owner q438)', () => {
  const medians = { bayBlackDistribution: 500, sooty: 408, pangare: 359, flaxen: 372 };

  it('every seed breed passes the seed-data check, means included', () => {
    const failures = Object.entries(seedProfiles)
      .map(([name, profile]) => [name, validateSeedProfile(name, profile)])
      .filter(([, errors]) => errors.length > 0);
    expect(failures).toEqual([]);
  });

  it.each(Object.keys(seedProfiles))('%s: the DB profile has the same means as the seed file', name => {
    expect(getBreedProfile(name).appearanceTendencyMeans).toEqual(seedProfiles[name].appearanceTendencyMeans);
  });

  // Equoria-8xxnf.23: the sourced pigment-axis priors live in the same profile.
  it.each(Object.keys(seedProfiles))('%s: the DB profile has the same pigment priors as the seed file', name => {
    expect(getBreedProfile(name).pigmentPriorScores).toEqual(seedProfiles[name].pigmentPriorScores);
  });

  it('the validator and the model agree on traits, statuses and model version', () => {
    expect(expectedAppearanceTendencyTraits).toEqual(appearanceTendencyTraits);
    expect(appearanceTendencyMeanStatuses).toEqual(breedTendencyMeanStatuses);
    expect(appearanceTendencyMeansModelVersion).toBe(appearanceTendencyModelVersion);
  });

  it('carries the sourced overrides and marks the unknown means, which hold the median prior', () => {
    const entry = (name, trait) => seedProfiles[name].appearanceTendencyMeans[trait];
    expect(entry('Castillonnais', 'bayBlackDistribution')).toEqual({ value: 692, status: 'override' });
    expect(entry('Bardigiano', 'bayBlackDistribution')).toEqual({ value: 670, status: 'override' });
    expect(entry('Fjord horse', 'pangare')).toEqual({ value: 664, status: 'override' });
    const unknown = [];
    for (const [name, profile] of Object.entries(seedProfiles)) {
      for (const trait of appearanceTendencyTraits) {
        const { value, status } = profile.appearanceTendencyMeans[trait];
        if (status === 'unknown') {
          unknown.push(`${name}.${trait}`);
          expect(value).toBe(medians[trait]);
        }
      }
    }
    expect(unknown.sort()).toEqual(
      [
        'Auvergne.bayBlackDistribution',
        'Auvergne.pangare',
        'Auvergne.sooty',
        'Bardigiano.pangare',
        'Bardigiano.sooty',
        'Castillonnais.pangare',
        'Castillonnais.sooty',
        'Rocky Mountain.flaxen',
        'Suffolk Punch.flaxen',
      ].sort(),
    );
  });

  it('rejects missing, out-of-range, non-finite and unlabelled means', () => {
    const withMeans = edit => {
      const profile = clone(seedProfiles[nonGaited]);
      edit(profile.appearanceTendencyMeans);
      return validateSeedProfile(nonGaited, profile);
    };
    const { appearanceTendencyMeans: _dropped, ...noMeans } = clone(seedProfiles[nonGaited]);
    expect(validateSeedProfile(nonGaited, noMeans)).toEqual(['missing appearanceTendencyMeans']);
    expect(withMeans(m => delete m.flaxen)).toEqual(['missing appearanceTendencyMeans.flaxen']);
    expect(withMeans(m => (m.sooty.value = 1001))).toEqual([
      'appearanceTendencyMeans.sooty.value out of range (got 1001)',
    ]);
    expect(withMeans(m => (m.sooty.value = Number.NaN))).toEqual([
      'appearanceTendencyMeans.sooty.value is not a finite number',
    ]);
    expect(withMeans(m => (m.pangare.status = 'guess'))).toEqual([
      'appearanceTendencyMeans.pangare.status is not a known status',
    ]);
    expect(withMeans(m => (m.modelVersion = 2))).toEqual(['appearanceTendencyMeans.modelVersion is not 1']);
    expect(withMeans(m => (m.extra = { value: 1, status: 'derived' }))).toEqual([
      'appearanceTendencyMeans has unexpected keys: extra',
    ]);
  });

  it('the runtime cache gate does not require the means: a breed never leaves the game over them', () => {
    const { appearanceTendencyMeans: _dropped, ...noMeans } = clone(seedProfiles[nonGaited]);
    expect(validateProfile(nonGaited, noMeans)).toEqual([]);
  });
});

describe('validateProfile - Runtime Validation', () => {
  test('the sample breeds are one non-gaited and one gaited breed', () => {
    expect(seedProfiles[nonGaited].ratingProfiles.isGaitedBreed).toBe(false);
    expect(seedProfiles[GAITED].ratingProfiles.isGaitedBreed).toBe(true);
  });

  test('every breed in the seed files passes validation', () => {
    const failures = Object.entries(seedProfiles)
      .map(([name, profile]) => [name, validateProfile(name, profile)])
      .filter(([, errors]) => errors.length > 0);
    expect(failures).toEqual([]);
  });

  test('rejects profile with missing ratingProfiles', () => {
    const errors = validateProfile(nonGaited, { temperamentWeights: {} });
    expect(errors).toContain('missing ratingProfiles');
  });

  test('rejects profile with missing conformation region', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    delete badProfile.ratingProfiles.conformation.head;
    expect(validateProfile(nonGaited, badProfile)).toContain('missing conformation region: head');
  });

  test('rejects profile with conformation mean out of range', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.conformation.head.mean = 150;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('conformation.head.mean out of range'))).toBe(true);
  });

  test('rejects profile with missing gait entry', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    delete badProfile.ratingProfiles.gaits.walk;
    expect(validateProfile(nonGaited, badProfile)).toContain('missing gait: walk');
  });

  test('rejects temperament weights that do not sum to 100', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.temperamentWeights.Spirited = 99;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('temperament weights sum to'))).toBe(true);
  });

  test('rejects gaited breed with null gaiting score', () => {
    const badProfile = clone(seedProfiles[GAITED]);
    badProfile.ratingProfiles.gaits.gaiting = null;
    expect(validateProfile(GAITED, badProfile)).toContain('gaited breed must have non-null gaiting score');
  });

  test('rejects non-gaited breed with non-null gaiting score', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.gaits.gaiting = { mean: 50, stdDev: 9 };
    expect(validateProfile(nonGaited, badProfile)).toContain('non-gaited breed must have null gaiting score');
  });

  test('rejects gaited breed with empty registry', () => {
    const badProfile = clone(seedProfiles[GAITED]);
    badProfile.ratingProfiles.gaitedGaitRegistry = [];
    expect(validateProfile(GAITED, badProfile)).toContain('gaited breed must have non-empty gaitedGaitRegistry');
  });

  test('rejects null profile without crashing', () => {
    expect(validateProfile(nonGaited, null)).toContain('profile is null, undefined, or not an object');
  });

  test('rejects undefined profile without crashing', () => {
    expect(validateProfile(nonGaited, undefined)).toContain('profile is null, undefined, or not an object');
  });

  test('rejects NaN conformation mean', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.conformation.head.mean = NaN;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('conformation.head.mean is not a finite number'))).toBe(true);
  });

  test('rejects undefined conformation stdDev', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.conformation.neck.stdDev = undefined;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('conformation.neck.stdDev is not a finite number'))).toBe(true);
  });

  test('rejects NaN gait mean', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.gaits.walk.mean = NaN;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('gaits.walk.mean is not a finite number'))).toBe(true);
  });

  test('rejects extra temperament keys', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.temperamentWeights.ExtraType = 0;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('temperamentWeights has 13 keys, expected 12'))).toBe(true);
  });

  test('rejects extra conformation regions', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.ratingProfiles.conformation.extraRegion = { mean: 50, stdDev: 8 };
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('conformation has 9 regions, expected 8'))).toBe(true);
  });

  test('rejects non-integer temperament weights', () => {
    const badProfile = clone(seedProfiles[nonGaited]);
    badProfile.temperamentWeights.Spirited = 30.5;
    badProfile.temperamentWeights.Nervous = 14.5;
    const errors = validateProfile(nonGaited, badProfile);
    expect(errors.some(e => e.includes('is not an integer'))).toBe(true);
  });
});
