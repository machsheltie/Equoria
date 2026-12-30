/**
 * The printed steps that move everything from a second row of a breed to the right row and delete the second one
 * (Equoria-0nmvf, Equoria-5faem; Codex 0nmvf-r1 and 5faem-r1). The database empties a horse's breed when its breed row goes,
 * so a horse that is born on the second row while the steps run must not end up without a breed.
 * The steps come from the real migration files and the real seed command. They run as printed, against a horse created at the
 * same time on another connection. Real database, no mocks; the rows are this suite's own.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { cleanupTestHorses, createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock, waitForBlockedSessions } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { syncBreedGeneticProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';

const tag = randomBytes(5).toString('hex');
const sqlOf = dir =>
  readFileSync(
    fileURLToPath(new URL(`../../../../packages/database/prisma/migrations/${dir}/migration.sql`, import.meta.url)),
    'utf8',
  );
/** Each statement that the steps for these two rows may hold, in any table. Anything else is refused. */
const isStepOf = (step, kept, extra) =>
  step === `SELECT "id" FROM "breeds" WHERE "id" = ${extra} FOR UPDATE;` ||
  step === `DELETE FROM "breeds" WHERE "id" = ${extra};` ||
  new RegExp(`^UPDATE [\\w".]+ SET ("?\\w+"?) = ${kept} WHERE \\1 = ${extra};$`).test(step);
/**
 * The printed steps for exactly these two rows. One message can print the steps of several pairs, and the database can hold
 * an older second spelling that is not this suite's: those are never picked, and nothing runs when a step names another row.
 */
const printedSteps = (text, keptId, extraId) => {
  const wanted = [String(keptId), String(extraId)].sort().join();
  const own = [...text.matchAll(/BEGIN; (.*?) COMMIT;/g)].filter(
    ([, block]) => [...new Set(block.match(/\d+/g))].sort().join() === wanted,
  );
  const steps = own.length === 1 ? own[0][1].match(/[^;]+;/g)?.map(step => step.trim()) : undefined;
  if (!steps || !steps.every(step => isStepOf(step, keptId, extraId))) {
    throw new Error(`no steps are printed for rows ${keptId} and ${extraId} alone: ${text}`);
  }
  return steps;
};

class RollBack extends Error {}

/**
 * What a migration prints when its breed is also stored under a second spelling, which is added here. The migration's own
 * writes are undone; the caller's transaction must be rolled back to remove the added row.
 */
const printedByMigration = async (tx, dir, breed) => {
  const { id: keptId } = await tx.breed.findUnique({ where: { name: breed }, select: { id: true } });
  const { id: extraId } = await tx.breed.create({ data: { name: `${breed}\u2003\u2003` } });
  await tx.$executeRaw`SAVEPOINT "beforeMigration"`;
  const message = await tx.$executeRawUnsafe(sqlOf(dir)).then(
    () => 'the migration passed',
    error => error.message,
  );
  await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeMigration"`;
  return { message, keptId, extraId };
};
/** Those steps, with the ids of this suite's rows put in. */
const fromMigration = (dir, breed) => async (kept, extra) => {
  let steps;
  await expect(
    prisma.$transaction(
      async tx => {
        const { message, keptId, extraId } = await printedByMigration(tx, dir, breed);
        const ours = new Map([
          [String(keptId), kept.id],
          [String(extraId), extra.id],
        ]);
        steps = printedSteps(message, keptId, extraId).map(step => step.replace(/\d+/g, id => ours.get(id)));
        throw new RollBack();
      },
      { timeout: 20000 },
    ),
  ).rejects.toThrow(RollBack);
  return steps;
};
const fromSeedCommand = async (kept, extra) => {
  const { nearDuplicateRepairs } = await syncBreedGeneticProfiles(prisma, { profiles: new Map([[kept.name, {}]]) });
  return printedSteps(nearDuplicateRepairs.join(' '), kept.id, extra.id);
};

