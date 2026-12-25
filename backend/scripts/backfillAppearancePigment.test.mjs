/**
 * backfill-appearance-pigment (Equoria-8xxnf.9): adds the pigment block to
 * the hidden tendency records written before it existed.
 *
 * The four slice 4 tendencies are copied exactly; existing shade labels seed
 * bounded `legacyInferred` evidence (never an allele); the phenotype shade is
 * the only shade (Equoria-u7xr5.3 retired the standalone column, and its
 * migration moved a shade found only there into the phenotype); a
 * foal waiting for its parents' pigment is finished once they have it. Dry run
 * first, deterministic, idempotent, writes only that column. Real database;
 * every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { applyConfirmation, backfillAppearancePigment, databaseTarget } from './backfill-appearance-pigment.mjs';
import {
  buildFoundationPigmentBlock,
  buildLateInheritedPigmentBlock,
  quarantinedPigmentBlock,
  readPigmentBlock,
  realizedPigmentScoresOf,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededPigmentRandom } from '../modules/horses/services/appearancePigmentModel.mjs';
import { buildFoundationOrdinaryWhite } from '../modules/horses/services/appearanceMarkingRecord.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `pigmentBackfill${Date.now()}`;
const seed = `${stamp}seed`;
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

async function horseWith(label, { phenotype, tendencies = null, sireId = null, damId = null }, into = ids) {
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
        "appearanceTendencies" = ${json(tendencies)}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
    WHERE id = ${horse.id}
  `;
  into[label] = horse.id;
}

const rows = async () =>
  Object.fromEntries(
    (await prisma.horse.findMany({ where: { id: { in: Object.values(ids) } } })).map(row => [
      Object.keys(ids).find(label => ids[label] === row.id),
      row,
    ]),
  );

const run = (options = {}) =>
  backfillAppearancePigment({ seed, horseIds: Object.values(ids), log: () => {}, batchSize: 3, ...options });

const waitingPigment = quarantinedPigmentBlock('inherited', [
  { code: 'parentPigmentNotCurrent', parent: 'sire', state: 'missing' },
  { code: 'parentPigmentNotCurrent', parent: 'dam', state: 'missing' },
]);
const withPigment = v1(fourValues, {
  pigment: buildFoundationPigmentBlock({ rng: seededPigmentRandom('kept', 'test') }),
});

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan" is missing; run npm run seed:breeds.');
  }
  await horseWith('liver', {
    phenotype: { colorName: 'Liver Chestnut', shade: 'standard' },
    tendencies: v1(fourValues),
  });
  await horseWith('light', { phenotype: { colorName: 'Bay', shade: 'light' }, tendencies: v1(fourValues) });
  // A shade the standalone column held alone, as its retirement migration left it.
  await horseWith('movedShade', { phenotype: { colorName: 'Bay', shade: 'dark' }, tendencies: v1(fourValues) });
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
    expect(summary.labelSources).toEqual({ colorName: 1, phenotypeShade: 2, none: 1 });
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
    for (const label of ['liver', 'light', 'movedShade', 'neither', 'foal']) {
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

  it('existing labels seed bounded legacyInferred evidence from the phenotype shade', async () => {
    const after = await rows();
    const pigmentOf = label => after[label].appearanceTendencies.pigment;
    const depthOf = label => realizedPigmentScoresOf(pigmentOf(label)).pheomelaninDepth;

    expect(pigmentOf('liver').provenance).toMatchObject({ kind: 'legacySeed', labelSource: 'colorName' });
    expect(pigmentOf('liver').provenance.axes.pheomelaninDepth).toBe('legacyInferred');
    expect(depthOf('liver')).toBeGreaterThanOrEqual(900);

    // Phenotype says light (Golden Bay).
    expect(pigmentOf('light').provenance.labelSource).toBe('phenotypeShade');
    expect(depthOf('light')).toBeGreaterThanOrEqual(200);
    expect(depthOf('light')).toBeLessThanOrEqual(399);

    // The moved shade gives what the column gave (Mahogany Bay).
    expect(pigmentOf('movedShade').provenance.labelSource).toBe('phenotypeShade');
    expect(depthOf('movedShade')).toBeGreaterThanOrEqual(800);

    // Neither: nothing is inferred; every axis keeps its prior source.
    expect(pigmentOf('neither').provenance.labelSource).toBe('none');
    expect(Object.values(pigmentOf('neither').provenance.axes)).not.toContain('legacyInferred');

    // The phenotype itself is never rewritten.
    expect(after.neither.phenotype).toEqual({ colorName: 'Bay' });
    expect(after.movedShade.phenotype).toEqual({ colorName: 'Bay', shade: 'dark' });
  });

  it('a waiting foal inherits from its parents’ new blocks with the late, seeded rule', async () => {
    const after = await rows();
    expect(after.foal.appearanceTendencies.pigment).toEqual(
      buildLateInheritedPigmentBlock({
        // Equoria-8xxnf.40: drawn from the secret seed and the horse's number.
        horseId: `${seed}:${ids.foal}`,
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

describe('a stored pigment block this code cannot read', () => {
  const kept = {};
  const futureBlock = {
    ...buildFoundationPigmentBlock({ rng: seededPigmentRandom('future', 'test') }),
    pigmentModelVersion: 99,
  };

  beforeAll(async () => {
    await horseWith(
      'futurePigment',
      { phenotype: { colorName: 'Liver Chestnut' }, tendencies: v1(fourValues, { pigment: futureBlock }) },
      kept,
    );
  }, 60000);

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: Object.values(kept) } } });
    expect(count).toBe(Object.values(kept).length);
  });

  it('keeps the record’s four tendencies readable, and the block is reported and never replaced', async () => {
    const before = await prisma.horse.findUnique({ where: { id: kept.futurePigment } });
    const read = readAppearanceTendencyRecord(before.appearanceTendencies);
    expect(read.state).toBe('current');
    expect(read.record.values).toEqual(fourValues);
    expect(read.ignoredPigment.map(problem => problem.code)).toContain('wrongPigmentModelVersion');

    for (const apply of [false, true]) {
      const summary = await backfillAppearancePigment({ seed, horseIds: [kept.futurePigment], log: () => {}, apply });
      expect(summary).toMatchObject({
        scanned: 1,
        unreadablePigmentKept: 1,
        unreadablePigmentIds: [kept.futurePigment],
        seeded: 0,
        written: 0,
      });
    }
    const after = await prisma.horse.findUnique({ where: { id: kept.futurePigment } });
    expect(after.appearanceTendencies).toEqual(before.appearanceTendencies);
  });
});

/**
 * Review round 1, M-1: ordinary-white and development blocks (Equoria-8xxnf.13)
 * this code cannot read are read as absent, but they are not this backfill's
 * to delete. Adding a pigment block keeps them exactly as stored.
 */
