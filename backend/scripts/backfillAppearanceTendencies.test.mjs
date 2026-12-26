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
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  buildLateInheritedTendencyRecord,
  buildLegacySeedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { buildLateInheritedPigmentBlock } from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededTendencyRandom } from '../modules/horses/services/appearanceTendencyModel.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `s4backfillTests_${Date.now()}`;
const seed = `${stamp}seed`;
/** What a draw is made from: the secret seed and the horse's number (Equoria-8xxnf.40). */
const drawId = id => `${seed}:${id}`;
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
  backfillAppearanceTendencies({
    seed,
    horseIds: Object.values(ids),
    log: () => {},
    batchSize: 2,
    ...options,
  });

const currentRecord = {
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 1, sooty: 2, pangare: 3, flaxen: 4 },
  provenance: { kind: 'breedSeed' },
  problems: [],
};

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans) {
    throw new Error('Morgan with appearanceTendencyMeans is missing; seed breeds and apply migrations.');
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
          horseId: drawId(horse.id),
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

// Codex slice 4 review: a foal born after the deploy but before its parents were
// backfilled is finished by the backfill, and a write is skipped when the
// breed's means changed between the read and the write.
describe('backfill-appearance-tendencies: waiting foals and changed breed means', () => {
  const late = {};
  let ownBreed;

  async function lateHorse(label, { breedId, sireId = null, damId = null, tendencies = null }) {
    const color = fixtureColor();
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...color,
        name: `${stamp}_late_${label}`,
        sex: 'Mare',
        age: 4,
        breedId,
        dateOfBirth: gameCalendarDate(new Date(), 0),
      }),
    });
    const json = value => (value === null ? null : JSON.stringify(value));
    await prisma.$executeRaw`
      UPDATE horses
      SET "appearanceTendencies" = ${json(tendencies)}::jsonb, "sireId" = ${sireId}::int, "damId" = ${damId}::int
      WHERE id = ${horse.id}
    `;
    late[label] = horse.id;
    return horse.id;
  }

  const tendenciesOf = async id =>
    (await prisma.horse.findUnique({ where: { id }, select: { appearanceTendencies: true } })).appearanceTendencies;

  const waitingRecord = buildInheritedTendencyRecord({ sireTendencies: null, damTendencies: null });

  beforeAll(async () => {
    ownBreed = await prisma.breed.create({
      data: { name: `TestFixture-${stamp}_breed`, breedGeneticProfile: breed.breedGeneticProfile },
    });
    const sire = await lateHorse('sire', { breedId: breed.id });
    const dam = await lateHorse('dam', { breedId: breed.id });
    await lateHorse('foal', { breedId: breed.id, sireId: sire, damId: dam, tendencies: waitingRecord });
    const orphanSire = await lateHorse('noBreedSire', { breedId: null });
    await lateHorse('stuckFoal', { breedId: breed.id, sireId: orphanSire, damId: dam, tendencies: waitingRecord });
    await lateHorse('ownBreedHorse', { breedId: ownBreed.id });
  }, 60000);

  afterAll(async () => {
    const all = Object.values(late);
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
    expect(count).toBe(all.length);
    await prisma.breed.delete({ where: { id: ownBreed.id } });
  });

  it('finishes a waiting foal from its parents once they have records; one still missing a parent waits', async () => {
    const horseIds = ['sire', 'dam', 'noBreedSire', 'foal', 'stuckFoal'].map(label => late[label]);
    const dry = await run({ horseIds });
    expect(dry).toMatchObject({ awaitingParents: 2, lateInherited: 0, stillAwaitingParents: 2, written: 0 });
    expect(await tendenciesOf(late.foal)).toEqual(waitingRecord);

    const summary = await run({ apply: true, horseIds, batchSize: 10 });
    expect(summary).toMatchObject({
      awaitingParents: 2,
      lateInherited: 1,
      stillAwaitingParents: 1,
      stillAwaitingParentIds: [late.stuckFoal],
      changedDuringRun: 0,
      failed: 0,
    });
    const [sire, dam] = [await tendenciesOf(late.sire), await tendenciesOf(late.dam)];
    expect(readAppearanceTendencyRecord(sire).state).toBe('current');
    expect(await tendenciesOf(late.foal)).toEqual(
      buildLateInheritedTendencyRecord({
        horseId: drawId(late.foal),
        sireTendencies: sire,
        damTendencies: dam,
        allowedAgoutiPairs: breed.breedGeneticProfile.allowedAlleles.A_Agouti,
      }),
    );
    expect(readAppearanceTendencyRecord(await tendenciesOf(late.foal)).state).toBe('current');
    expect(await tendenciesOf(late.stuckFoal)).toEqual(waitingRecord);

    const again = await run({ apply: true, horseIds, batchSize: 10 });
    expect(again).toMatchObject({ written: 0, lateInherited: 0, stillAwaitingParents: 1 });
  });

  it('skips a horse whose breed means changed between the read and the write', async () => {
    const changedMeans = {
      ...breed.breedGeneticProfile.appearanceTendencyMeans,
      sooty: { value: 999, status: 'override' },
    };
    const racingClient = {
      $queryRaw: async (...args) => {
        const batch = await prisma.$queryRaw(...args);
        await prisma.breed.update({
          where: { id: ownBreed.id },
          data: { breedGeneticProfile: { ...breed.breedGeneticProfile, appearanceTendencyMeans: changedMeans } },
        });
        return batch;
      },
      $executeRaw: (...args) => prisma.$executeRaw(...args),
    };
    const summary = await run({ apply: true, client: racingClient, horseIds: [late.ownBreedHorse] });
    expect(summary).toMatchObject({ toWrite: 1, written: 0, changedDuringRun: 1 });
    expect(await tendenciesOf(late.ownBreedHorse)).toBeNull();

    const retry = await run({ apply: true, horseIds: [late.ownBreedHorse] });
    expect(retry).toMatchObject({ written: 1 });
    expect((await tendenciesOf(late.ownBreedHorse)).values.sooty).toBeGreaterThanOrEqual(0);
  });
});