describe.each([
  [
    'the check of the 25 ruled breeds',
    fromMigration('20261228210000_ruled_breed_genes_are_complete', 'Selle Français'),
  ],
  ['white patterns, part three', fromMigration('20261229120000_breed_white_patterns_part_three', 'Oldenburger')],
  ['the seed command', fromSeedCommand],
])('the steps printed by %s', (source, stepsFor) => {
  const cleanup = createCleanupTracker();
  const other = createBarrierClient();
  const horseIds = [];
  const breedIds = [];
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => other.$disconnect(), 'second connection');
  afterAll(() => cleanup.run(), 60000);

  const twoRows = async label => {
    const name = `TestFixture-BreedMerge-${tag}-${source}-${label}`;
    const kept = await prisma.breed.create({ data: { name } });
    breedIds.push(kept.id);
    const extra = await prisma.breed.create({ data: { name: name.toUpperCase() } });
    breedIds.push(extra.id);
    return { kept, extra, steps: await stepsFor(kept, extra) };
  };
  const birth = (client, extra, name) =>
    createTestHorse(
      client,
      { name: `TestFixture-BreedMerge-${tag}-${name}`, sex: 'Mare', dateOfBirth: new Date(), breedId: extra.id },
      horseIds,
    );
  const breedOf = async id => (await prisma.horse.findUnique({ where: { id }, select: { breedId: true } })).breedId;

  it('refuse a horse that is created on the second row after the horses were moved', async () => {
    const { kept, extra, steps } = await twoRows('after');
    const older = await birth(prisma, extra, 'older');
    let newborn;
    await prisma.$transaction(
      async tx => {
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS "pid"`;
        for (const step of steps.slice(0, -1)) {
          await tx.$executeRawUnsafe(step);
        }
        newborn = birth(other, extra, 'newborn').then(
          horse => ({ horse }),
          error => ({ error }),
        );
        // Either it is stored at once, or it waits for these steps to end.
        await Promise.race([newborn, waitForBlockedSessions(other, pid, 1)]);
        await tx.$executeRawUnsafe(steps.at(-1));
      },
      { timeout: 40000 },
    );
    const { horse, error } = await newborn;
    expect(horse && (await breedOf(horse.id))).toBeUndefined();
    expect(error.message).toMatch(/foreign key/i);
    expect(await breedOf(older.id)).toBe(kept.id);
    expect(await prisma.breed.findUnique({ where: { id: extra.id } })).toBeNull();
  }, 60000);

  it('wait for a horse that is being created on the second row, and move it too', async () => {
    const { kept, extra, steps } = await twoRows('before');
    let horse;
    const creation = await holdLock(other, async tx => {
      horse = await birth(tx, extra, 'half stored');
    });
    let merge;
    try {
      merge = prisma.$transaction(
        async tx => {
          for (const step of steps) {
            await tx.$executeRawUnsafe(step);
          }
        },
        { timeout: 40000 },
      );
      await Promise.race([merge, creation.waitForQueued(1)]);
    } finally {
      await creation.release();
    }
    await merge;
    expect(await breedOf(horse.id)).toBe(kept.id);
    expect(await prisma.breed.findUnique({ where: { id: extra.id } })).toBeNull();
  }, 60000);
});

// An older second spelling in the database, of the same breed or of another, is printed before this suite's own pair.
describe.each([
  ['the check of the 25 ruled breeds', '20261228210000_ruled_breed_genes_are_complete', 'Selle Français'],
  ['white patterns, part three', '20261229120000_breed_white_patterns_part_three', 'Oldenburger'],
])('the steps printed by %s, with older second spellings stored', (_source, dir, breed) => {
  it('run for the new pair alone and leave the older rows and their horses as they were', async () => {
    // One transaction that is rolled back, so no row outlives this test, also when it fails.
    await expect(
      prisma.$transaction(
        async tx => {
          const older = [];
          for (const name of ['American Quarter Horse', breed]) {
            const row = await tx.breed.create({ data: { name: `${name}\u2003` } });
            const horse = await createTestHorse(tx, {
              name: `TestFixture-BreedMerge-${tag}-older row ${row.id}`,
              sex: 'Mare',
              dateOfBirth: new Date(),
              breedId: row.id,
            });
            older.push({ breedId: row.id, horseId: horse.id });
          }
          const { message, keptId, extraId } = await printedByMigration(tx, dir, breed);
          const { id: horseId } = await createTestHorse(tx, {
            name: `TestFixture-BreedMerge-${tag}-new row ${extraId}`,
            sex: 'Mare',
            dateOfBirth: new Date(),
            breedId: extraId,
          });
          // The first printed steps are not the new pair's.
          expect(message.match(/BEGIN; (.*?) COMMIT;/)[1]).not.toContain(`= ${extraId};`);
          for (const step of printedSteps(message, keptId, extraId)) {
            await tx.$executeRawUnsafe(step);
          }
          for (const { breedId, horseId: olderHorseId } of older) {
            expect(await tx.breed.findUnique({ where: { id: breedId } })).not.toBeNull();
            expect((await tx.horse.findUnique({ where: { id: olderHorseId } })).breedId).toBe(breedId);
          }
          expect((await tx.horse.findUnique({ where: { id: horseId } })).breedId).toBe(keptId);
          expect(await tx.breed.findUnique({ where: { id: extraId } })).toBeNull();
          throw new RollBack();
        },
        { timeout: 40000 },
      ),
    ).rejects.toThrow(RollBack);
  }, 60000);
});

describe('the choice of printed steps', () => {
  const block = (kept, extra, more = '') =>
    `BEGIN; SELECT "id" FROM "breeds" WHERE "id" = ${extra} FOR UPDATE; UPDATE horses SET "breedId" = ${kept} ` +
    `WHERE "breedId" = ${extra}; ${more}DELETE FROM "breeds" WHERE "id" = ${extra}; COMMIT;`;

  it('takes the pair that is asked for, wherever it is printed', () => {
    expect(printedSteps(`${block(1, 2)} ${block(1, 3)}`, 1, 3).at(-1)).toBe('DELETE FROM "breeds" WHERE "id" = 3;');
  });

  it.each([
    ['only other rows are printed', block(1, 2)],
    ['a step names a third row', block(1, 3, 'DELETE FROM "breeds" WHERE "id" = 2; ')],
    ['the two rows are swapped', block(3, 1)],
    ['a step is of no known shape', block(1, 3, 'DELETE FROM horses; ')],
  ])('refuses when %s', (_case, text) => {
    expect(() => printedSteps(text, 1, 3)).toThrow('no steps are printed for rows 1 and 3 alone');
  });
});
