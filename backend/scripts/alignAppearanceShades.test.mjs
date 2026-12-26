/**
 * align-appearance-shades (Equoria-8xxnf.40): an older horse's hidden shade is
 * made to match the coat it already shows, before the genetics switch-over.
 *
 *   - A horse whose hidden values name another coat is corrected and then reads
 *     back as its own name; one that already fits is never touched.
 *   - Nothing a player sees changes, and nothing else in the hidden record.
 *   - A second run writes nothing, and a run stopped halfway can be finished.
 *   - A dry run plans exactly what a real run stores, families included.
 *   - What cannot be corrected is listed, never guessed.
 *   - Every script that draws needs a secret seed, and every script that writes
 *     needs the name of its database.
 *
 * Real database; every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import { alignAppearanceShades, needsAttention } from './align-appearance-shades.mjs';
import { backfillAppearanceMarkings } from './backfill-appearance-markings.mjs';
import { backfillAppearancePigment } from './backfill-appearance-pigment.mjs';
import { backfillAppearanceTendencies } from './backfill-appearance-tendencies.mjs';
import { buildAppearanceGenomeRecord } from '../modules/horses/services/appearanceGenomeRecord.mjs';
import { buildFoundationHairBlock } from '../modules/horses/services/appearanceHairModel.mjs';
import { buildFoundationOrdinaryWhite } from '../modules/horses/services/appearanceMarkingRecord.mjs';
import { resolveMolecularPhenotypeName } from '../modules/horses/services/appearancePhenotypeNaming.mjs';
import {
  buildNamedPigmentBlock,
  quarantinedPigmentBlock,
  realizedPigmentScoresOf,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import { readAppearanceTendencyRecord } from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const stamp = `shadeAlignTests${Date.now()}`;
const seed = `${stamp}seed`;
const ownedIds = [];
const ownedBreedIds = [];
let morgan;

const bayGenes = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const chestnutGenes = { ...bayGenes, E_Extension: 'e/e', A_Agouti: 'a/a' };
const sealGenes = { ...bayGenes, A_Agouti: 'At/a' };

const showing = (colorName, shade, modifiers = {}) => ({
  colorName,
  shade,
  modifiers: { isSooty: false, hasPangare: false, isFlaxen: false, isRabicano: false, ...modifiers },
  faceMarking: 'star',
  legMarkings: { frontLeft: 'none', frontRight: 'sock', hindLeft: 'none', hindRight: 'none' },
});

/** A pigment block that reads as another coat's name. */
const pigmentOf = (colorName, roll = 7) => buildNamedPigmentBlock({ phenotype: { colorName }, rng: seededRng(roll) });
const palePigment = pigmentOf('Light Chestnut');
const darkPigment = pigmentOf('Liver Chestnut');

const lowValues = { bayBlackDistribution: 500, sooty: 210, pangare: 220, flaxen: 230 };
const hidden = (values = {}, extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { ...lowValues, ...values },
  provenance: { kind: 'legacySeed' },
  problems: [],
  pigment: palePigment,
  ...extra,
});

