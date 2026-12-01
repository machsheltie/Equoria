/**
 * backfill-appearance-tendencies (genetics slice 4; owner rulings q417, q418,
 * q438, q439).
 *
 * Seeds "appearanceTendencies" for horses that existed before the column: dry
 * run first, deterministic (the dry run and the apply compute the same
 * values), writing only that column and only where it is empty, keeping an
 * unreadable record rather than replacing it, idempotent, and skipping a horse
 * changed since it was read. Real database; every run is scoped to the horses
 * this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearanceTendencies } from './backfill-appearance-tendencies.mjs';
import {
  buildLegacySeedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `s4backfill_${Date.now()}`;
const bay = { ...fixtureColor().colorGenotype, E_Extension: 'E/e', A_Agouti: 'A/a' };
const ids = {};
let breed;

/** A horse in the state before slice 4: the given genotype, phenotype, breed and record. */
async function horseWith(label, { colorGenotype = bay, phenotype, breedId, tendencies = null }) {
  const color = fixtureColor();
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...color,
      name: `${stamp}_${label}`,
      sex: 'Mare',
      age: 4,
      breedId: breedId === undefined ? breed.id : breedId,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  const json = value => (value === null ? null : JSON.stringify(value));
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${json(colorGenotype)}::jsonb,
        phenotype = ${json(phenotype === undefined ? color.phenotype : phenotype)}::jsonb,
        "appearanceTendencies" = ${json(tendencies)}::jsonb
    WHERE id = ${horse.id}
  `;
  ids[label] = horse.id;
}

const rows = async () =>
  Object.fromEntries(
    (await prisma.horse.findMany({ where: { id: { in: Object.values(ids) } } })).map(row => [
      Object.keys(ids).find(label => ids[label] === row.id),
      row,
    ]),
  );

const run = (options = {}) =>
  backfillAppearanceTendencies({ horseIds: Object.values(ids), log: () => {}, batchSize: 2, ...options });

const currentRecord = {
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 1, sooty: 2, pangare: 3, flaxen: 4 },
  provenance: { kind: 'breedSeed' },
  problems: [],
};

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans) {
    throw new Error('Morgan USA with appearanceTendencyMeans is missing; seed breeds and apply migrations.');
  }
  const sootyBay = { colorName: 'Bay', modifiers: { isSooty: true, hasPangare: false, isFlaxen: false } };
  await horseWith('missing', { phenotype: sootyBay });
  await horseWith('corrupt', { colorGenotype: 'E/e', phenotype: 'not a phenotype' });
  await horseWith('noBreed', { breedId: null });
  await horseWith('current', { tendencies: currentRecord });
  await horseWith('unreadable', { tendencies: { recordVersion: 99 } });
  // A JSON null (not SQL NULL) is empty too, and must be filled.
  await horseWith('jsonNull', { phenotype: { colorName: 'Bay' } });
  await prisma.$executeRaw`UPDATE horses SET "appearanceTendencies" = 'null'::jsonb WHERE id = ${ids.jsonNull}`;
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('backfill-appearance-tendencies', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const before = await rows();
    const summary = await run();
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 6,
      alreadyCurrent: 1,
      alreadyQuarantined: 0,
      unreadableKept: 1,
      unreadableIds: [ids.unreadable],
      toWrite: 4,
      seeded: 3,
      quarantined: 1,
      quarantinedIds: [ids.noBreed],
      written: 0,
    });
    expect(summary.evidence.sooty.upper).toBe(1);
    expect(summary.evidence.flaxen.none).toBeGreaterThanOrEqual(2);
    expect(await rows()).toEqual(before);
  });

  it('--apply writes exactly the values the dry run computed, and no other column', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ mode: 'apply', written: 4, changedDuringRun: 0, failed: 0 });

    const after = await rows();
    for (const label of Object.keys(ids)) {
      const { appearanceTendencies: _a, ...rest } = after[label];
      const { appearanceTendencies: _b, ...restBefore } = before[label];
      expect(rest).toEqual(restBefore);
    }
    const { appearanceTendencyMeans } = breed.breedGeneticProfile;
    for (const label of ['missing', 'corrupt', 'jsonNull']) {
      const horse = before[label];
      expect(after[label].appearanceTendencies).toEqual(
        buildLegacySeedTendencyRecord({
          horseId: horse.id,
          breedMeans: appearanceTendencyMeans,
          colorGenotype: horse.colorGenotype,
          phenotype: horse.phenotype,
        }),
      );
      expect(after[label].appearanceTendencies.provenance).toEqual({ kind: 'legacySeed' });
    }
    const missing = after.missing.appearanceTendencies.values;
    expect(missing.bayBlackDistribution).toBeGreaterThanOrEqual(350);
    expect(missing.bayBlackDistribution).toBeLessThanOrEqual(650);
    expect(missing.sooty).toBeGreaterThanOrEqual(appearanceTendencyMeans.sooty.value);
    expect(missing.pangare).toBeLessThanOrEqual(appearanceTendencyMeans.pangare.value);
    expect(after.noBreed.appearanceTendencies.problems).toEqual([{ code: 'noBreedMeans' }]);
    expect(readAppearanceTendencyRecord(after.noBreed.appearanceTendencies).state).toBe('quarantined');
    expect(after.current.appearanceTendencies).toEqual(currentRecord);
    expect(after.unreadable.appearanceTendencies).toEqual({ recordVersion: 99 });
  });

  it('a second run writes nothing', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({
      written: 0,
      toWrite: 0,
      alreadyCurrent: 4,
      alreadyQuarantined: 1,
      unreadableKept: 1,
    });
    expect(await rows()).toEqual(before);
  });

  it('skips a horse whose genotype changed between the read and the write', async () => {
    await prisma.$executeRaw`UPDATE horses SET "appearanceTendencies" = NULL WHERE id = ${ids.missing}`;
    const racingClient = {
      // Reads the batch, then another writer changes the genotype before the backfill writes.
      $queryRaw: async (...args) => {
        const batch = await prisma.$queryRaw(...args);
        await prisma.$executeRaw`
          UPDATE horses SET "colorGenotype" = ${JSON.stringify({ ...bay, A_Agouti: 'a/a' })}::jsonb
          WHERE id = ${ids.missing}
        `;
        return batch;
      },
      $executeRaw: (...args) => prisma.$executeRaw(...args),
    };
    const summary = await run({ apply: true, client: racingClient, horseIds: [ids.missing] });
    expect(summary).toMatchObject({ toWrite: 1, written: 0, changedDuringRun: 1 });
    const [row] = await prisma.$queryRaw`SELECT "appearanceTendencies" FROM horses WHERE id = ${ids.missing}`;
    expect(row.appearanceTendencies).toBeNull();
  });
});
