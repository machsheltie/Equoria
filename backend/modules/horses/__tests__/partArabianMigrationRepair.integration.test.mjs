/**
 * The Part-Arabian row built by migration alone equals its seed file after the repair migration
 * (Codex 1214a, finding 1).
 *
 * 20261214430000_part_arabian_breed (already applied to databases, so never edited) stored the
 * A_Agouti genotype weights rounded to two places. 20261214490000_codex_1214a_breed_data_fixes
 * replaces that one key with the seed file's weights. The test and lane databases are reloaded
 * from the seed files after the migrations run, so their Part-Arabian row already equals the seed
 * and could not show the defect (see breedMigrationSeedParity.test.mjs). Here the row is put back
 * to exactly what the insert migration wrote, the repair migration's own SQL runs on it, and the
 * result is compared with the seed. All of it happens in a transaction that is rolled back.
 *
 * Real DB, real migration files, no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrations = resolve(here, '../../../../packages/database/prisma/migrations');
const insertSql = readFileSync(join(migrations, '20261214430000_part_arabian_breed', 'migration.sql'), 'utf8');
const repairSql = readFileSync(
  join(migrations, '20261214490000_codex_1214a_breed_data_fixes', 'migration.sql'),
  'utf8',
);
// The migration files wrap themselves in BEGIN/COMMIT; the test's own transaction replaces that.
const withoutTransactionControl = sql => sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gm, '');

const setProfileSql = 'UPDATE "breeds" SET "breedGeneticProfile" = $1::jsonb WHERE "name" = $2';

class Rollback extends Error {}

describe('the Part-Arabian repair migration (Codex 1214a, finding 1)', () => {
  let seed;
  let migratedProfile;
  let rowBefore;

  beforeAll(async () => {
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Part-Arabian.txt'), 'utf8'),
      'Part-Arabian.txt',
    ).profile;
    const literal = insertSql.match(/VALUES\s*\(\s*'Part-Arabian'\s*,\s*'[^']*'\s*,\s*'((?:[^']|'')*)'\s*\)/)[1];
    migratedProfile = JSON.parse(literal.replace(/''/g, "'"));
    rowBefore = await prisma.breed.findUnique({
      where: { name: 'Part-Arabian' },
      select: { breedGeneticProfile: true },
    });
    if (!rowBefore) {
      throw new Error('Breed "Part-Arabian" is missing from the database; apply the Part-Arabian migrations.');
    }
  }, 60000);

  it('starts from a row that differs from the seed only in the Agouti weights', () => {
    const differing = Object.keys(seed.alleleWeights).filter(
      locus => JSON.stringify(seed.alleleWeights[locus]) !== JSON.stringify(migratedProfile.alleleWeights[locus]),
    );
    expect(differing).toEqual(['A_Agouti']);
    expect({ ...migratedProfile, alleleWeights: undefined }).toEqual({ ...seed, alleleWeights: undefined });
  });

  it('turns the row the insert migration wrote into the seed profile, touches no other key, and is re-run safe', async () => {
    let seen;
    await expect(
      prisma.$transaction(
        async tx => {
          // A hand edit of another key must survive the repair.
          const handEdited = {
            ...migratedProfile,
            temperamentWeights: {
              ...migratedProfile.temperamentWeights,
              Calm: migratedProfile.temperamentWeights.Calm + 1,
            },
          };
          await tx.$executeRawUnsafe(setProfileSql, JSON.stringify(handEdited), 'Part-Arabian');
          const read = async () =>
            (await tx.breed.findUnique({ where: { name: 'Part-Arabian' }, select: { breedGeneticProfile: true } }))
              .breedGeneticProfile;
          const before = await read();
          await tx.$executeRawUnsafe(withoutTransactionControl(repairSql));
          const first = await read();
          await tx.$executeRawUnsafe(withoutTransactionControl(repairSql));
          seen = { handEdited, before, first, second: await read() };
          throw new Rollback('roll back the row');
        },
        { timeout: 60000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    expect(seen.before.alleleWeights.A_Agouti).not.toEqual(seed.alleleWeights.A_Agouti);
    expect(seen.first.alleleWeights).toEqual(seed.alleleWeights);
    expect({ ...seen.first, alleleWeights: undefined }).toEqual({ ...seen.handEdited, alleleWeights: undefined });
    expect(seen.second).toEqual(seen.first);

    const after = await prisma.breed.findUnique({
      where: { name: 'Part-Arabian' },
      select: { breedGeneticProfile: true },
    });
    expect(after.breedGeneticProfile).toEqual(rowBefore.breedGeneticProfile);
  }, 90000);

  it('turns the whole insert-migration row into the seed profile when nothing else was edited', async () => {
    let result;
    await expect(
      prisma.$transaction(
        async tx => {
          await tx.$executeRawUnsafe(setProfileSql, JSON.stringify(migratedProfile), 'Part-Arabian');
          await tx.$executeRawUnsafe(withoutTransactionControl(repairSql));
          result = (
            await tx.breed.findUnique({ where: { name: 'Part-Arabian' }, select: { breedGeneticProfile: true } })
          ).breedGeneticProfile;
          throw new Rollback('roll back the row');
        },
        { timeout: 60000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);
    expect(result).toEqual(seed);
  }, 90000);
});