async function saveHorse({
  colorGenotype = bayGenes,
  phenotype,
  tendencies,
  breedId = morgan.id,
  sireId = null,
  damId = null,
}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      colorGenotype,
      phenotype,
      name: `${stamp}${ownedIds.length}`,
      sex: 'Mare',
      age: 4,
      breedId,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  ownedIds.push(horse.id);
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${JSON.stringify(colorGenotype)}::jsonb,
        phenotype = ${JSON.stringify(phenotype)}::jsonb,
        "appearanceGenome" = ${JSON.stringify(buildAppearanceGenomeRecord(colorGenotype, 'Mare'))}::jsonb,
        "appearanceTendencies" = ${tendencies === null ? null : JSON.stringify(tendencies)}::jsonb,
        "sireId" = ${sireId}::int, "damId" = ${damId}::int
    WHERE id = ${horse.id}
  `;
  return horse.id;
}

async function saveBreed(label, means) {
  const profile = morgan.breedGeneticProfile;
  const breed = await prisma.breed.create({
    data: {
      name: `${stamp}${label}`,
      breedGeneticProfile: {
        ...profile,
        appearanceTendencyMeans: { ...profile.appearanceTendencyMeans, ...means },
      },
    },
  });
  ownedBreedIds.push(breed.id);
  return breed.id;
}

const rowOf = id => prisma.horse.findUnique({ where: { id } });
const rowsOf = ids => prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
const valuesOf = async id => (await rowOf(id)).appearanceTendencies.values;
const run = (horseIds, options = {}) => alignAppearanceShades({ horseIds, seed, log: () => {}, ...options });

/** The name the new engine gives a stored horse. */
function hiddenNameOf(row) {
  const result = resolveMolecularPhenotypeName(
    row.appearanceGenome,
    { colorGenotype: row.colorGenotype, sex: row.sex },
    row.appearanceTendencies,
    { shadeBias: morgan.breedGeneticProfile.shadeBias },
  );
  expect(result.status).toBe('resolved');
  expect(result.phenotype.baseColorName).toEqual(expect.any(String));
  return result.phenotype.baseColorName;
}

/** The six horses of the main tests: five wear another coat's hidden values. */
async function mismatchedHerd() {
  return {
    honey: await saveHorse({
      phenotype: showing('Honey Bay', 'honey'),
      tendencies: hidden({}, { pigment: darkPigment }),
    }),
    liver: await saveHorse({
      colorGenotype: chestnutGenes,
      phenotype: showing('Liver Chestnut', 'dark'),
      tendencies: hidden(),
    }),
    wild: await saveHorse({ phenotype: showing('Wild Bay', 'wild'), tendencies: hidden() }),
    seal: await saveHorse({
      colorGenotype: sealGenes,
      phenotype: showing('Dark Seal Brown', 'dark'),
      tendencies: hidden(),
    }),
    mahogany: await saveHorse({
      phenotype: showing('Bay', 'dark'),
      tendencies: hidden({ bayBlackDistribution: 120 }),
    }),
  };
}

beforeAll(async () => {
  morgan = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  const means = morgan?.breedGeneticProfile?.appearanceTendencyMeans;
  if (!means) {
    throw new Error('Morgan with appearanceTendencyMeans is missing; run npm run seed:breeds.');
  }
  for (const trait of ['sooty', 'pangare', 'flaxen']) {
    expect(means[trait].status).toBe('derived');
  }
}, 60000);

afterEach(async () => {
  const ids = ownedIds.splice(0);
  // Foals point at their parents, so the last horse saved goes first.
  await prisma.horse.deleteMany({ where: { id: { in: ids } } });
  expect(await prisma.horse.count({ where: { id: { in: ids } } })).toBe(0);
});

afterAll(async () => {
  await prisma.breed.deleteMany({ where: { id: { in: ownedBreedIds } } });
});

describe('a hidden shade that names another coat', () => {
  it('reads back as the name the horse shows, and nothing else about the horse changes', async () => {
    const herd = await mismatchedHerd();
    const ids = Object.values(herd);
    const before = await rowsOf(ids);
    for (const row of before.filter(({ id }) => id !== herd.mahogany)) {
      expect(hiddenNameOf(row)).not.toBe(row.phenotype.colorName);
    }

    const dry = await run(ids);
    expect(dry).toMatchObject({ mode: 'dryRun', scanned: 5, toWrite: 5, written: 0 });
    expect(await rowsOf(ids)).toEqual(before);

    const summary = await run(ids, { apply: true });
    expect(summary).toMatchObject({
      mode: 'apply',
      scanned: 5,
      toWrite: 5,
      written: 5,
      corrected: { pigment: 4, blackBand: 3, sooty: 0, pangare: 0, flaxen: 0 },
      failedIds: [],
    });
    expect(needsAttention(summary)).toBe(false);

    const after = await rowsOf(ids);
    const nameOf = Object.fromEntries(after.map(row => [row.id, hiddenNameOf(row)]));
    expect(nameOf).toEqual({
      [herd.honey]: 'Honey Bay',
      [herd.liver]: 'Liver Chestnut',
      [herd.wild]: 'Wild Bay',
      [herd.seal]: 'Dark Seal Brown',
      [herd.mahogany]: 'Mahogany Bay',
    });
    after.forEach((row, i) => {
      const { appearanceTendencies: now, ...rest } = row;
      const { appearanceTendencies: was, ...restBefore } = before[i];
      expect(rest).toEqual(restBefore);
      expect(readAppearanceTendencyRecord(now).state).toBe('current');
      const { bayBlackDistribution: _now, ...plainNow } = now.values;
      const { bayBlackDistribution: _was, ...plainWas } = was.values;
      expect(plainNow).toEqual(plainWas);
    });
  });

  it('is corrected once: a second run writes nothing', async () => {
    const ids = Object.values(await mismatchedHerd());
    await run(ids, { apply: true });
    const before = await rowsOf(ids);
    const summary = await run(ids, { apply: true, seed: `${stamp}anotherSeed` });
    expect(summary).toMatchObject({ scanned: 5, alreadyFits: 5, toWrite: 0, written: 0 });
    expect(await rowsOf(ids)).toEqual(before);
  });

  it('keeps the rabicano, white and hair of the horse, a block of a newer model included', async () => {
    const phenotype = showing('Honey Bay', 'honey', { isRabicano: true });
    const white = buildFoundationOrdinaryWhite({ liveMarkings: phenotype, rng: seededRng(3) });
    const hair = { ...buildFoundationHairBlock({ rng: seededRng(4) }), hairModelVersion: 99 };
    const id = await saveHorse({ phenotype, tendencies: hidden({}, { pigment: darkPigment, ...white, hair }) });
    expect(readAppearanceTendencyRecord((await rowOf(id)).appearanceTendencies).ignoredHair).toBeDefined();

    expect(await run([id], { apply: true })).toMatchObject({ written: 1 });
    const { appearanceTendencies } = await rowOf(id);
    const { pigment, ...rest } = appearanceTendencies;
    const { pigment: _old, ...restBefore } = JSON.parse(JSON.stringify(hidden({}, { ...white, hair })));
    expect(rest).toEqual(restBefore);
    const scores = realizedPigmentScoresOf(pigment);
    expect(scores.pheomelaninDepth).toBeLessThan(200);
    expect(scores.rabicanoLiability).toBeGreaterThanOrEqual(500);
  });

  it('is left alone where the coat states nothing: a grey without an agouti gene', async () => {
    const grey = await saveHorse({
      colorGenotype: { ...chestnutGenes, G_Gray: 'G/g' },
      phenotype: showing('Dapple Grey', 'standard'),
      tendencies: hidden({ bayBlackDistribution: 900 }),
    });
    const summary = await run([grey], { apply: true });
    expect(summary).toMatchObject({ alreadyFits: 1, toWrite: 0, written: 0 });
  });
});

describe('sooty, pangare and flaxen on the wrong side of what the coat shows', () => {
  it('are moved to the side the coat shows, and an unshown flaxen on a bay says nothing', async () => {
    const fits = { pigment: pigmentOf('Honey Bay') };
    const sooty = await saveHorse({
      phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
      tendencies: hidden({ flaxen: 800 }, fits),
    });
    const plain = await saveHorse({
      phenotype: showing('Honey Bay', 'honey'),
      tendencies: hidden({ pangare: 720 }, fits),
    });
    const summary = await run([sooty, plain], { apply: true });
    expect(summary).toMatchObject({
      written: 2,
      corrected: { pigment: 0, blackBand: 0, sooty: 1, pangare: 1, flaxen: 0 },
    });
    const sootyNow = await valuesOf(sooty);
    expect(sootyNow).toEqual({ ...lowValues, flaxen: 800, sooty: expect.any(Number) });
    expect(sootyNow.sooty).toBeGreaterThanOrEqual(500);
    const plainNow = await valuesOf(plain);
    expect(plainNow).toEqual({ ...lowValues, pangare: expect.any(Number) });
    expect(plainNow.pangare).toBeLessThan(500);
  });

  it.each(['override', 'unknown'])('are left alone where the breed average is %s', async status => {
    const { value } = morgan.breedGeneticProfile.appearanceTendencyMeans.sooty;
    const breedId = await saveBreed(status, { sooty: { value, status } });
    const parents = [];
    for (let i = 0; i < 2; i++) {
      parents.push(
        await saveHorse({
          breedId,
          phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
          tendencies: hidden({}, { pigment: pigmentOf('Honey Bay') }),
        }),
      );
    }
    const foal = await saveHorse({
      breedId,
      phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
      tendencies: hidden({}, { pigment: darkPigment }),
      sireId: parents[0],
      damId: parents[1],
    });
    const ids = [...parents, foal];
    expect(await run(ids, { apply: true })).toMatchObject({ alreadyFits: 2, written: 1, unreachableIds: [] });
    for (const id of ids) {
      expect(await valuesOf(id)).toEqual(lowValues);
    }
  });

  it('are listed, never guessed, when the breed average cannot reach the side', async () => {
    const breedId = await saveBreed('neverSooty', { sooty: { value: 0, status: 'derived' } });
    const id = await saveHorse({
      breedId,
      phenotype: showing('Liver Chestnut', 'dark', { isSooty: true }),
      colorGenotype: chestnutGenes,
      tendencies: hidden(),
    });
    // A draw this far out succeeds about once in 300 seeds, so another seed is tried then.
    let unreachable = null;
    for (let i = 0; unreachable === null && i < 5; i++) {
      const candidate = `${seed}${i}`;
      const dry = await run([id], { seed: candidate });
      unreachable = dry.unreachableIds.length > 0 ? candidate : null;
    }
    expect(unreachable).not.toBeNull();
    const summary = await run([id], { apply: true, seed: unreachable });
    expect(summary).toMatchObject({ unreachableIds: [id], corrected: { pigment: 1, sooty: 0 }, written: 1 });
    expect(needsAttention(summary)).toBe(true);
    // What could be corrected was; the rest is as stored.
    expect(await valuesOf(id)).toEqual(lowValues);
    expect(hiddenNameOf(await rowOf(id))).toBe('Liver Chestnut');
    expect(await run([id], { apply: true, seed: unreachable })).toMatchObject({ toWrite: 0, written: 0 });
  });
});

describe('a foal', () => {
  const highParent = () =>
    saveHorse({
      phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
      tendencies: hidden({ sooty: 980 }, { pigment: darkPigment }),
    });

  it('is corrected like a starting horse, its sooty around its parents’ average, and they are not changed', async () => {
    const [sireId, damId] = [await highParent(), await highParent()];
    const foal = await saveHorse({
      phenotype: showing('Wild Bay', 'wild', { isSooty: true }),
      tendencies: hidden({}, { provenance: { kind: 'inherited' } }),
      sireId,
      damId,
    });
    const parentsBefore = await rowsOf([sireId, damId]);
    expect(await run([foal], { apply: true })).toMatchObject({ scanned: 1, written: 1 });
    expect(await rowsOf([sireId, damId])).toEqual(parentsBefore);
    const row = await rowOf(foal);
    expect(hiddenNameOf(row)).toBe('Wild Bay');
    // The breed average is far lower: only the parents explain a value this high.
    expect(row.appearanceTendencies.values.sooty).toBeGreaterThan(600);
    expect(row.appearanceTendencies.provenance).toEqual({ kind: 'inherited' });
  });

  it('whose parent has no hidden record is drawn around its breed’s average', async () => {
    const sireId = await highParent();
    const damId = await saveHorse({ phenotype: showing('Honey Bay', 'honey'), tendencies: null });
    const foal = await saveHorse({
      phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
      tendencies: hidden({}, { pigment: pigmentOf('Honey Bay') }),
      sireId,
      damId,
    });
    expect(await run([foal], { apply: true })).toMatchObject({ written: 1, unreachableIds: [] });
    expect((await valuesOf(foal)).sooty).toBeGreaterThanOrEqual(500);
  });
});

describe('a family that all needs the correction', () => {
  /** Shows sooty and hides none of it, so a foal's new value follows its parents' new ones. */
  const member = () =>
    saveHorse({
      phenotype: showing('Honey Bay', 'honey', { isSooty: true }),
      tendencies: hidden({ pangare: 720 }, { pigment: darkPigment }),
    });
  const setParents = (id, [sireId, damId]) =>
    prisma.$executeRaw`UPDATE horses SET "sireId" = ${sireId}::int, "damId" = ${damId}::int WHERE id = ${id}`;

  /** `parentsOf[i]` holds the two places of horse i's parents; horses are saved in list order. */
  async function family(parentsOf) {
    const ids = [];
    while (ids.length < parentsOf.length) {
      ids.push(await member());
    }
    for (const [i, parents] of parentsOf.entries()) {
      if (parents) {
        await setParents(
          ids[i],
          parents.map(place => ids[place]),
        );
      }
    }
    return ids;
  }

  const recordsOf = async ids => Object.fromEntries((await rowsOf(ids)).map(row => [row.id, row.appearanceTendencies]));
  async function putBack(rows) {
    for (const { id, appearanceTendencies } of rows) {
      await prisma.horse.update({ where: { id }, data: { appearanceTendencies } });
    }
  }
  /** A run and the records it planned, by horse id. */
  async function planned(ids, options) {
    const plans = {};
    const onPlan = (id, record) => {
      plans[id] = JSON.parse(JSON.stringify(record));
    };
    return { summary: await run(ids, { ...options, onPlan }), plans };
  }
  /** The real database, gone for good after `count` writes. */
  function stoppingAfter(count) {
    let writes = 0;
    const unlessStopped = work => (writes >= count ? Promise.reject(new Error('stopped')) : work());
    return {
      $queryRaw: (...args) => unlessStopped(() => prisma.$queryRaw(...args)),
      $transaction: work =>
        unlessStopped(async () => {
          const result = await prisma.$transaction(work);
          writes++;
          return result;
        }),
    };
  }

  const families = [
    ['parents before their foal', [null, null, [0, 1]]],
    ['parents after their foal', [[1, 2], null, null]],
    ['one parent before and one after', [null, [0, 2], null]],
    ['three generations, oldest first', [null, null, null, [0, 1], [3, 2]]],
    ['three generations, youngest first', [[1, 2], [3, 4], null, null, null]],
    ['a mare bred to her own sire', [null, null, [0, 1], [0, 2]]],
  ];
  // Batches of 1: parents always in another batch. Of 200: always in the same one.
  const cases = families.flatMap(([label, shape]) => [1, 2, 200].map(size => [label, size, shape]));

  it.each(cases)(
    '%s, batches of %i: the dry run plans exactly what the real run stores',
    async (_label, batchSize, shape) => {
      const ids = await family(shape);
      const before = await rowsOf(ids);
      const dry = await planned(ids, { batchSize });
      expect(await rowsOf(ids)).toEqual(before);
      expect(dry.summary).toMatchObject({ toWrite: ids.length, written: 0 });

      const real = await planned(ids, { batchSize, apply: true });
      expect(real.plans).toEqual(dry.plans);
      expect(await recordsOf(ids)).toEqual(dry.plans);
      const writtenIds = [...ids].sort((a, b) => a - b);
      expect(real.summary).toEqual({ ...dry.summary, mode: 'apply', written: ids.length, writtenIds });
      for (const { values } of Object.values(dry.plans)) {
        expect(values.sooty).toBeGreaterThanOrEqual(500);
        expect(values.pangare).toBeLessThan(500);
      }

      const again = await run(ids, { batchSize, apply: true });
      expect(again).toMatchObject({ alreadyFits: ids.length, toWrite: 0, written: 0 });
      expect(await recordsOf(ids)).toEqual(dry.plans);
    },
  );

  it.each(families)('%s: stopped after any write and repeated, it ends like one whole run', async (_label, shape) => {
    const ids = await family(shape);
    const before = await rowsOf(ids);
    await run(ids, { apply: true });
    const whole = await recordsOf(ids);
    for (let count = 1; count < ids.length; count++) {
      await putBack(before);
      const client = stoppingAfter(count);
      await expect(run(ids, { apply: true, batchSize: 2, client })).rejects.toThrow('stopped');
      expect(await recordsOf(ids)).not.toEqual(whole);
      expect(await run(ids, { apply: true, batchSize: 2 })).toMatchObject({ written: ids.length - count });
      expect(await recordsOf(ids)).toEqual(whole);
    }
  });

  it('a parent whose write failed and is repeated leaves the family as one whole run does', async () => {
    const ids = await family([null, null, [0, 1]]);
    const before = await rowsOf(ids);
    await run(ids, { apply: true });
    const whole = await recordsOf(ids);
    await putBack(before);
    let writes = 0;
    const client = {
      $queryRaw: (...args) => prisma.$queryRaw(...args),
      $transaction: work => (++writes === 1 ? Promise.reject(new Error('connection lost')) : prisma.$transaction(work)),
    };
    expect(await run(ids, { apply: true, client })).toMatchObject({ written: 2, failedIds: [ids[0]] });
    expect(await run(ids, { apply: true })).toMatchObject({ alreadyFits: 2, written: 1 });
    expect(await recordsOf(ids)).toEqual(whole);
  });

  it('a long inbred line is walked once per ancestor, not once per path to it', async () => {
    const generations = 12;
    const shape = Array.from({ length: generations * 2 }, (_, i) =>
      i < 2 ? null : [i - (i % 2) - 2, i - (i % 2) - 1],
    );
    const ids = await family(shape);
    let reads = 0;
    const client = {
      $queryRaw: (...args) => {
        reads++;
        return prisma.$queryRaw(...args);
      },
    };
    expect(await run([ids.at(-1)], { client })).toMatchObject({ scanned: 1, toWrite: 1 });
    // Two reads of the horse list, then at most two for each horse of the line.
    expect(reads).toBeLessThanOrEqual(2 + 2 * ids.length);
  });

  it('lists horses that are their own ancestors, changes none, and still corrects their foal', async () => {
    // 0 and 1 are each other's parent; 3 is a foal of 0.
    const ids = await family([[1, 2], [0, 2], null, [0, 2]]);
    const before = await recordsOf(ids);
    const dry = await planned(ids);
    const real = await planned(ids, { apply: true });
    const looped = ids.slice(0, 2);
    expect(real.summary).toMatchObject({ pedigreeLoopIds: looped, toWrite: 2, written: 2 });
    expect(needsAttention(real.summary)).toBe(true);
    expect(real.plans).toEqual(dry.plans);
    expect(await recordsOf(ids)).toEqual({
      ...Object.fromEntries(looped.map(id => [id, before[id]])),
      ...dry.plans,
    });
    expect(await run(ids, { apply: true })).toMatchObject({ pedigreeLoopIds: looped, toWrite: 0, written: 0 });
  });
});

describe('what the run may not settle', () => {
  it('lists missing, quarantined and unreadable records and changes none of them', async () => {
    const phenotype = showing('Liver Chestnut', 'dark');
    const save = tendencies => saveHorse({ colorGenotype: chestnutGenes, phenotype, tendencies });
    const { pigment: _none, ...withoutPigment } = hidden();
    const missing = [await save(null), await save(withoutPigment)];
    const quarantined = [
      await save({ ...withoutPigment, status: 'quarantined', values: null, problems: [{ code: 'noBreedMeans' }] }),
      await save(hidden({}, { pigment: quarantinedPigmentBlock('inherited', [{ code: 'parentPigmentNotCurrent' }]) })),
    ];
    const unreadable = [
      await save({ recordVersion: 99 }),
      await save(hidden({}, { pigment: { ...palePigment, pigmentModelVersion: 99 } })),
    ];
    const ids = [...missing, ...quarantined, ...unreadable];
    const before = await rowsOf(ids);
    const summary = await run(ids, { apply: true });
    expect(summary).toMatchObject({
      scanned: 6,
      toWrite: 0,
      written: 0,
      missingIds: missing,
      quarantinedIds: quarantined,
      unreadableIds: unreadable,
    });
    expect(needsAttention(summary)).toBe(true);
    expect(await rowsOf(ids)).toEqual(before);
  });

  it.each([
    ['phenotype', id => prisma.horse.update({ where: { id }, data: { phenotype: showing('Honey Bay', 'honey') } })],
    ['genes', id => prisma.horse.update({ where: { id }, data: { colorGenotype: sealGenes } })],
    [
      'hidden record',
      id => prisma.horse.update({ where: { id }, data: { appearanceTendencies: hidden({ pangare: 100 }) } }),
    ],
  ])('skips and lists a horse whose %s changed between the read and the write', async (_what, change) => {
    const id = await saveHorse({
      colorGenotype: chestnutGenes,
      phenotype: showing('Liver Chestnut', 'dark'),
      tendencies: hidden(),
    });
    let changed;
    const client = {
      $queryRaw: (...args) => prisma.$queryRaw(...args),
      $transaction: async work => {
        changed ??= (await change(id)).appearanceTendencies;
        return prisma.$transaction(work);
      },
    };
    const summary = await run([id], { apply: true, client });
    expect(summary).toMatchObject({ toWrite: 1, written: 0, changedDuringRunIds: [id] });
    expect(needsAttention(summary)).toBe(true);
    expect((await rowOf(id)).appearanceTendencies).toEqual(changed);
  });

  it('a failed write is listed and the other horses are still corrected', async () => {
    const [first, second] = Object.values(await mismatchedHerd());
    let writes = 0;
    const client = {
      $queryRaw: (...args) => prisma.$queryRaw(...args),
      $transaction: work => {
        writes++;
        return writes === 1 ? Promise.reject(new Error('connection lost')) : prisma.$transaction(work);
      },
    };
    const summary = await run([first, second], { apply: true, client });
    expect(summary).toMatchObject({ written: 1, failedIds: [first] });
    expect(needsAttention(summary)).toBe(true);
  });

  it('a run stopped halfway is finished by the next one', async () => {
    const ids = Object.values(await mismatchedHerd());
    let batches = 0;
    const client = {
      $queryRaw: (...args) => {
        batches++;
        return batches > 2 ? Promise.reject(new Error('stopped')) : prisma.$queryRaw(...args);
      },
      $transaction: work => prisma.$transaction(work),
    };
    await expect(run(ids, { apply: true, batchSize: 2, client })).rejects.toThrow('stopped');
    const halfway = await rowsOf(ids);
    const summary = await run(ids, { apply: true, batchSize: 2 });
    expect(summary).toMatchObject({ alreadyFits: 4, written: 1 });
    const after = await rowsOf(ids);
    expect(after.slice(0, 4)).toEqual(halfway.slice(0, 4));
    expect(after.slice(0, 4).map(hiddenNameOf)).toEqual(['Honey Bay', 'Liver Chestnut', 'Wild Bay', 'Dark Seal Brown']);
    expect(hiddenNameOf(after[4])).toBe('Mahogany Bay');
  });
});

describe('the secret seed', () => {
  it('decides the draw, and the same seed draws the same values', async () => {
    const id = Object.values(await mismatchedHerd())[1];
    const { appearanceTendencies: stored } = await rowOf(id);
    const draws = [];
    for (const candidate of ['first', 'first', 'second']) {
      expect(await run([id], { seed: `${stamp}${candidate}`, apply: true })).toMatchObject({ written: 1 });
      draws.push((await rowOf(id)).appearanceTendencies);
      await prisma.horse.update({ where: { id }, data: { appearanceTendencies: stored } });
    }
    expect(draws[1]).toEqual(draws[0]);
    expect(draws[2]).not.toEqual(draws[0]);
  });

  it.each([undefined, null, '', '   ', 7])('no draw runs with %p as its seed', async badSeed => {
    const client = {
      $queryRaw: () => {
        throw new Error('the database must not be read');
      },
    };
    for (const draw of [
      alignAppearanceShades,
      backfillAppearanceTendencies,
      backfillAppearancePigment,
      backfillAppearanceMarkings,
    ]) {
      await expect(draw({ client, seed: badSeed, log: () => {} })).rejects.toThrow(/seed/);
    }
  });

  it('never reaches the log, and neither does a value or a gene', async () => {
    const ids = Object.values(await mismatchedHerd());
    const logged = [];
    await run(ids, { log: line => logged.push(line) });
    await run(ids, { apply: true, log: line => logged.push(line) });
    expect(logged).toHaveLength(2);
    expect(logged.join('\n')).not.toContain(seed);
    expect(logged.join('\n')).not.toMatch(/breedingValues|pheomelanin|Agouti|A\/a|At\/a|Chestnut|Seal/);
  });
});

describe('the commands', () => {
  const secret = `${stamp}commandSeed`;
  const command = async (script, ...args) => {
    const scriptPath = fileURLToPath(new URL(`./${script}.mjs`, import.meta.url));
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [scriptPath, ...args]);
      return { code: 0, output: stdout + stderr };
    } catch (error) {
      return { code: error.code, output: `${error.stdout}${error.stderr}` };
    }
  };
  const drawing = [
    'align-appearance-shades',
    'backfill-appearance-tendencies',
    'backfill-appearance-pigment',
    'backfill-appearance-markings',
  ];

  it.each([...drawing, 'backfill-appearance-genome'])(
    '%s writes only with the name of its database; a dry run needs none',
    async script => {
      const seedArgs = drawing.includes(script) ? [`--seed=${secret}`] : [];
      for (const name of [[], ['--confirm-database=notThisDatabase']]) {
        const refused = await command(script, '--apply', ...name, ...seedArgs);
        expect(refused.code).toBe(1);
        expect(refused.output).toMatch(/Refusing --apply/);
        expect(refused.output).not.toMatch(/"mode"/);
        expect(refused.output).not.toContain(secret);
      }
      // Other suites may own horses too, so only the printed text is judged.
      const dryRun = await command(script, ...seedArgs);
      expect(dryRun.output).toMatch(/"mode": "dryRun"/);
      expect(dryRun.output).not.toContain(secret);
    },
    90000,
  );

  it.each(drawing)(
    '%s stops without a seed, whatever else it is given',
    async script => {
      const { database } = (await prisma.$queryRaw`SELECT current_database() AS database`)[0];
      for (const args of [[], ['--seed= '], ['--apply', `--confirm-database=${database}`]]) {
        const refused = await command(script, ...args);
        expect(refused.code).toBe(1);
        expect(refused.output).toMatch(/Refusing to run without --seed=/);
        expect(refused.output).not.toMatch(/"mode"/);
      }
    },
    90000,
  );
});
