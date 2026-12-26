/**
 * draw-existing-horse-curls (Equoria-aferp piece 3, owner ruling Q-DESK-1013).
 *
 * Proves, on the real test database with no mocks:
 *   - a horse with two known parents gets its curl genes from them, whatever
 *     the order of the ids; any other horse of the breed is drawn as a founder;
 *   - no horse of another breed gets them except by descent;
 *   - a dry run writes nothing and predicts what the real run writes, and a
 *     second real run writes nothing;
 *   - only chromosome 11 of the hidden record ever changes;
 *   - a horse the script cannot be sure of is listed and left as it was;
 *   - the secret seed is required, decides the draw and is never printed.
 * Every run is scoped to the horses this file creates.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import { drawExistingHorseCurls, needsAttention, seedFrom } from './draw-existing-horse-curls.mjs';
import { calculatePhenotype, generateGenotype } from '../modules/horses/index.mjs';
import { inheritedCall } from '../modules/horses/services/appearanceGenome.mjs';
import {
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  readAppearanceGenomeRecord,
} from '../modules/horses/services/appearanceGenomeRecord.mjs';
import {
  founderCurlChromosome,
  generateFounderAppearanceGenome,
} from '../modules/horses/services/appearanceFounderGeneration.mjs';
import { seededHairRandom } from '../modules/horses/services/appearanceHairModel.mjs';
import { parentChromosomeCopies, produceGameteCopy } from '../modules/horses/services/appearanceMeiosis.mjs';
import { linkageModes } from '../modules/horses/services/appearanceRecombinationMap.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const curlyBreedName = 'American Bashkir Curly';
const memoryGuardBytes = 1.5 * 1024 ** 3;
const stamp = `horseCurlsTests${Date.now()}`;
const scriptPath = fileURLToPath(new URL('./draw-existing-horse-curls.mjs', import.meta.url));
const ownedIds = [];
const breeds = {};

const clone = value => JSON.parse(JSON.stringify(value));
const json = value => (value === null ? null : JSON.stringify(value));

/** One saved horse with a converted hidden record, or the record given. */
async function saveHorse(label, { breed = 'curly', sex = 'Mare', sireId = null, damId = null, native, record } = {}) {
  const colorGenotype =
    native?.colorGenotype ?? generateGenotype(breeds[breed].breedGeneticProfile, seededRng(ownedIds.length + 1));
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${stamp}${label}`,
      sex,
      age: 4,
      breedId: breeds[breed].id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
      colorGenotype,
      phenotype: calculatePhenotype(colorGenotype, null),
      imageUrl: `/images/${label}.webp`,
    }),
  });
  ownedIds.push(horse.id);
  const stored = record === undefined ? (native?.record ?? buildAppearanceGenomeRecord(colorGenotype, sex)) : record;
  await prisma.$executeRaw`
    UPDATE horses
    SET "appearanceGenome" = ${json(stored)}::jsonb,
        "appearanceTendencies" = ${json({ recordVersion: 99, label })}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
    WHERE id = ${horse.id}
  `;
  return horse.id;
}

/** A genome-native founder of the breed with the same curl gene on both copies. */
function homozygousNative(sex) {
  const rng = seededRng(1013);
  for (let i = 0; i < 500; i++) {
    const { genome } = generateFounderAppearanceGenome({
      breedName: curlyBreedName,
      breedGeneticProfile: breeds.curly.breedGeneticProfile,
      sex,
      rng,
    });
    const [a, b] = variantsOf(genome.chromosomes.ECA11);
    if (a.length === 1 && a[0] === b[0]) {
      return buildGenomeNativeRecord(genome);
    }
  }
  throw new Error('no founder with two copies of one curl gene');
}

/** The variant ids on each copy of a chromosome 11; two empty copies for none. */
const variantsOf = chromosome =>
  chromosome ? chromosome.copies.map(copy => copy.phasedVariants.map(call => call.variantId)) : [[], []];

const rowsOf = async ids => {
  const rows = await prisma.horse.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map(row => [row.id, row]));
};
const curlsOf = row => row.appearanceGenome.genome.chromosomes.ECA11;

const run = (horseIds, options = {}) =>
  drawExistingHorseCurls({ horseIds, seed: `${stamp}seed`, log: () => {}, ...options });

/** What the draw must give, worked out here from the genetics functions alone. */
const expectedFounder = (seed, id) =>
  clone(founderCurlChromosome(curlyBreedName, seededHairRandom(`${seed}:${id}`, 'founderCurls')));
function expectedFoal(seed, id, sireCurls, damCurls) {
  const rng = seededHairRandom(`${seed}:${id}`, 'inheritedCurls');
  const [sire, dam] = [sireCurls, damCurls].map(chromosome => {
    const { copies } = parentChromosomeCopies({ chromosomes: chromosome ? { ECA11: chromosome } : {} }, 'ECA11');
    return produceGameteCopy(copies, 'ECA11', rng, { mode: linkageModes.phasedMap }).map(inheritedCall);
  });
  return sire.length + dam.length === 0
    ? null
    : clone({
        copies: [
          { copyId: 'sire', phasedVariants: sire },
          { copyId: 'dam', phasedVariants: dam },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      });
}

/** The first seed that satisfies the test: ids differ every run, so none is fixed. */
function findSeed(accepts) {
  for (let i = 0; i < 5000; i++) {
    if (accepts(`${stamp}seed${i}`)) {
      return `${stamp}seed${i}`;
    }
  }
  throw new Error('no seed gives the horses this test needs');
}

beforeAll(async () => {
  for (const [key, name] of [
    ['curly', curlyBreedName],
    ['other', 'Thoroughbred'],
  ]) {
    breeds[key] = await prisma.breed.findUnique({ where: { name } });
    if (!breeds[key]) {
      throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
    }
  }
}, 60000);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await prisma.horse.updateMany({ where: { id: { in: ownedIds } }, data: { sireId: null, damId: null } });
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: ownedIds } } });
  expect(count).toBe(ownedIds.length);
  await prisma.$disconnect();
}, 60000);

describe('a family of three generations', () => {
  const ids = {};
  const all = () => Object.values(ids);
  let seed;
  let expected;
  let before;

  const familyCurls = candidate => {
    const curls = {
      sire: expectedFounder(candidate, ids.sire),
      dam: expectedFounder(candidate, ids.dam),
      straight: expectedFounder(candidate, ids.straight),
      oneParent: expectedFounder(candidate, ids.oneParent),
    };
    curls.foal = expectedFoal(candidate, ids.foal, curls.sire, curls.dam);
    curls.grandfoal = expectedFoal(candidate, ids.grandfoal, curls.foal, null);
    return curls;
  };

  beforeAll(async () => {
    ids.sire = await saveHorse('sire', { sex: 'Stallion' });
    ids.outsideMare = await saveHorse('outsideMare', { breed: 'other' });
    ids.grandfoal = await saveHorse('grandfoal', { breed: 'other' });
    ids.foal = await saveHorse('foal', { sex: 'Stallion' });
    // The dam's id is higher than her foal's, and the foal's higher than its own foal's.
    ids.dam = await saveHorse('dam');
    await prisma.horse.update({ where: { id: ids.foal }, data: { sireId: ids.sire, damId: ids.dam } });
    await prisma.horse.update({ where: { id: ids.grandfoal }, data: { sireId: ids.foal, damId: ids.outsideMare } });
    ids.straight = await saveHorse('straight');
    ids.oneParent = await saveHorse('oneParent', { sireId: ids.sire });
    ids.otherOneParent = await saveHorse('otherOneParent', { breed: 'other', sireId: ids.sire });
    const native = homozygousNative('Stallion');
    ids.native = await saveHorse('native', { sex: 'Stallion', native });
    ids.nativeFoal = await saveHorse('nativeFoal', {
      breed: 'other',
      sireId: ids.native,
      damId: ids.outsideMare,
    });
    seed = findSeed(candidate => {
      const { straight, ...others } = familyCurls(candidate);
      return straight === null && Object.values(others).every(curls => curls !== null);
    });
    expected = familyCurls(seed);
    before = await rowsOf(all());
  }, 60000);

  it('a dry run writes nothing', async () => {
    const summary = await run(all(), { seed });
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 9,
      nativeKept: 1,
      founders: 5,
      foals: 3,
      noneDrawn: 2,
      alreadyDrawn: 0,
      toWrite: 6,
      written: 0,
      notCurrentIds: [],
      cycleIds: [],
      parentUnresolvedIds: [],
      differentIds: [],
    });
    expect(needsAttention(summary)).toBe(false);
    expect(await rowsOf(all())).toEqual(before);
  });

  it('the real run writes what the dry run predicted: foals from their parents, the rest as founders', async () => {
    const dry = await run(all(), { seed });
    const summary = await run(all(), { seed, apply: true });
    expect(summary).toEqual({ ...dry, mode: 'apply', written: dry.toWrite });

    const after = await rowsOf(all());
    for (const [label, curls] of Object.entries(expected)) {
      expect([label, curlsOf(after.get(ids[label])) ?? null]).toEqual([label, curls]);
    }
    const variants = label => variantsOf(curlsOf(after.get(ids[label])));
    // Every gene of a foal is one its own parent has, on the copy that parent gave.
    for (const [foal, sire, dam] of [
      ['foal', 'sire', 'dam'],
      ['grandfoal', 'foal', 'outsideMare'],
      ['nativeFoal', 'native', 'outsideMare'],
    ]) {
      const [fromSire, fromDam] = variants(foal);
      expect(variants(sire).flat()).toEqual(expect.arrayContaining(fromSire));
      expect(variants(dam).flat()).toEqual(expect.arrayContaining(fromDam));
    }
    // A parent with two copies always passes one, whatever the seed.
    expect(variants('nativeFoal')).toEqual([variants('native')[0], []]);
  });

  it('leaves every horse readable and changes nothing but chromosome 11 of the hidden record', async () => {
    const after = await rowsOf(all());
    for (const id of all()) {
      const { appearanceGenome, ...rest } = after.get(id);
      const { appearanceGenome: recordBefore, ...restBefore } = before.get(id);
      expect(rest).toEqual(restBefore);
      const withoutCurls = record => {
        const copy = clone(record);
        delete copy.genome.chromosomes.ECA11;
        return copy;
      };
      expect(withoutCurls(appearanceGenome)).toEqual(withoutCurls(recordBefore));
      expect(readAppearanceGenomeRecord(appearanceGenome, rest)).toMatchObject({ state: 'current', problems: [] });
    }
  });

  it('never touches another breed, a native horse, or a horse drawn without curls', async () => {
    const after = await rowsOf(all());
    for (const label of ['outsideMare', 'otherOneParent', 'native', 'straight']) {
      expect(after.get(ids[label])).toEqual(before.get(ids[label]));
    }
  });

  it('a second real run writes nothing', async () => {
    const stored = await rowsOf(all());
    const summary = await run(all(), { seed, apply: true });
    expect(summary).toMatchObject({ toWrite: 0, written: 0, alreadyDrawn: 6, noneDrawn: 2, differentIds: [] });
    expect(await rowsOf(all())).toEqual(stored);
  });

  it('a run with another seed writes nothing at all, not even to the horses without curls', async () => {
    const stored = await rowsOf(all());
    const otherSeed = findSeed(
      candidate =>
        expectedFounder(candidate, ids.straight) !== null &&
        JSON.stringify(variantsOf(expectedFounder(candidate, ids.sire))) !== JSON.stringify(variantsOf(expected.sire)),
    );
    const summary = await run(all(), { seed: otherSeed, apply: true });
    expect(summary).toMatchObject({ mode: 'apply', stoppedBeforeWriting: true, written: 0 });
    expect(summary.differentIds).toContain(ids.sire);
    expect(needsAttention(summary)).toBe(true);
    expect(await rowsOf(all())).toEqual(stored);
  });
});

describe('horses the script cannot be sure of', () => {
  it('lists a stale or missing record, the foals of such parents and a parent loop, and leaves them alone', async () => {
    const wrongRecord = buildAppearanceGenomeRecord(
      generateGenotype(breeds.curly.breedGeneticProfile, seededRng(9001)),
      'Mare',
    );
    const stale = await saveHorse('stale', { record: wrongRecord });
    const missing = await saveHorse('missing', { sex: 'Stallion', record: null });
    const outsideMissing = await saveHorse('outsideMissing', { breed: 'other', sex: 'Stallion', record: null });
    const staleFoal = await saveHorse('staleFoal', { sireId: outsideMissing, damId: stale });
    const staleGrandfoal = await saveHorse('staleGrandfoal', { sireId: missing, damId: staleFoal });
    const loopA = await saveHorse('loopA', { sex: 'Stallion' });
    const loopB = await saveHorse('loopB', { sex: 'Stallion', sireId: loopA, damId: stale });
    await prisma.horse.update({ where: { id: loopA }, data: { sireId: loopB, damId: stale } });
    const loopFoal = await saveHorse('loopFoal', { sireId: loopA, damId: outsideMissing });
    const ids = [stale, missing, outsideMissing, staleFoal, staleGrandfoal, loopA, loopB, loopFoal];

    const before = await rowsOf(ids);
    for (const apply of [false, true]) {
      const summary = await run(ids, { apply });
      expect(summary).toMatchObject({ scanned: 7, founders: 0, foals: 0, toWrite: 0, written: 0, differentIds: [] });
      expect(summary.notCurrentIds).toEqual([stale, missing]);
      expect(summary.cycleIds).toEqual([loopA, loopB]);
      expect(summary.parentUnresolvedIds).toEqual([staleFoal, staleGrandfoal, loopFoal]);
      expect(needsAttention(summary)).toBe(true);
    }
    expect(await rowsOf(ids)).toEqual(before);
  });

  it('lists a horse whose stored genes are not the ones it would be drawn, and never overwrites it', async () => {
    const native = homozygousNative('Mare');
    const id = await saveHorse('different');
    const colorGenotype = (await rowsOf([id])).get(id).colorGenotype;
    const record = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
    record.genome.chromosomes.ECA11 = clone(native.record.genome.chromosomes.ECA11);
    await prisma.$executeRaw`UPDATE horses SET "appearanceGenome" = ${json(record)}::jsonb WHERE id = ${id}`;
    const seed = findSeed(candidate => expectedFounder(candidate, id) === null);

    const before = await rowsOf([id]);
    const summary = await run([id], { seed, apply: true });
    expect(summary).toMatchObject({ differentIds: [id], stoppedBeforeWriting: true, written: 0 });
    expect(await rowsOf([id])).toEqual(before);
  });
});

describe('a horse that changes or fails during a real run', () => {
  let sire;
  let dam;
  let foal;
  let seed;
  const ids = () => [sire, dam, foal];

  beforeAll(async () => {
    sire = await saveHorse('racingSire', { sex: 'Stallion' });
    dam = await saveHorse('racingDam');
    foal = await saveHorse('racingFoal', { sireId: sire, damId: dam });
    seed = findSeed(candidate => {
      const [sireCurls, damCurls] = [expectedFounder(candidate, sire), expectedFounder(candidate, dam)];
      return sireCurls && damCurls && expectedFoal(candidate, foal, sireCurls, damCurls);
    });
  }, 60000);

  it.each([
    [
      'its hidden record',
      where => prisma.horse.update({ where, data: { appearanceGenome: buildAppearanceGenomeRecord({}, 'Stallion') } }),
    ],
    ['its breed', where => prisma.horse.update({ where, data: { breedId: breeds.other.id } })],
    ['its sire', where => prisma.horse.update({ where, data: { sireId: foal } })],
    ['its dam', where => prisma.horse.update({ where, data: { damId: dam } })],
  ])('skips a horse when %s changed after it was read, and lists its foal', async (_what, change) => {
    const before = await rowsOf(ids());
    let reads = 0;
    const racingClient = {
      // Another writer changes the sire just after the real run's own read of the herd.
      $queryRaw: async (strings, ...values) => {
        const rows = await prisma.$queryRaw(strings, ...values);
        if (strings.join('').includes('RECURSIVE') && ++reads === 2) {
          await change({ id: sire });
        }
        return rows;
      },
      $transaction: work => prisma.$transaction(work),
    };
    const summary = await run(ids(), { seed, apply: true, client: racingClient });
    expect(reads).toBe(2);
    expect(summary).toMatchObject({ changedDuringRun: 1, written: 1, failed: 0, parentUnresolvedIds: [foal] });
    const after = await rowsOf(ids());
    expect(curlsOf(after.get(dam))).toEqual(expectedFounder(seed, dam));
    expect(after.get(foal)).toEqual(before.get(foal));
    expect(after.get(sire).appearanceGenome?.genome?.chromosomes?.ECA11).toBeUndefined();

    for (const id of ids()) {
      const { appearanceGenome, breedId, sireId, damId } = before.get(id);
      await prisma.horse.update({ where: { id }, data: { appearanceGenome, breedId, sireId, damId } });
    }
  });

  it('lists a horse with no foals that changed after it was read, so the run needs attention', async () => {
    const leaf = await saveHorse('racingLeaf');
    const leafSeed = findSeed(candidate => expectedFounder(candidate, leaf) !== null);
    let reads = 0;
    const racingClient = {
      $queryRaw: async (strings, ...values) => {
        const rows = await prisma.$queryRaw(strings, ...values);
        if (strings.join('').includes('RECURSIVE') && ++reads === 2) {
          await prisma.horse.update({ where: { id: leaf }, data: { breedId: breeds.other.id } });
        }
        return rows;
      },
      $transaction: work => prisma.$transaction(work),
    };
    const summary = await run([leaf], { seed: leafSeed, apply: true, client: racingClient });
    expect(summary).toMatchObject({ written: 0, failed: 0, changedDuringRun: 1, changedDuringRunIds: [leaf] });
    expect(needsAttention(summary)).toBe(true);
    expect(curlsOf((await rowsOf([leaf])).get(leaf))).toBeUndefined();
  });

  it('reports a failed write, lists the foal, and finishes both on the next run', async () => {
    const before = await rowsOf(ids());
    let writes = 0;
    const logged = [];
    const failingClient = {
      $queryRaw: (...args) => prisma.$queryRaw(...args),
      $transaction: work =>
        prisma.$transaction(async tx => {
          if (++writes === 1) {
            await tx.$executeRaw`SELECT 1 / 0`;
          }
          return work(tx);
        }),
    };
    const summary = await run(ids(), { seed, apply: true, client: failingClient, log: line => logged.push(line) });
    expect(summary).toMatchObject({ failed: 1, failedIds: [sire], written: 1, parentUnresolvedIds: [foal] });
    expect(needsAttention(summary)).toBe(true);
    expect(logged[0]).toMatch(new RegExp(`^horse ${sire}: write failed \\(\\w+\\)$`));
    expect((await rowsOf([sire])).get(sire)).toEqual(before.get(sire));

    expect(await run(ids(), { seed, apply: true })).toMatchObject({ written: 2, alreadyDrawn: 1, failed: 0 });
    const after = await rowsOf(ids());
    const [sireCurls, damCurls] = [expectedFounder(seed, sire), expectedFounder(seed, dam)];
    expect(curlsOf(after.get(sire))).toEqual(sireCurls);
    expect(curlsOf(after.get(foal))).toEqual(expectedFoal(seed, foal, sireCurls, damCurls));
  });
});

describe('the secret seed', () => {
  it('decides the draw: two seeds give two different herds', async () => {
    const herd = [];
    for (let i = 0; i < 12; i++) {
      herd.push(await saveHorse(`herd${i}`));
    }
    const before = await rowsOf(herd);
    const draws = [];
    for (const seed of [`${stamp}first`, `${stamp}second`]) {
      await run(herd, { seed, apply: true });
      const after = await rowsOf(herd);
      draws.push(herd.map(id => variantsOf(curlsOf(after.get(id)))));
      expect(herd.map(id => curlsOf(after.get(id)) ?? null)).toEqual(herd.map(id => expectedFounder(seed, id)));
      for (const id of herd) {
        await prisma.horse.update({ where: { id }, data: { appearanceGenome: before.get(id).appearanceGenome } });
      }
    }
    expect(draws[0]).not.toEqual(draws[1]);
  }, 60000);

  it.each([undefined, null, '', '   ', 7])('no draw runs with %p as its seed', async seed => {
    const client = {
      $queryRaw: () => {
        throw new Error('the database must not be read');
      },
    };
    await expect(drawExistingHorseCurls({ client, seed, log: () => {} })).rejects.toThrow(/seed/);
  });

  it('is read from --seed= only, and a missing or blank one is refused', () => {
    expect(seedFrom(['--apply', '--seed=a=b c'])).toBe('a=b c');
    for (const argv of [[], ['--seed'], ['--seed='], ['--seed=  '], ['seed=x']]) {
      expect(seedFrom(argv)).toBeNull();
    }
  });

  it('never reaches the log, and neither does a gene', async () => {
    const id = await saveHorse('logged');
    const seed = findSeed(candidate => expectedFounder(candidate, id) !== null);
    const logged = [];
    await run([id], { seed, log: line => logged.push(line) });
    await run([id], { seed, apply: true, log: line => logged.push(line) });
    expect(logged).toHaveLength(2);
    expect(logged.join('\n')).not.toMatch(/KRT25|SP6|CURLY|ECA11/);
    expect(logged.join('\n')).not.toContain(seed);
  });

  it('is demanded by the command itself, as is the name of the database for a real run', async () => {
    const command = async (...args) => {
      try {
        const { stdout, stderr } = await promisify(execFile)(process.execPath, [scriptPath, ...args]);
        return { code: 0, output: stdout + stderr };
      } catch (error) {
        return { code: error.code, output: `${error.stdout}${error.stderr}` };
      }
    };
    const secret = `${stamp}commandSeed`;
    const noSeed = await command();
    expect(noSeed.code).toBe(1);
    expect(noSeed.output).toMatch(/--seed=/);
    expect(noSeed.output).not.toMatch(/"mode"/);

    const unnamed = await command('--apply', `--seed=${secret}`);
    expect(unnamed.code).toBe(1);
    expect(unnamed.output).toMatch(/Refusing --apply/);
    expect(unnamed.output).not.toMatch(/"mode"/);

    // Other suites may own horses of the breed, so only the printed text is judged.
    const dryRun = await command(`--seed=${secret}`);
    expect(dryRun.output).toMatch(/"mode": "dryRun"/);
    for (const { output } of [noSeed, unnamed, dryRun]) {
      expect(output).not.toContain(secret);
    }
  }, 60000);
});