describe('ordinary-white blocks this code cannot read', () => {
  const kept = {};
  const white = buildFoundationOrdinaryWhite({
    liveMarkings: {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'none', frontRight: 'sock', hindLeft: 'none', hindRight: 'none' },
    },
    rng: seededRng(0x51),
  });
  const futureWhite = {
    ordinaryWhite: { ...white.ordinaryWhite, ordinaryWhiteModelVersion: 99 },
    development: white.development,
  };

  beforeAll(async () => {
    await horseWith('futureWhite', { phenotype: { colorName: 'Bay' }, tendencies: v1(fourValues, futureWhite) }, kept);
    await horseWith('futureWhiteSire', { phenotype: { colorName: 'Bay' }, tendencies: withPigment }, kept);
    await horseWith('futureWhiteDam', { phenotype: { colorName: 'Bay' }, tendencies: withPigment }, kept);
    await horseWith(
      'futureWhiteFoal',
      {
        phenotype: { colorName: 'Bay' },
        tendencies: v1(fourValues, { provenance: { kind: 'inherited' }, pigment: waitingPigment, ...futureWhite }),
        sireId: kept.futureWhiteSire,
        damId: kept.futureWhiteDam,
      },
      kept,
    );
  }, 60000);

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: Object.values(kept) } } });
    expect(count).toBe(Object.values(kept).length);
  });

  it('are kept exactly when the pigment block is added, for a seeded horse and a waiting foal', async () => {
    for (const label of ['futureWhite', 'futureWhiteFoal']) {
      const stored = (await prisma.horse.findUnique({ where: { id: kept[label] } })).appearanceTendencies;
      expect(readAppearanceTendencyRecord(stored).ignoredOrdinaryWhite.map(problem => problem.code)).toContain(
        'wrongOrdinaryWhiteModelVersion',
      );
    }
    const summary = await backfillAppearancePigment({
      seed,
      horseIds: [kept.futureWhite, kept.futureWhiteFoal],
      log: () => {},
      apply: true,
    });
    expect(summary).toMatchObject({ seeded: 1, lateInherited: 1, written: 2, failed: 0 });
    for (const label of ['futureWhite', 'futureWhiteFoal']) {
      const after = (await prisma.horse.findUnique({ where: { id: kept[label] } })).appearanceTendencies;
      expect(readPigmentBlock(after.pigment).state).toBe('current');
      expect(after.ordinaryWhite).toEqual(futureWhite.ordinaryWhite);
      expect(after.development).toEqual(futureWhite.development);
      expect(after.values).toEqual(fourValues);
    }
  });
});

describe('--apply names its target database and needs it confirmed', () => {
  const url = 'postgresql://someUser:notThePassword@db.example.test:5433/equoriaGame?schema=public';

  it('reads only the host and database name from the connection string', () => {
    expect(databaseTarget(url)).toEqual({ host: 'db.example.test:5433', database: 'equoriaGame' });
    for (const bad of [undefined, null, '', 'not a url', 'postgresql://localhost:5432/']) {
      expect(databaseTarget(bad)).toBeNull();
    }
  });

  it('a dry run needs no confirmation', () => {
    expect(applyConfirmation({ argv: [], databaseUrl: url })).toMatchObject({ apply: false, ok: true });
  });

  it('refuses --apply without a matching --confirm-database, naming host and database but never credentials', () => {
    for (const argv of [['--apply'], ['--apply', '--confirm-database=someOtherDatabase']]) {
      const refused = applyConfirmation({ argv, databaseUrl: url });
      expect(refused).toMatchObject({ apply: true, ok: false });
      expect(refused.message).toContain('"equoriaGame"');
      expect(refused.message).toContain('db.example.test:5433');
      expect(refused.message).toContain('--confirm-database=equoriaGame');
      expect(refused.message).not.toMatch(/someUser|notThePassword/);
    }
    expect(applyConfirmation({ argv: ['--apply'], databaseUrl: 'garbage' })).toMatchObject({ ok: false });
  });

  it('accepts --apply when the confirmation names the target database', () => {
    const confirmed = applyConfirmation({ argv: ['--apply', '--confirm-database=equoriaGame'], databaseUrl: url });
    expect(confirmed).toMatchObject({ apply: true, ok: true });
    expect(confirmed.message).not.toMatch(/someUser|notThePassword/);
  });
});
