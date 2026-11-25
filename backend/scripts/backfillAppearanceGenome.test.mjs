/**
 * backfill-appearance-genome (genetics slice 2, Equoria-8xxnf, owner q396).
 *
 * Fills "appearanceGenome" for horses that existed before the column: dry run
 * first, never touching "colorGenotype", quarantining what cannot convert
 * without loss, idempotent, and skipping a horse changed since it was read.
 * Real database; every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearanceGenomes } from './backfill-appearance-genome.mjs';
import {
  buildAppearanceGenomeRecord,
  readAppearanceGenomeRecord,
} from '../modules/horses/services/appearanceGenomeRecord.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `s2backfill_${Date.now()}`;
const bay = { ...fixtureColor().colorGenotype, E_Extension: 'E/e', A_Agouti: 'A/a' };
const ids = {};

async function horseWith(label, sex, colorGenotype, appearanceGenome) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}_${label}`,
      sex,
      age: 4,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  // The state before slice 2: whatever genotype the row holds, and the given record.
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${colorGenotype === null ? null : JSON.stringify(colorGenotype)}::jsonb,
        "appearanceGenome" = ${appearanceGenome === null ? null : JSON.stringify(appearanceGenome)}::jsonb
    WHERE id = ${horse.id}
  `;
  ids[label] = horse.id;
}

const rows = async () =>
  Object.fromEntries(
    (
      await prisma.$queryRaw`
        SELECT id, sex, "colorGenotype", "appearanceGenome" FROM horses
        WHERE id = ANY(${Object.values(ids)}::int[])
      `
    ).map(row => [Object.keys(ids).find(label => ids[label] === row.id), row]),
  );

const run = (options = {}) =>
  backfillAppearanceGenomes({ horseIds: Object.values(ids), log: () => {}, batchSize: 2, ...options });

beforeAll(async () => {
  await horseWith('missing', 'Mare', bay, null);
  await horseWith('corrupt', 'Stallion', 'E/e', null);
  await horseWith('noGenotype', 'Mare', null, null);
  await horseWith('stale', 'Mare', bay, buildAppearanceGenomeRecord({ ...bay, A_Agouti: 'a/a' }, 'Mare'));
  await horseWith('unreadable', 'Colt', bay, { recordVersion: 99 });
  // Codex slice-2 review: a JSON null (not SQL NULL) reads as null too, and must still be rebuilt.
  await horseWith('jsonNull', 'Filly', bay, null);
  await prisma.$executeRaw`UPDATE horses SET "appearanceGenome" = 'null'::jsonb WHERE id = ${ids.jsonNull}`;
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('backfill-appearance-genome', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const before = await rows();
    const summary = await run();
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 6,
      noGenotype: 1,
      toWrite: { missing: 3, stale: 1, unreadable: 1 },
      converted: 4,
      quarantined: 1,
      written: 0,
      quarantinedIds: [ids.corrupt],
    });
    expect(await rows()).toEqual(before);
  });

  it('--apply writes every record, quarantines the corrupt genotype and leaves every genotype as it was', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ mode: 'apply', written: 5, changedDuringRun: 0, failed: 0 });

    const after = await rows();
    for (const label of Object.keys(ids)) {
      expect(after[label].colorGenotype).toEqual(before[label].colorGenotype);
    }
    for (const label of ['missing', 'stale', 'unreadable', 'jsonNull']) {
      expect(readAppearanceGenomeRecord(after[label].appearanceGenome, after[label]).state).toBe('current');
    }
    expect(readAppearanceGenomeRecord(after.unreadable.appearanceGenome, after.unreadable).record.sexChromosomes).toBe(
      'XY',
    );
    expect(after.corrupt.colorGenotype).toBe('E/e');
    expect(readAppearanceGenomeRecord(after.corrupt.appearanceGenome, after.corrupt).state).toBe('quarantined');
    expect(after.noGenotype.appearanceGenome).toBeNull();
  });

  it('a second run writes nothing', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ written: 0, alreadyCurrent: 4, alreadyQuarantined: 1, noGenotype: 1 });
    expect(await rows()).toEqual(before);
  });

  it('skips a horse whose genotype changed between the read and the write', async () => {
    await prisma.$executeRaw`UPDATE horses SET "appearanceGenome" = NULL WHERE id = ${ids.missing}`;
    const changed = { ...bay, A_Agouti: 'a/a' };
    const racingClient = {
      // Reads the batch, then another writer changes the genotype before the backfill writes.
      $queryRaw: async (...args) => {
        const batch = await prisma.$queryRaw(...args);
        await prisma.$executeRaw`
          UPDATE horses SET "colorGenotype" = ${JSON.stringify(changed)}::jsonb WHERE id = ${ids.missing}
        `;
        return batch;
      },
      $executeRaw: (...args) => prisma.$executeRaw(...args),
    };
    const summary = await run({ apply: true, client: racingClient, horseIds: [ids.missing] });
    expect(summary).toMatchObject({
      toWrite: { missing: 1, stale: 0, unreadable: 0 },
      written: 0,
      changedDuringRun: 1,
    });
    const [row] = await prisma.$queryRaw`SELECT "appearanceGenome" FROM horses WHERE id = ${ids.missing}`;
    expect(row.appearanceGenome).toBeNull();
  });
});
