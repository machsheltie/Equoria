/**
 * Freiberger leg white, one small step higher (Equoria-o2tnd, Q-DESK-967 A). Real database (equoria_test or its private
 * lane), real marking generator, no mocks. Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): legsGeneralProbability 0.40. New ruling (Q-DESK-967 A): 0.45. Nothing else changes: face
 * none 0.35, star 0.24, strip 0.16, blaze 0.13, snip 0.12; leg type weights coronet 0.30, pastern 0.28, sock 0.24,
 * stocking 0.18; maxLegsMarked 4. Evidence: Federici et al. 2015 (Schweizer Archiv fuer Tierheilkunde 157(7):391-398),
 * white on 63.8% of 3,896 legs of 974 horses in 2009. One step only, never the quoted number.
 *
 * Coverage table (one stream, seed 20261968, 500,000 horses = 2,000,000 legs; tolerances in points; measured by script:
 * "sd multiple" is tolerance / sampling deviation, "worst" the largest deviation in sampling deviations over the
 * committed seed and five others, offsets 11, 22, 33, 44 and 55):
 *   check                 share of legs  rolls      tolerance  sd multiple  worst
 *   any marking           45.0%          2000000    0.15       4.26         1.02
 *   coronet               13.5%          2000000    0.10       4.14         1.66
 *   pastern               12.6%          2000000    0.10       4.26         2.55
 *   sock                  10.8%          2000000    0.10       4.56         1.28
 *   stocking              8.1%           2000000    0.10       5.18         1.43
 *   each leg              45.0%          500000     0.30       4.26         1.66
 * The cap of four never binds, so each leg marks at exactly the per-leg chance. The old value 0.40 misses by 5 points.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Freiberger';
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261222680000_freiberger_leg_white',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Freiberger.txt'), 'utf8'),
  'Freiberger.txt',
);

const newMarkingBias = {
  face: { none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 },
  legsGeneralProbability: 0.45,
  legSpecificProbabilities: { coronet: 0.3, pastern: 0.28, sock: 0.24, stocking: 0.18 },
  maxLegsMarked: 4,
};
const oldMarkingBias = { ...newMarkingBias, legsGeneralProbability: 0.4 };
const legStreamSeed = 20261968;
const legHorses = 500000;
// Percent of all legs, hard-coded: 45 per leg, split by the 0.30 / 0.28 / 0.24 / 0.18 type weights.
const legTargets = [
  { name: 'any marking', percent: 45, tolerance: 0.15 },
  { name: 'coronet', percent: 13.5, tolerance: 0.1 },
  { name: 'pastern', percent: 12.6, tolerance: 0.1 },
  { name: 'sock', percent: 10.8, tolerance: 0.1 },
  { name: 'stocking', percent: 8.1, tolerance: 0.1 },
];
const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Freiberger leg white step (Equoria-o2tnd)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({ where: { name: breedName }, select: { breedGeneticProfile: true } });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the seed and the database row carry the stepped leg chance, and nothing else in the markings moved', () => {
    expect(profile.markingBias).toEqual(newMarkingBias);
    expect(row.breedGeneticProfile.markingBias).toEqual(newMarkingBias);
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('the real generator marks each leg, and each leg type, at the stepped share', () => {
    const rng = seededRng(legStreamSeed);
    const types = {};
    const perLeg = Object.fromEntries(legNames.map(leg => [leg, 0]));
    for (let i = 0; i < legHorses; i++) {
      const legs = generateLegMarkings(profile.markingBias, rng);
      for (const leg of legNames) {
        if (legs[leg] !== 'none') {
          perLeg[leg]++;
          types[legs[leg]] = (types[legs[leg]] ?? 0) + 1;
        }
      }
    }
    const legs = legHorses * legNames.length;
    types['any marking'] = Object.values(perLeg).reduce((x, y) => x + y, 0);
    for (const { name, percent, tolerance } of legTargets) {
      expect([name, Math.abs(((types[name] ?? 0) / legs) * 100 - percent) < tolerance]).toEqual([name, true]);
    }
    for (const leg of legNames) {
      expect([leg, Math.abs((perLeg[leg] / legHorses) * 100 - 45) < 0.3]).toEqual([leg, true]);
    }
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { markingBias: null }],
  ])('keeps unrelated profile data when markingBias is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      // The migration sets only the one key it owns, so a row with no markingBias gains just that.
      expect(result.breedGeneticProfile.markingBias).toEqual({ legsGeneralProbability: 0.45 });
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });
});
// throwaway: run by name for Equoria-lvdh1
