/**
 * backfill-appearance-pigment (Equoria-8xxnf.9): adds the pigment block to
 * the hidden tendency records written before it existed.
 *
 * The four slice 4 tendencies are copied exactly; existing shade labels seed
 * bounded `legacyInferred` evidence (never an allele); the phenotype shade
 * wins over the retired standalone shade column, which is only a fallback; a
 * foal waiting for its parents' pigment is finished once they have it. Dry run
 * first, deterministic, idempotent, writes only that column. Real database;
 * every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearancePigment } from './backfill-appearance-pigment.mjs';
import {
  buildFoundationPigmentBlock,
  buildLateInheritedPigmentBlock,
  quarantinedPigmentBlock,
  readPigmentBlock,
  realizedPigmentScoresOf,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededPigmentRandom } from '../modules/horses/services/appearancePigmentModel.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `pigmentBackfill${Date.now()}`;
const ids = {};
let breed;

const v1 = (values, extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values,
  provenance: { kind: 'legacySeed' },
  problems: [],
  ...extra,
});
const fourValues = { bayBlackDistribution: 210, sooty: 640, pangare: 120, flaxen: 870 };

async function horseWith(label, { phenotype, shade = null, tendencies = null, sireId = null, damId = null }) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}${label}`,
      sex: 'Mare',
      age: 4,
      breedId: breed.id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  const json = value => (value === null ? null : JSON.stringify(value));
  await prisma.$executeRaw`
    UPDATE horses
    SET phenotype = ${json(phenotype)}::jsonb,
        shade = ${shade},
        "appearanceTendencies" = ${json(tendencies)}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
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
  backfillAppearancePigment({ horseIds: Object.values(ids), log: () => {}, batchSize: 3, ...options });

const waitingPigment = quarantinedPigmentBlock('inherited', [
  { code: 'parentPigmentNotCurrent', parent: 'sire', state: 'missing' },
  { code: 'parentPigmentNotCurrent', parent: 'dam', state: 'missing' },
]);
const withPigment = v1(fourValues, {
  pigment: buildFoundationPigmentBlock({ rng: seededPigmentRandom('kept', 'test') }),
});

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan USA" is missing; run npm run seed:breeds.');
  }
  await horseWith('liver', {
    phenotype: { colorName: 'Liver Chestnut', shade: 'standard' },
    tendencies: v1(fourValues),
  });
  await horseWith('conflict', {
    phenotype: { colorName: 'Bay', shade: 'light' },
    shade: 'dark',
    tendencies: v1(fourValues),
  });
  await horseWith('standaloneOnly', { phenotype: { colorName: 'Bay' }, shade: 'dark', tendencies: v1(fourValues) });
  await horseWith('neither', { phenotype: { colorName: 'Bay' }, tendencies: v1(fourValues) });
  await horseWith('hasPigment', { phenotype: { colorName: 'Bay' }, tendencies: withPigment });
  await horseWith('quarantined', {
    phenotype: { colorName: 'Bay' },
    tendencies: { ...v1(null), status: 'quarantined', problems: [{ code: 'noBreedMeans' }] },
  });
  await horseWith('noRecord', { phenotype: { colorName: 'Bay' } });
  await horseWith('unreadable', { phenotype: { colorName: 'Bay' }, tendencies: { recordVersion: 99 } });
  await horseWith('foal', {
    phenotype: { colorName: 'Bay' },
    tendencies: v1(fourValues, { provenance: { kind: 'inherited' }, pigment: waitingPigment }),
    sireId: ids.liver,
    damId: ids.neither,
  });
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('backfill-appearance-pigment', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const before = await rows();
    const summary = await run();
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 9,
      seeded: 4,
      alreadyHasPigment: 1,
      notCurrent: 2,
      unreadableKept: 1,
      unreadableIds: [ids.unreadable],
      // In a dry run the parents are not written, so the foal still waits.
      awaitingParents: 1,
      stillAwaitingParents: 1,
      written: 0,
    });
    expect(summary.labelSources).toEqual({ colorName: 1, phenotypeShade: 1, standaloneShade: 1, none: 1 });
    expect(await rows()).toEqual(before);
  });

  it('--apply adds the pigment block, copying the four tendencies exactly and touching nothing else', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ mode: 'apply', written: 5, lateInherited: 1, changedDuringRun: 0, failed: 0 });

    const after = await rows();
    for (const label of Object.keys(ids)) {
      const { appearanceTendencies: _a, updatedAt: _u, ...rest } = after[label];
      const { appearanceTendencies: _b, updatedAt: _v, ...restBefore } = before[label];
      expect(rest).toEqual(restBefore);
    }
    for (const label of ['liver', 'conflict', 'standaloneOnly', 'neither', 'foal']) {
      const stored = after[label].appearanceTendencies;
      const { pigment, ...slice4 } = stored;
      const { pigment: _old, ...slice4Before } = before[label].appearanceTendencies;
      expect(slice4).toEqual(slice4Before);
      expect(readAppearanceTendencyRecord(stored).state).toBe('current');
      expect(readPigmentBlock(pigment).state).toBe('current');
    }
    for (const label of ['hasPigment', 'quarantined', 'noRecord', 'unreadable']) {
      expect(after[label].appearanceTendencies).toEqual(before[label].appearanceTendencies);
    }
  });

  it('existing labels seed bounded legacyInferred evidence, phenotype shade first', async () => {
    const after = await rows();
    const pigmentOf = label => after[label].appearanceTendencies.pigment;
    const depthOf = label => realizedPigmentScoresOf(pigmentOf(label)).pheomelaninDepth;

    expect(pigmentOf('liver').provenance).toMatchObject({ kind: 'legacySeed', labelSource: 'colorName' });
    expect(pigmentOf('liver').provenance.axes.pheomelaninDepth).toBe('legacyInferred');
    expect(depthOf('liver')).toBeGreaterThanOrEqual(900);

    // Phenotype says light (Golden Bay); the conflicting standalone 'dark' loses.
    expect(pigmentOf('conflict').provenance.labelSource).toBe('phenotypeShade');
    expect(depthOf('conflict')).toBeGreaterThanOrEqual(200);
    expect(depthOf('conflict')).toBeLessThanOrEqual(399);

    // No phenotype shade: the standalone column is the fallback (Mahogany Bay).
    expect(pigmentOf('standaloneOnly').provenance.labelSource).toBe('standaloneShade');
    expect(depthOf('standaloneOnly')).toBeGreaterThanOrEqual(800);

    // Neither: nothing is inferred; every axis keeps its prior source.
    expect(pigmentOf('neither').provenance.labelSource).toBe('none');
    expect(Object.values(pigmentOf('neither').provenance.axes)).not.toContain('legacyInferred');

    // The phenotype itself is never rewritten.
    expect(after.standaloneOnly.phenotype).toEqual({ colorName: 'Bay' });
  });

  it('a waiting foal inherits from its parents’ new blocks with the late, seeded rule', async () => {
    const after = await rows();
    expect(after.foal.appearanceTendencies.pigment).toEqual(
      buildLateInheritedPigmentBlock({
        horseId: ids.foal,
        sirePigment: after.liver.appearanceTendencies.pigment,
        damPigment: after.neither.appearanceTendencies.pigment,
        relatedness: { sireInbreeding: 0, damInbreeding: 0 },
      }),
    );
  });

  it('is idempotent and deterministic: a second run writes nothing', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ written: 0, seeded: 0, alreadyHasPigment: 6 });
    expect(await rows()).toEqual(before);
  });
});