// Equoria-8xxnf.9 review-1 Minor 3: when this backfill finishes a waiting foal
// whose parents already carry pigment blocks, the foal's pigment follows the
// pigment backfill's rule: its seeded stream and the parents' inbreeding.
describe('backfill-appearance-tendencies: a waiting foal’s pigment uses the inbreeding-aware late rule', () => {
  const kin = {};

  async function kinHorse(label, { sireId = null, damId = null, tendencies = null } = {}) {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${stamp}_kin_${label}`,
        sex: 'Mare',
        age: 4,
        breedId: breed.id,
        dateOfBirth: gameCalendarDate(new Date(), 0),
      }),
    });
    const json = value => (value === null ? null : JSON.stringify(value));
    await prisma.$executeRaw`
      UPDATE horses
      SET "appearanceTendencies" = ${json(tendencies)}::jsonb, "sireId" = ${sireId}::int, "damId" = ${damId}::int
      WHERE id = ${horse.id}
    `;
    kin[label] = horse.id;
    return horse.id;
  }

  const seeded = label =>
    buildBreedSeedTendencyRecord({
      breedMeans: breed.breedGeneticProfile.appearanceTendencyMeans,
      colorGenotype: null,
      rng: seededTendencyRandom(`${stamp}${label}`, 'kin'),
    });
  const waitingRecord = buildInheritedTendencyRecord({ sireTendencies: null, damTendencies: null });
  let sireRecord;
  let damRecord;

  beforeAll(async () => {
    // The sire is a full-sibling mating (inbreeding 0.25); the dam is unrelated.
    const grandsire = await kinHorse('grandsire');
    const granddam = await kinHorse('granddam');
    const brother = await kinHorse('brother', { sireId: grandsire, damId: granddam });
    const sister = await kinHorse('sister', { sireId: grandsire, damId: granddam });
    sireRecord = seeded('sire');
    damRecord = seeded('dam');
    expect(readAppearanceTendencyRecord(sireRecord).record.pigment.status).toBe('current');
    const sire = await kinHorse('sire', { sireId: brother, damId: sister, tendencies: sireRecord });
    const dam = await kinHorse('dam', { tendencies: damRecord });
    await kinHorse('foal', { sireId: sire, damId: dam, tendencies: waitingRecord });
  }, 60000);

  afterAll(async () => {
    const all = Object.values(kin);
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
    expect(count).toBe(all.length);
  });

  it('writes the pigment the pigment backfill would, with the sire’s inbreeding narrowing the sampling', async () => {
    const summary = await run({ apply: true, horseIds: [kin.foal] });
    expect(summary).toMatchObject({ awaitingParents: 1, lateInherited: 1, written: 1, failed: 0 });

    const relatedness = { sireInbreeding: 0.25, damInbreeding: 0 };
    const stored = await prisma.horse.findUnique({ where: { id: kin.foal }, select: { appearanceTendencies: true } });
    expect(stored.appearanceTendencies).toEqual(
      buildLateInheritedTendencyRecord({
        horseId: drawId(kin.foal),
        sireTendencies: sireRecord,
        damTendencies: damRecord,
        relatedness,
        allowedAgoutiPairs: breed.breedGeneticProfile.allowedAlleles.A_Agouti,
      }),
    );
    const pigmentBackfillRule = buildLateInheritedPigmentBlock({
      horseId: drawId(kin.foal),
      sirePigment: sireRecord.pigment,
      damPigment: damRecord.pigment,
      relatedness,
    });
    expect(stored.appearanceTendencies.pigment).toEqual(pigmentBackfillRule);
    expect(stored.appearanceTendencies.pigment.status).toBe('current');
    // Ignoring the inbreeding would have given a different block.
    expect(stored.appearanceTendencies.pigment).not.toEqual(
      buildLateInheritedPigmentBlock({
        horseId: drawId(kin.foal),
        sirePigment: sireRecord.pigment,
        damPigment: damRecord.pigment,
        relatedness: { sireInbreeding: 0, damInbreeding: 0 },
      }),
    );
  });
});

// Equoria-8xxnf.37 review-1 Minor 2, settled in Equoria-8xxnf.40: a foal
// finished late follows its breed's own Agouti pairs, as one born later does.
describe('backfill-appearance-tendencies: a waiting foal stays inside its breed’s bands', () => {
  const waitingRecord = buildInheritedTendencyRecord({ sireTendencies: null, damTendencies: null });
  const ownIds = [];
  let ownBreed;
  let foal;

  const setAgoutiPairs = pairs =>
    prisma.breed.update({
      where: { id: ownBreed.id },
      data: {
        breedGeneticProfile: {
          ...breed.breedGeneticProfile,
          allowedAlleles: { ...breed.breedGeneticProfile.allowedAlleles, A_Agouti: pairs },
        },
      },
    });

  async function bandHorse(label, tendencies, sireId = null, damId = null) {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${stamp}_band_${label}`,
        sex: 'Mare',
        age: 4,
        breedId: ownBreed.id,
        dateOfBirth: gameCalendarDate(new Date(), 0),
      }),
    });
    ownIds.push(horse.id);
    await prisma.$executeRaw`
      UPDATE horses
      SET "appearanceTendencies" = ${JSON.stringify(tendencies)}::jsonb,
          "sireId" = ${sireId}::int, "damId" = ${damId}::int
      WHERE id = ${horse.id}
    `;
    return horse.id;
  }

  const storedRecord = async () => (await prisma.horse.findUnique({ where: { id: foal } })).appearanceTendencies;

  beforeAll(async () => {
    ownBreed = await prisma.breed.create({ data: { name: `${stamp}_bands`, breedGeneticProfile: {} } });
    // Both parents lie far inside the seal brown band, which the foal's breed does not have.
    const parent = { ...currentRecord, values: { ...currentRecord.values, bayBlackDistribution: 950 } };
    const [sireId, damId] = [await bandHorse('sire', parent), await bandHorse('dam', parent)];
    foal = await bandHorse('foal', waitingRecord, sireId, damId);
  }, 60000);

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: ownIds } } });
    expect(count).toBe(ownIds.length);
    await prisma.breed.delete({ where: { id: ownBreed.id } });
  });

  it('is skipped when the breed’s Agouti pairs change between the read and the write', async () => {
    await setAgoutiPairs(['a/a', 'A/a', 'A/A', 'At/a']);
    const racingClient = {
      $queryRaw: async (...args) => {
        const batch = await prisma.$queryRaw(...args);
        await setAgoutiPairs(['a/a', 'A/a', 'A/A']);
        return batch;
      },
      $executeRaw: (...args) => prisma.$executeRaw(...args),
      horse: prisma.horse,
    };
    const summary = await run({ apply: true, client: racingClient, horseIds: [foal] });
    expect(summary).toMatchObject({ lateInherited: 1, written: 0, changedDuringRun: 1 });
    expect(await storedRecord()).toEqual(waitingRecord);
  });

  it('is given a black spread its breed can show, whatever its parents have', async () => {
    await setAgoutiPairs(['a/a', 'A/a', 'A/A']);
    expect(await run({ apply: true, horseIds: [foal] })).toMatchObject({ lateInherited: 1, written: 1 });
    const { bayBlackDistribution } = (await storedRecord()).values;
    expect(bayBlackDistribution).toBeGreaterThanOrEqual(350);
    expect(bayBlackDistribution).toBeLessThanOrEqual(650);
  });
});
